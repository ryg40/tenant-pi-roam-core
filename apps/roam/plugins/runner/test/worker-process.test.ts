// A session worker's process (`worker-process.ts`) at its fork: it has the agents' kill priority, not the server's.
// The rest of it is tested through the runner (`runner.test.ts`).

import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { promisify } from "node:util";

/** Takes kill priority 0, as the server's, forks a worker of the entry it is given and prints the worker's. */
const PROBE = `
import { readFileSync, writeFileSync } from "node:fs";
import { BACKGROUND_CONTEXT } from ${JSON.stringify(import.meta.resolve("@earendil-works/pi-roam/v1"))};
import { WorkerProcess } from ${JSON.stringify(new URL("../worker-process.ts", import.meta.url).href)};
const [entry, cacheDir] = process.argv.slice(1);
let refused = false;
try { writeFileSync("/proc/self/oom_score_adj", "0"); } catch { refused = true; }
if (refused) process.stdout.write("refused");
else {
	const runtime = { worker: { entry, execArgv: [] }, cacheDir, workerReported() {} };
	const start = { kind: "start", session: "a", scripts: [], excluded: [] };
	const { pid } = new WorkerProcess(runtime, start, process.env, 60_000, BACKGROUND_CONTEXT);
	process.stdout.write(readFileSync("/proc/" + pid + "/oom_score_adj", "utf8"), () => process.exit());
}
`;

describe("a session worker's process", () => {
	it("has a kill priority of at least 100 from its fork", { skip: process.platform !== "linux" }, async (t) => {
		const dir = await mkdtemp(join(tmpdir(), "pi-roam-worker-process-"));
		t.after(() => rm(dir, { recursive: true, force: true }));
		// It ends with the probe, its parent.
		const entry = join(dir, "worker.mjs");
		await writeFile(entry, 'process.on("disconnect", () => process.exit());\n');
		const args = [...process.execArgv, "--conditions=source", "--input-type=module", "-e", PROBE, entry, dir];
		const { stdout } = await promisify(execFile)(process.execPath, args);
		if (stdout === "refused") return t.skip("this process may not take kill priority 0");
		assert.ok(Number.parseInt(stdout, 10) >= 100, stdout);
	});
});
