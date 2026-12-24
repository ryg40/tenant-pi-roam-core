// Walkr as this plugin uses it: its live server on the computer that holds the data, asked through servr's own pass
// (`bridge.ts`). Every write goes out one time. When its answer gets lost, Walkr is asked what it holds, and that is
// told; nothing is sent again.

import { arr, int, lit, nullable, obj, oneOf, type Schema, type Static, str, union } from "@earendil-works/pi-roam/v1";
import type { Why } from "./own.ts";
import { ServrFailure } from "./run.ts";
import { ask } from "./store-host.ts";
import { type Act, type ActOn, type Later, type Mode, type Outcome, SessionRead, WalkrRow } from "./walkr-own.ts";

/** Where Walkr is asked: servr's configured folder there, and the page token, which stays in this server's memory. */
export type Walkr = { readonly folder: () => string | undefined; readonly grant: { token: string | null } };

const RowsRead = union([obj({ kind: lit("same") }), obj({ kind: lit("read"), revision: str(), read: arr(WalkrRow) })]);

/** The sessions of the list or of the archive, in Walkr's order; nothing when `revision` is still the last. */
export async function sessionRows(walkr: Walkr, archived: boolean, revision: string): Promise<Static<typeof RowsRead>> {
	return await tell(walkr, "walkr-list", { archived, revision }, RowsRead);
}

/**
 * Session `id` with its pages of HTML; no session when `revision` is still the last. `mode` and `later`: when they are
 * known. The next round is looked for until it is there.
 */
export async function readSession(
	walkr: Walkr,
	id: string,
	mode: Mode | null,
	revision: number | null,
	later: Later | null,
): Promise<Static<typeof SessionRead>> {
	return await tell(walkr, "walkr-view", { id, mode, revision, later }, SessionRead);
}

const Count = obj({ count: nullable(int()) });

/** How many sessions wait for the owner; `null`: no Walkr there. It reads the records and asks no server. */
export async function waitingCount(folder: string | undefined): Promise<number | null> {
	return (await ask({ op: "walkr-count", servr: folder }, Count)).count;
}

const Posted = obj({ kind: oneOf("saved", "other", "unknown") });

/** Sends one write, one time; a `ServrFailure` when Walkr did not get it or refused it. */
export async function send(walkr: Walkr, { id, mode, act }: ActOn): Promise<Outcome> {
	const action = crypto.randomUUID();
	let kind: Outcome;
	try {
		({ kind } = await tell(walkr, "walkr-post", { id, mode, action: act.kind, body: bodyOf(act, action) }, Posted));
	} catch (error) {
		if (!(error instanceof ServrFailure) || NOT_SENT.has(error.failure.why)) throw error;
		kind = "unknown";
	}
	return kind === "unknown" ? await held(walkr, { id, mode, act }, action) : kind;
}

/** The failures that say for sure that Walkr took nothing. After any other one the write can have gone in. */
const NOT_SENT: ReadonlySet<Why> = new Set([
	"config",
	"no-program",
	"no-servr",
	"no-walkr",
	"walkr-closed",
	"refused",
	"gone",
]);

const Holds = union([obj({ kind: lit("saved") }), obj({ kind: lit("other") }), obj({ kind: lit("none") })]);

/** What Walkr holds after a write whose answer got lost. */
async function held(walkr: Walkr, { id, mode, act }: ActOn, action: string): Promise<Outcome> {
	const items = itemsOf(act);
	// Walkr keeps no name of these: the next read of the session shows them.
	if (items === null) return "unknown";
	try {
		const { kind } = await tell(walkr, "walkr-holds", { id, mode, action, items }, Holds);
		return kind === "none" ? "not-held" : kind;
	} catch (error) {
		if (error instanceof ServrFailure) return "unknown";
		throw error;
	}
}

/** The items that `act` answers; `null`: it is no answer. */
function itemsOf(act: Act): readonly string[] | null {
	switch (act.kind) {
		case "submit":
		case "expand":
			return [];
		case "respond":
			return act.answers.map(({ item }) => item);
		case "seen":
		case "archive":
		case "restore":
			return null;
	}
}

/** The body of Walkr's request (`compare-store.js` `submit`, `feedback-store.js` `respond` and `requestExpand`). */
function bodyOf(act: Act, actionId: string): object {
	switch (act.kind) {
		case "submit":
			return {
				actionId,
				pick: act.pick,
				comments: Object.fromEntries(act.comments.map(({ id, text }) => [id, text])),
				note: act.note,
				...(act.next === null ? {} : { nextRound: act.next }),
			};
		case "respond":
			return {
				actionId,
				responses: act.answers.map(({ item, round, decision, pick, comment }) => ({
					itemId: item,
					round,
					decision,
					...(pick === null ? {} : { pick }),
					comment,
				})),
				note: act.note,
			};
		case "expand":
			return { actionId, itemId: act.item, optionIds: act.options };
		case "seen":
		case "archive":
		case "restore":
			return {};
	}
}

/** Asks Walkr and keeps the page token as it is afterwards. */
async function tell<T>(
	{ folder, grant }: Walkr,
	op: string,
	words: { readonly [word: string]: unknown },
	answer: Schema<T>,
): Promise<T> {
	return await ask({ op, servr: folder(), token: grant.token, ...words }, answer, (token) => {
		grant.token = token;
	});
}
