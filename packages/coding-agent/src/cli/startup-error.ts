import { format } from "node:util";
import { cleanTerminalText } from "../utils/shell.ts";

/**
 * Ends the program with an error that `main` did not handle. The interactive mode has its own handler, which first
 * restores the terminal: with it, the error goes on as an uncaught one.
 */
export function endWithError(error: unknown): never {
	if (process.listenerCount("uncaughtException") > 0) throw error;
	console.error(cleanTerminalText(format(error)));
	process.exit(1);
}
