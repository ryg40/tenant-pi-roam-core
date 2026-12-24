// Vitest with the given arguments. On a terminal its report, with text of a model in it, is printed as `shown` gives it.

import { realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runShown } from "./run-shown.ts";

/** Runs vitest in this package. Gives its exit code. */
export async function runVitest(args: readonly string[]): Promise<number> {
	const cli = resolve(dirname(createRequire(import.meta.url).resolve("vitest/package.json")), "vitest.mjs");
	const cwd = resolve(dirname(fileURLToPath(import.meta.url)), "..");
	return (await runShown(process.execPath, [cli, ...args], { cwd })).status;
}

if (process.argv[1] !== undefined && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url))
	process.exitCode = await runVitest(process.argv.slice(2));
