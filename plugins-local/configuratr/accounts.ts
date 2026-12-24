// The accounts of each service, as its program prints them with `status`. None prints a token or a mail address, and only
// the parts of a line that its parser names go on. servr has no such section.

import { homedir } from "node:os";
import { join } from "node:path";
import { ACCOUNT_PROGRAMS } from "./harnesses.ts";
import type { Account, Accounts } from "./own.ts";
import { run, SetupFailure } from "./run.ts";

/** The program of a service: `parse` takes the lines of its `status`. */
export type AccountProgram<S extends string> = {
	readonly service: S;
	readonly program: string;
	readonly parse: (lines: readonly string[]) => Account[];
};

const TIME_MS = 20_000;

/** The accounts of every service. A program that fails keeps only its own service out. */
export function readAccounts(): Promise<Accounts[]> {
	return Promise.all(ACCOUNT_PROGRAMS.map(accountsOf));
}

async function accountsOf({ service, program, parse }: (typeof ACCOUNT_PROGRAMS)[number]): Promise<Accounts> {
	try {
		const accounts = parse((await status(program)).split("\n"));
		if (accounts.length === 0) throw new SetupFailure("unreadable");
		return { service, accounts, failure: null };
	} catch (error) {
		if (error instanceof SetupFailure) return { service, accounts: [], failure: error.failure };
		throw error;
	}
}

async function status(program: string): Promise<string> {
	try {
		return await run(program, ["status"], { timeoutMs: TIME_MS });
	} catch (error) {
		if (!(error instanceof SetupFailure) || error.failure.why !== "no-program") throw error;
		// The folder of the kit's programs isn't in the `PATH` of each service.
		return await run(join(homedir(), ".local/bin", program), ["status"], { timeoutMs: TIME_MS });
	}
}
