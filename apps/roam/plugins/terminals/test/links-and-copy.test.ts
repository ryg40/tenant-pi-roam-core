// Fork: starts the cases of `links-and-copy.page.tsx` in a Node process with the page test tool of this fork
// (`/v1/testing/page`): the runner takes every `*.test.tsx` for a component test in a browser, and these cases use
// Node's mocked timers and a socket that stands in for the terminal's.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { it } from "node:test";
import { fileURLToPath } from "node:url";

const CASES = fileURLToPath(new URL("./links-and-copy.page.tsx", import.meta.url));
// A case's timeout is the only end of a wait in it (`/v1/testing/page`).
const FLAGS = [
	"--conditions=source",
	"--disable-warning=ExperimentalWarning",
	"--test-force-exit",
	"--test-timeout=30000",
];

it("copies on select and opens links as links-and-copy.page.tsx says", () => {
	const { NODE_TEST_CONTEXT: _, ...outer } = process.env;
	// With it a case that runs out names the wait where it stopped.
	const env = { ...outer, PI_ROAM_TEST_ENTRY: CASES };
	const args = [...FLAGS, "--import", "@earendil-works/pi-roam/v1/testing/page", CASES];
	const ran = spawnSync(process.execPath, args, { env, encoding: "utf8", timeout: 100_000 });
	const out = `${ran.stdout}${ran.stderr}`;
	assert.equal(ran.status, 0, out);
	assert.match(out, /^\S+ pass [1-9]\d*$/m, "cases ran");
	assert.match(out, /^\S+ fail 0$/m);
});
