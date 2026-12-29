// The check of the setup (scripts/fork-doctor.sh) in a made-up home folder, with stand-ins for hc and pi-roam.

import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { chmod, lstat, mkdir, mkdtemp, readdir, readFile, readlink, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";

const doctor = fileURLToPath(new URL("fork-doctor.sh", import.meta.url));
const SECRET = "s3cr3t-value-of-the-owner";
// The build of a core, which has a 0 more than its Pi Roam says.
const BUILD = "2026010203040";
/** The calls that only read. "hc server status" is none: it would start a core. */
const READS = [
	/^(hc|pi-roam) --version$/,
	/^pi-roam (paths|status|list|config)( --json)?$/,
	/^pi-roam plugin (list|sources)( --json)?$/,
	/^(hello|server\.status)$/,
];

/** A computer with everything in its place: a home folder with the build, a running server and a running core. */
async function computer(t) {
	// The real path, as the script prints it: the temporary folder of macOS is below the link /var.
	const root = await realpath(await mkdtemp(join(tmpdir(), "doctor-")));
	t.after(() => rm(root, { recursive: true, force: true }));
	const home = join(root, "home");
	const [bin, config, kit, calls] = [join(home, ".local/bin"), join(home, "config"), join(home, "kit"), join(root, "calls")];
	const own = join(home, ".local/share/tenant-pi-roam");
	const plugin = (name) => ({ name: `tenant.${name}`, switch: { kind: "free", on: true }, state: "loaded" });
	const answers = {
		"paths --json": JSON.stringify({ config, sources: join(home, "sources") }),
		status: `running\n  port            8799\n  build           ${BUILD.slice(0, -1)}`,
		"plugin list --json": JSON.stringify({ v: 1, plugins: ["kit", "todos", "hc-agents"].map(plugin) }),
		"config --json": JSON.stringify({ v: 1, files: [] }),
		"--version": `1.2.3 ${SECRET}`,
	};
	const write = async (path, text) => {
		await mkdir(dirname(path), { recursive: true });
		await writeFile(path, text);
	};
	/** A program that writes down its call outside of the home folder and prints the answer for it. */
	const program = async (name, says) => {
		const cases = Object.entries(says).map(([args, text]) => `'${args}') cat <<'END'\n${text}\nEND\n;;`);
		await write(join(bin, name), `#!/bin/sh\necho "${name} $*" >>'${calls}'\ncase "$*" in\n${cases.join("\n")}\nesac\n`);
		await chmod(join(bin, name), 0o755);
	};
	for (const name of ["kit", "todos", "hc-agents"]) await write(join(own, "plugins", BUILD, name, "plugin.json"), "{}");
	await write(join(own, "plugins", BUILD, "kit/needed-file.txt"), "{}\n");
	await symlink(BUILD, join(own, "plugins/current"));
	await write(join(own, "edition"), "core\n");
	await write(join(config, "tenant.kit.json"), JSON.stringify({ source: kit, token: SECRET }));
	for (const file of [
		"tenantext/shared/command-rules.mjs",
		"tenantext/src/rules.ts",
		"tenantext/skills/coordinator-skills/dummies/REPORT.md",
		"openviking-pi/client.ts",
		"openviking-pi/config.ts",
	])
		await write(join(kit, "packages", file), SECRET);
	await program("hc", { "--version": "hc 0.1.22" });
	await program("tenant-pi", {});
	await program("pi-roam", answers);

	const asked = [];
	const core = createServer((socket) => {
		socket.on("data", (bytes) => {
			for (const { id, method } of String(bytes).trim().split("\n").map((text) => JSON.parse(text))) {
				asked.push(method);
				socket.write(`${JSON.stringify({ id, result: { generation: 1, version: "0.1.22", name: SECRET } })}\n`);
			}
		});
	});
	const socket = join(root, "core.sock");
	await new Promise((resolve) => core.listen(socket, resolve));
	t.after(() => core.close());
	return {
		home,
		bin,
		asked,
		program,
		answers,
		plugin,
		calls: async () => (await readFile(calls, "utf8")).trim().split("\n"),
		/** Runs the check, with `more` in its environment. */
		run: (more = {}) =>
			new Promise((resolve) => {
				// The folder of this Node, and those of the system for sh.
				const path = `${dirname(process.execPath)}:/usr/bin:/bin`;
				const env = { HOME: home, HC_SOCKET: socket, PATH: path, API_TOKEN: SECRET, ...more };
				execFile("sh", [doctor], { env, cwd: home }, (error, stdout, stderr) =>
					resolve({ status: error === null ? 0 : error.code, out: stdout + stderr }),
				);
			}),
	};
}

/** Every path below `folder` with its time of change and its content. */
async function contentOf(folder) {
	const all = [];
	for (const name of (await readdir(folder, { recursive: true })).sort()) {
		const path = join(folder, name);
		const info = await lstat(path);
		const text = info.isSymbolicLink() ? await readlink(path) : info.isFile() ? await readFile(path, "utf8") : "";
		all.push([name, info.mtimeMs, info.mode, text]);
	}
	return all;
}

describe("fork-doctor", { concurrency: true }, () => {
	test("a whole setup has no fault, and the check changes nothing and prints no secret", async (t) => {
		const { asked, calls, home, run } = await computer(t);
		const before = await contentOf(home);
		const { status, out } = await run();
		assert.equal(status, 0, out);
		assert.match(out, /^ok +tenant-pi: /m);
		assert.match(out, /^ok +plugins: 3 of 3 /m);
		assert.ok(!out.includes(SECRET), out);
		assert.deepEqual(await contentOf(home), before);
		const all = [...asked, ...(await calls())];
		assert.deepEqual(all.filter((call) => !READS.some((read) => read.test(call))), []);
	});

	test("a missing hc is a fault with its repair", async (t) => {
		const { bin, run } = await computer(t);
		await rm(join(bin, "hc"));
		const { status, out } = await run();
		assert.equal(status, 1, out);
		assert.match(out, /^FAULT +hc: not installed\. Repair: /m);
	});

	test("a plugin that needs an install is a fault with its command", async (t) => {
		const { answers, plugin, program, run } = await computer(t);
		const plugins = [{ ...plugin("kit"), state: "needs_install" }, plugin("hc-agents")];
		await program("pi-roam", { ...answers, "plugin list --json": JSON.stringify({ v: 1, plugins }) });
		const { status, out } = await run();
		assert.equal(status, 1, out);
		assert.match(out, /^FAULT +plugin kit: its packages need an install\. Repair: /m);
		assert.match(out, new RegExp(`^FAULT +plugin todos: needs an install\\. Repair: pi-roam plugin install '.*/${BUILD}/todos'`, "m"));
	});

	test("a server of another build needs a restart, as a built-in plugin that it does not have, and another plugin is a choice", async (t) => {
		const { answers, home, plugin, program, run } = await computer(t);
		await writeFile(join(home, ".local/share/tenant-pi-roam/plugins", BUILD, ".built-in"), "bar\nnotes\n");
		const plugins = ["kit", "hc-agents", "bar"].map(plugin);
		const old = "running\n  port            8799\n  build           202512310000";
		await program("pi-roam", { ...answers, status: old, "plugin list --json": JSON.stringify({ v: 1, plugins }) });
		const { status, out } = await run();
		assert.equal(status, 1, out);
		for (const name of ["Pi Roam server", "plugin notes"]) assert.match(out, new RegExp(`^FAULT +${name}: .*pi-roam restart`, "m"));
		assert.doesNotMatch(out, /plugin bar:/);
		assert.match(out, /^note +plugin todos: .*pi-roam plugin install '.*\/todos'/m);
	});

	test("the app Pi Roam Core is checked by what its Pi says, not by the install of another edition", async (t) => {
		const { answers, bin, calls, home, plugin, program, run } = await computer(t);
		await writeFile(join(home, ".local/share/tenant-pi-roam/edition"), "full\n");
		// A list in the current directory is not the one of the app.
		await writeFile(join(home, ".built-in"), "notes\n");
		// The command as a start of the app writes it: its own Node, then its build. The stand-in of its Node writes down
		// that it runs the checks and gives them to this Node, and `sh` runs the stand-in of the build.
		const app = join(home, "Library/Application Support/Pi Roam Core");
		const [node, build] = [join(app, "runtime/1/node/bin/node"), join(bin, "app-pi-roam")];
		await mkdir(dirname(node), { recursive: true });
		await writeFile(node, `#!/bin/sh\ncase $1 in --input-type=*) echo "app-node checks" >>'${join(home, "../calls")}'; exec '${process.execPath}' "$@" ;; esac\nexec sh "$@"\n`);
		await chmod(node, 0o755);
		await mkdir(join(app, "bin"));
		const command = join(app, "bin/pi-roam");
		await writeFile(command, `#!/bin/sh\n# Written by Pi Roam Core.\nPI_ROAM_FAMILY=core exec '${node}' '${build}' "$@"\n`);
		await chmod(command, 0o755);
		const says = {
			...answers,
			status: "running\n  port            8861\n  build           202602020304",
			"plugin list --json": JSON.stringify({ v: 1, plugins: ["hc-agents", "bar"].map(plugin) }),
		};
		await program("app-pi-roam", says);
		const core = { PI_ROAM_FAMILY: "core" };
		const whole = await run(core);
		assert.equal(whole.status, 0, whole.out);
		for (const said of ["edition core", "build 202602020304"]) assert.match(whole.out, new RegExp(`^ok +Pi Roam: .*${said}\\b`, "m"));
		assert.ok((await calls()).includes("app-node checks"));

		await program("app-pi-roam", { ...says, status: "not running" });
		const off = await run(core);
		assert.equal(off.status, 1, off.out);
		assert.match(off.out, /^FAULT +Pi Roam server: .*Repair: .*Pi Roam Core/m);
		assert.doesNotMatch(off.out, /fork-install|[ ']pi-roam/);
		// The command of the other edition is in PATH too.
		assert.deepEqual((await calls()).filter((call) => call.startsWith("pi-roam ")), []);
	});

	test("a build without the examples of needed files is a fault, also with kit off", async (t) => {
		const { answers, home, plugin, program, run } = await computer(t);
		await rm(join(home, ".local/share/tenant-pi-roam/plugins", BUILD, "kit/needed-file.txt"));
		const plugins = [{ ...plugin("kit"), switch: { kind: "free", on: false } }, ...["todos", "hc-agents"].map(plugin)];
		await program("pi-roam", { ...answers, "plugin list --json": JSON.stringify({ v: 1, plugins }) });
		const { status, out } = await run();
		assert.equal(status, 1, out);
		assert.match(out, /^FAULT +configuration: a missing file is not checked.* Repair: sh scripts\/fork-install\.sh <this computer>$/m);
	});

	test("a build with no plugin in it is a fault", async (t) => {
		const { answers, home, program, run } = await computer(t);
		const build = join(home, ".local/share/tenant-pi-roam/plugins", BUILD);
		for (const name of await readdir(build)) await rm(join(build, name), { recursive: true });
		await program("pi-roam", { ...answers, "plugin list --json": JSON.stringify({ v: 1, plugins: [] }) });
		const { status, out } = await run();
		assert.equal(status, 1, out);
		assert.match(out, /^FAULT +plugins: the folder of the build \d+ has no plugin\. Repair: /m);
	});

	test("a file of kit without a source is a fault", async (t) => {
		const { home, run } = await computer(t);
		await writeFile(join(home, "config/tenant.kit.json"), '{ "skills": [] }');
		const { status, out } = await run();
		assert.equal(status, 1, out);
		assert.match(out, /^FAULT +tenant-pi: no "source" found in tenant\.kit\.json.* Repair: /m);
	});

	test("a running server that gives no list and no report is a fault for each", async (t) => {
		const { answers, program, run } = await computer(t);
		await program("pi-roam", { ...answers, "plugin list --json": "", "config --json": "pi-roam: no config" });
		const { status, out } = await run();
		assert.equal(status, 1, out);
		assert.match(out, /^FAULT +plugins: not checked.* Repair: /m);
		assert.match(out, /^FAULT +configuration: not checked.* Repair: /m);
		assert.doesNotMatch(out, /^ok +(plugins|configuration):/m);
	});

	test("what Pi Roam itself says that it fails at is a fault", async (t) => {
		const { answers, plugin, program, run } = await computer(t);
		const plugins = [...JSON.parse(answers["plugin list --json"]).plugins, { ...plugin("x"), name: "pi.harness", state: "failed" }];
		const file = (name, status) => ({ name, layers: [], problems: [], entries: [{ status, text: SECRET }], pending: [] });
		await program("pi-roam", {
			...answers,
			status: `${answers.status}\n  failing         pi.harness (the Plugins page, or /log)`,
			"plugin list --json": JSON.stringify({ v: 1, plugins }),
			"config --json": JSON.stringify({ v: 1, files: [file("pi.json", "not-applied"), file("mcp.json", "held")] }),
		});
		const { status, out } = await run();
		assert.equal(status, 1, out);
		assert.match(out, /^FAULT +Pi Roam server: .*: pi\.harness\. Repair: /m);
		assert.match(out, /^FAULT +plugin pi\.harness: its state is failed\. Repair: /m);
		assert.match(out, /^FAULT +configuration: pi\.json: 1 .* Repair: /m);
		assert.match(out, /^FAULT +configuration: mcp\.json: 1 .* Repair: /m);
		assert.ok(!out.includes(SECRET), out);
	});
});
