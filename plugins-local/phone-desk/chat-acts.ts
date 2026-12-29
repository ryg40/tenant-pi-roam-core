// The texts and stops from the phone in SQLite: each one is stored before the phone hears "taken", and marked as sent
// before the chat engine gets it. So a repeat of the phone or a restart never sends one a second time.

import {
	and,
	arr,
	bool,
	EpochMs,
	eq,
	type FacetHost,
	gt,
	int,
	json,
	lit,
	lt,
	method,
	nullable,
	obj,
	oneOf,
	type PiRoamPrincipal,
	query,
	type Reference,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import type { ActWord } from "./chat-wire.ts";
import { phoneDeskPlugin } from "./plugin.ts";
import { WIRE_VERSION } from "./wire.ts";

/** `written`: nothing went out. `sent`: the engine may have it. `final`: settled. */
const ActStep = oneOf("written", "sent", "final");
const ActKindSchema = oneOf("send", "stop");
const ActStateSchema = oneOf("taken", "arrived", "refused", "unsure");

const Scalars = {
	act: str(),
	signIn: str(),
	hash: str(),
	address: str(),
	session: str(),
	/** `""` once it is known what came of it. */
	text: str(),
	turn: int(),
	coreTurn: int(),
	open: bool(),
	why: str(),
	reason: str(),
	/** When the server took it, and then when it was settled. */
	at: EpochMs,
	takenAt: EpochMs,
	/** When it went to the engine, and the newest turn of the chat then. */
	sentAt: EpochMs,
	sentTurn: int(),
};
const StoredActSchema = obj({ ...Scalars, kind: ActKindSchema, step: ActStep, state: ActStateSchema });
export type StoredAct = Static<typeof StoredActSchema>;

const TakenSchema = union([
	obj({ kind: lit("created"), row: StoredActSchema }),
	obj({ kind: lit("existing"), row: StoredActSchema }),
	obj({ kind: lit("conflict") }),
]);

/** The local store of the acts, one per server. */
export const ChatActs = phoneDeskPlugin.local("chat-acts", {
	version: 1,
	params: {},
	members: {
		get: method(obj({ act: str() }), nullable(StoredActSchema)),
		/** The acts that wait, and those settled after `since`. */
		recent: method(obj({ since: EpochMs }), arr(StoredActSchema)),
		take: method(StoredActSchema, TakenSchema),
		/** Writes a taken act anew. */
		write: method(StoredActSchema),
		prune: method(obj({ before: EpochMs })),
	},
});
export type ChatActStore = Pick<Reference<typeof ChatActs>, "get" | "recent" | "take" | "write" | "prune">;

const Acts = phoneDeskPlugin.table("acts", {
	version: 1,
	columns: {
		...Scalars,
		kind: json(ActKindSchema, { version: 1 }),
		step: json(ActStep, { version: 1 }),
		state: json(ActStateSchema, { version: 1 }),
	},
	key: ["act"],
	indexes: { by_open_at: ["open", "at", "act"] },
});

const openQuery = query(Acts).where((r) => eq(r.open, true));
const settledQuery = (since: EpochMs) => query(Acts).where((r) => and(eq(r.open, false), gt(r.at, since)));

/** Serves `ChatActs` on `host`. */
export function serveChatActs(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(ChatActs, (_params, self) => {
		const acts = self.table(Acts);
		return {
			get: ({ act }, ctx) => self.tx(async (tx) => (await tx.get(acts, { act })) ?? null, ctx),
			recent: ({ since }, ctx) =>
				self.tx(async (tx) => {
					const rows: StoredAct[] = [];
					for await (const row of tx.rows(acts, openQuery)) rows.push(row);
					for await (const row of tx.rows(acts, settledQuery(since))) rows.push(row);
					return rows;
				}, ctx),
			take: (row, ctx) =>
				self.tx(async (tx) => {
					const found = await tx.get(acts, { act: row.act });
					if (found === undefined) {
						tx.put(acts, row);
						return { kind: "created" as const, row };
					}
					// Another sign-in learns nothing of an act that is not its own.
					const same = found.hash === row.hash && found.signIn === row.signIn;
					return same ? { kind: "existing" as const, row: found } : { kind: "conflict" as const };
				}, ctx),
			write: (row, ctx) =>
				self.tx(async (tx) => {
					tx.put(acts, row);
					return null;
				}, ctx),
			prune: ({ before }, ctx) =>
				self.tx(async (tx) => {
					tx.deleteWhere(acts, (r) => and(eq(r.open, false), lt(r.at, before)));
					return null;
				}, ctx),
		};
	});
}

/** What the phone hears of an act. */
export const actWordOf = ({ act, kind, address, state, why, reason, at }: StoredAct): ActWord => ({
	v: WIRE_VERSION,
	act,
	kind,
	address,
	state,
	why,
	reason,
	at,
});
