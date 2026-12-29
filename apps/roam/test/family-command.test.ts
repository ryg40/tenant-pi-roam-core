// Fork: a `pi-roam` that runs for the Pis of Pi Roam Core never acts on the usual ones, nor the reverse
// (`src/family-command.ts`, the refusal in `src/bin.ts`). Each case has a home of its own, with another `pi-roam` where
// a person has one: in `~/.local/bin`, which the start file of the shell puts first.

import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { FAMILY_VARIABLE } from "@earendil-works/pi-env";
import { EDITION } from "../src/edition.ts";
import { ownCommandFirst, TERMINAL_ZDOTDIR, userProgramsLast } from "../src/family-command.ts";

const ZSH = "/bin/zsh";
const ASK = "command -v pi-roam; pi-roam list";

/** A home with another `pi-roam`, and what a program there starts with: `family` as the variable. */
async function someHome(t: TestContext, family?: string) {
	const home = await realpath(await mkdtemp(join(tmpdir(), "pi-roam-family-")));
	t.after(() => rm(home, { recursive: true, force: true }));
	const other = join(home, ".local", "bin");
	await mkdir(other, { recursive: true });
	await writeFile(join(other, "pi-roam"), "#!/bin/sh\necho other\n", { mode: 0o755 });
	await writeFile(join(home, ".zshrc"), 'export PATH="$HOME/.local/bin:$PATH" PERSONS=yes\n');
	const env: NodeJS.ProcessEnv = { HOME: home, PATH: `${other}:/usr/bin:/bin` };
	if (family !== undefined) env[FAMILY_VARIABLE] = family;
	const bin = join(home, "Library", "Application Support", "Pi Roam Core", "bin");
	return { home, env, other, bin };
}

describe("the pi-roam of the family core", { skip: process.platform === "win32" }, () => {
	/** A build's command that says how it was started; its name needs quoting. */
	const build = ["/bin/sh", "-c", `echo "it's $${FAMILY_VARIABLE} $*"`, "sh"];

	it("is the one that a command of an agent finds", async (t) => {
		const { home, env, bin } = await someHome(t, "core");
		await ownCommandFirst(env, home, build, "darwin");
		await ownCommandFirst(env, home, build, "darwin");
		const said = execFileSync("/bin/bash", ["-c", ASK], { env, encoding: "utf8" });
		assert.equal(said, `${join(bin, "pi-roam")}\nit's core list\n`);
		assert.equal(env.PATH?.split(":").filter((entry) => entry === bin).length, 1);
	});

	it("is the one that a terminal finds, after the person's start files", { skip: !existsSync(ZSH) }, async (t) => {
		const { home, env, bin } = await someHome(t, "core");
		await ownCommandFirst(env, home, build, "darwin");
		const terminal = { ...env, ZDOTDIR: env[TERMINAL_ZDOTDIR], PI_ROAM_OWN_ZDOTDIR: "" };
		const input = `${ASK}; echo "$PERSONS \${ZDOTDIR-none}"\n`;
		const said = spawnSync(ZSH, ["-l", "-i", "-s"], { env: terminal, input, encoding: "utf8" }).stdout;
		assert.ok(said.includes(`${join(bin, "pi-roam")}\nit's core list\nyes none\n`), said);
	});

	it("is not the one of a usual Pi started from the core's environment", async (t) => {
		const { home, env, other } = await someHome(t, "core");
		await ownCommandFirst(env, home, build, "darwin");
		delete env[FAMILY_VARIABLE];
		await ownCommandFirst(env, home, build, "darwin");
		assert.equal(env.PATH, `${other}:/usr/bin:/bin`);
		assert.equal(env[TERMINAL_ZDOTDIR], undefined);
	});
});

describe("the programs in ~/.local/bin", { skip: process.platform === "win32" }, () => {
	it("are found by a server with a short PATH, after those of the system", async (t) => {
		const { home, env, other } = await someHome(t);
		env.PATH = "/usr/bin:/bin";
		const mine = "#!/bin/sh\necho mine\n";
		for (const name of ["ls", "of-this-person"]) await writeFile(join(other, name), mine, { mode: 0o755 });
		userProgramsLast(env, home);
		const said = execFileSync("/bin/sh", ["-c", "ls -d /; of-this-person"], { env, encoding: "utf8" });
		assert.equal(said, "/\nmine\n");
	});
});

describe("the pi-roam of the full edition", { skip: EDITION !== "full" || process.platform !== "darwin" }, () => {
	it("starts, restarts and stops nothing for the family core", async (t) => {
		const { home, env } = await someHome(t, "core");
		const bin = fileURLToPath(new URL("../src/bin.ts", import.meta.url));
		const flags = ["--conditions=source", "--disable-warning=ExperimentalWarning", bin];
		const run = (command: string, environment = env) =>
			spawnSync(process.execPath, [...flags, command, "--dir", join(home, "pi")], { env: environment }).status;
		for (const command of ["start", "server", "restart", "stop", "restore"]) assert.equal(run(command), 1, command);
		assert.equal(existsSync(join(home, "pi")), false);
		// The same stop without the variable finds nothing to stop.
		assert.equal(run("stop", { ...env, [FAMILY_VARIABLE]: "" }), 0);
	});
});
