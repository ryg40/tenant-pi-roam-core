// The supervisor (`src/supervisor.ts`) through `test/quick-supervisor.ts` (its waits 5 ms): only a listening message
// with its port marks a start served, so a start that says `listening` without one and exits is a failed first start;
// a `start.json` it can't write or remove is said in its log and supervision goes on (the crashed server started
// again), never an unhandled rejection that ends it. With an `own-unit`, each start tries for the unit again
// (`busctl` a stand-in that refuses), a failure said once. The other supervision cases are in `command.test.ts`.

import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);

const SUPERVISOR = fileURLToPath(new URL("./quick-supervisor.ts", import.meta.url));

/** Each step's bound: the supervisor ends at once or after a crash and one quick restart. */
const RUN_MS = 60_000;

/**
 * Supervises a server running `script` (node `-e`) on a data folder of the case's own until the supervisor ends: its
 * exit code and its log. `script` sees `ONCE`, a path in the case's folder, to tell its first start from the next. `env` replaces the
 * environment.
 */
async function supervised(
	t: TestContext,
	script: string,
	prepare?: (data: string) => Promise<void>,
	env?: NodeJS.ProcessEnv,
) {
	const root = await mkdtemp(join(tmpdir(), "pi-roam-supervisor-"));
	t.after(() => rm(root, { recursive: true, force: true }));
	const data = join(root, "data");
	await mkdir(data, { mode: 0o700 });
	await prepare?.(data);
	const once = JSON.stringify(join(root, "once"));
	const body = `const fs = require("node:fs"); const ONCE = ${once}; ${script}`;
	const code = await run(process.execPath, ["--conditions=source", SUPERVISOR, data, "-e", body], {
		timeout: RUN_MS,
		env,
	}).then(
		() => 0,
		(error: { readonly code?: number }) => error.code ?? -1,
	);
	return { code, log: await readFile(join(data, "logs", "server.log"), "utf8") };
}

/** A first start that sends `message` and exits 1, and a second that exits 0 (a stop). */
const firstSends = (message: string) =>
	`if (fs.existsSync(ONCE)) process.exit(0); fs.writeFileSync(ONCE, ""); process.send(${message}, () => process.exit(1));`;

describe("the supervisor", () => {
	// Astra, code review: a start that said `listening` with no port counted as served and was started again.
	it("counts a start served only by a listening message with its port", async (t) => {
		const { code, log } = await supervised(t, firstSends('{ kind: "listening" }'));
		assert.equal(code, 1, `a failed first start ends supervision with its code: ${log}`);
		assert.equal(log.match(/the server starts/g)?.length, 1, "started once");
	});

	// Astra, code review: a `start.json` that is a folder made the listening start's removal an unhandled rejection.
	it("says a start.json it can't remove in its log and keeps supervising", async (t) => {
		const { code, log } = await supervised(t, firstSends('{ kind: "listening", port: 1234 }'), (data) =>
			mkdir(join(data, "start.json")),
		);
		assert.match(log, /could not update start\.json/);
		assert.equal(log.match(/the server starts/g)?.length, 2, `the crashed server started again: ${log}`);
		assert.equal(code, 0, "the second start's stop ends supervision");
	});

	const NO_ROOT = (process.platform !== "linux" || process.getuid?.() !== 0) && "only root takes a unit, on Linux";
	it("tries for its own unit before each start, and says one failure once", { skip: NO_ROOT }, async (t) => {
		const bin = await mkdtemp(join(tmpdir(), "pi-roam-busctl-"));
		t.after(() => rm(bin, { recursive: true, force: true }));
		await writeFile(join(bin, "busctl"), '#!/bin/sh\necho asked >>"$0.asked"\necho refused-here >&2\nexit 1\n', {
			mode: 0o755,
		});
		const { log } = await supervised(
			t,
			firstSends('{ kind: "listening", port: 1234 }'),
			(data) => writeFile(join(data, "own-unit"), "pi-roam-test-not-there.service\n"),
			{ ...process.env, PATH: `${bin}:${process.env.PATH}` },
		);
		assert.equal(await readFile(join(bin, "busctl.asked"), "utf8"), "asked\nasked\n");
		assert.equal(log.match(/refused-here/g)?.length, 1, log);
	});
});
