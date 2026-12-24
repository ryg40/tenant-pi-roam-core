import { type ChildProcess, spawn } from "node:child_process";
import { shown } from "./terminal-text.ts";

type RunOptions = {
	cwd: string;
	env?: NodeJS.ProcessEnv;
	/** Give stdout back instead of printing it. */
	capture?: boolean;
};

/**
 * Runs `command`. Its output goes to a terminal line by line, as `shown` gives it, and to a pipe or a file without a
 * change. Gives the exit code, 1 after a signal.
 */
export async function runShown(
	command: string,
	args: readonly string[],
	{ cwd, env = process.env, capture = false }: RunOptions,
): Promise<{ status: number; stdout: string }> {
	const out = !capture && process.stdout.isTTY === true;
	const err = process.stderr.isTTY === true;
	const child: ChildProcess = spawn(command, args, {
		cwd,
		// The program sees no terminal, so it is told to keep its colors.
		env: out && env.NO_COLOR === undefined ? { FORCE_COLOR: "1", ...env } : env,
		stdio: [capture ? "ignore" : "inherit", capture || out ? "pipe" : "inherit", err ? "pipe" : "inherit"],
	});
	let stdout = "";
	if (capture)
		child.stdout?.setEncoding("utf8").on("data", (text: string) => {
			stdout += text;
		});
	else if (child.stdout) printLines(child.stdout, process.stdout);
	if (child.stderr) printLines(child.stderr, process.stderr);
	const status = await new Promise<number>((resolve, reject) => {
		child.on("error", reject);
		child.on("close", (code) => resolve(code ?? 1));
	});
	return { status, stdout };
}

function printLines(from: NodeJS.ReadableStream, to: NodeJS.WriteStream): void {
	let rest = "";
	from.setEncoding("utf8");
	from.on("data", (text: string) => {
		const end = text.lastIndexOf("\n") + 1;
		if (end === 0) {
			rest += text;
			return;
		}
		to.write(shown(rest + text.slice(0, end)));
		rest = text.slice(end);
	});
	from.on("end", () => {
		if (rest !== "") to.write(shown(rest));
	});
}
