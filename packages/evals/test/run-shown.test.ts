import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";

const COLOR = "\u001b[1;31m";
const TEXT = `a${COLOR}b\u001b[0m\u001b]0;title\u0007\u001b[2Jc\r\nd\u009b1me`;
const CLEAN = `a${COLOR}b\u001b[0mc\nd1me`;

/** Runs a program with `runShown`, on a stand-in terminal or not. The program prints `TEXT` in parts and ends with 7. */
function run(terminal: boolean, options = ""): { status: number | null; stdout: string; stderr: string } {
	const text = JSON.stringify(TEXT);
	const inner = `const text = ${text};
		for (const stream of [process.stdout, process.stderr]) stream.write(text.slice(0, 12));
		setTimeout(() => {
			for (const stream of [process.stdout, process.stderr]) stream.write(text.slice(12));
			process.stdout.write("|" + process.env.FORCE_COLOR);
			process.exitCode = 7;
		}, 50);`;
	const code = `import { runShown } from ${JSON.stringify(new URL("../src/run-shown.ts", import.meta.url).href)};
		process.stdout.isTTY = process.stderr.isTTY = ${terminal};
		const { status, stdout } = await runShown(process.execPath, ["--eval", ${JSON.stringify(inner)}], { cwd: "."${options} });
		if (stdout !== "") process.stdout.write("captured " + JSON.stringify(stdout));
		process.exitCode = status;`;
	const { FORCE_COLOR: _force, NO_COLOR: _no, ...env } = process.env;
	return spawnSync(process.execPath, ["--input-type=module", "--eval", code], { encoding: "utf8", env });
}

describe("the output of another program", () => {
	it("goes to a terminal without controls but colors, with its exit code", () => {
		const { status, stdout, stderr } = run(true);
		expect({ status, stdout, stderr }).toEqual({ status: 7, stdout: `${CLEAN}|1`, stderr: CLEAN });
	});

	it("goes to a pipe without a change", () => {
		const { status, stdout, stderr } = run(false);
		expect({ status, stdout, stderr }).toEqual({ status: 7, stdout: `${TEXT}|undefined`, stderr: TEXT });
	});

	it("is given back as it is", () => {
		const { status, stdout, stderr } = run(true, ", capture: true");
		expect(status).toBe(7);
		expect(stdout).toBe(`captured ${JSON.stringify(`${TEXT}|undefined`)}`);
		expect(stderr).toBe(CLEAN);
	});

	it("fails when the program is not there", () => {
		const code = `import { runShown } from ${JSON.stringify(new URL("../src/run-shown.ts", import.meta.url).href)};
			await runShown("no-such-program-here", [], { cwd: "." });`;
		const { status, stderr } = spawnSync(process.execPath, ["--input-type=module", "--eval", code], {
			encoding: "utf8",
		});
		expect(status).toBe(1);
		expect(stderr.includes("ENOENT")).toBe(true);
	});
});
