// The server's own place (`src/own-unit.ts`), in a process of its own each: without the file `own-unit` nothing
// changes; a name that is no service is said, never given to systemd, and the process goes on where it is. A refused
// call is in `supervisor.test.ts`. The move itself needs a service of the machine: it is not tested here.

import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it, type TestContext } from "node:test";
import { promisify } from "node:util";

const MODULE = JSON.stringify(new URL("../src/own-unit.ts", import.meta.url).href);

/** From a kill priority above 0: prints whether it and the control group stayed, and what was said. */
const PROBE = `
import { readFileSync, writeFileSync } from "node:fs";
import { ownUnit } from ${MODULE};
const group = () => readFileSync("/proc/self/cgroup", "utf8");
const priority = () => Number(readFileSync("/proc/self/oom_score_adj", "utf8"));
if (priority() < 100) writeFileSync("/proc/self/oom_score_adj", "100");
const before = { group: group(), priority: priority() };
const said = [];
await ownUnit(process.argv[1], (text) => said.push(text))();
const stayed = { group: group() === before.group, priority: priority() === before.priority };
console.log(JSON.stringify({ stayed, said }));
`;

interface Took {
	readonly stayed: { readonly group: boolean; readonly priority: boolean };
	readonly said: string[];
	/** Whether it called `busctl`, here a stand-in. */
	readonly asked: boolean;
}

/** What a process with `name` in its state folder's `own-unit` (left out: no file) does. */
async function took(t: TestContext, name?: string): Promise<Took> {
	const state = await mkdtemp(join(tmpdir(), "pi-roam-own-unit-"));
	t.after(() => rm(state, { recursive: true, force: true }));
	if (name !== undefined) await writeFile(join(state, "own-unit"), name);
	await writeFile(join(state, "busctl"), '#!/bin/sh\n: >"$0.asked"\n', { mode: 0o755 });
	const env = { ...process.env, PATH: `${state}:${process.env.PATH}` };
	const args = ["--input-type=module", "-e", PROBE, state];
	const { stdout } = await promisify(execFile)(process.execPath, args, { env });
	return { ...JSON.parse(stdout), asked: existsSync(join(state, "busctl.asked")) };
}

const ELSEWHERE = process.platform !== "linux" && "control groups are Linux's";
const NO_ROOT = ELSEWHERE || (process.getuid?.() !== 0 && "only root takes a unit");

describe("the server's own unit", () => {
	it("changes nothing without the file", { skip: ELSEWHERE }, async (t) => {
		assert.deepEqual(await took(t), { stayed: { group: true, priority: true }, said: [], asked: false });
	});

	it("says a name that is no service, asks systemd nothing, and goes on", { skip: NO_ROOT }, async (t) => {
		const { stayed, said, asked } = await took(t, "--help; x");
		assert.equal(asked, false);
		assert.equal(stayed.group, true);
		assert.notDeepEqual(said, []);
	});
});
