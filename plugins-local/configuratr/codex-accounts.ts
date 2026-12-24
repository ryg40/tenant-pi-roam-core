// The accounts of Codex, as `codex-account status` prints them.

import type { AccountProgram } from "./accounts.ts";
import type { Account } from "./own.ts";

/** Their program. */
export const CODEX_ACCOUNTS: AccountProgram<"codex"> = {
	service: "codex",
	program: "codex-account",
	parse: codexAccounts,
};

/** `New tenant-pi sessions: Codex 1`, then `Codex 1: meter enabled` for each. It says nothing of the logins. */
const CODEX_NEW = /^New tenant-pi sessions: Codex (\d)$/;
const CODEX = /^Codex (\d): meter \w+$/;

function codexAccounts(lines: readonly string[]): Account[] {
	const active = lines.map((line) => CODEX_NEW.exec(line)?.[1]).find((slot) => slot !== undefined);
	return lines.flatMap((line): Account[] => {
		const slot = CODEX.exec(line)?.[1];
		if (slot === undefined) return [];
		return [{ label: `Codex ${slot}`, active: slot === active, login: "unknown", plan: null }];
	});
}
