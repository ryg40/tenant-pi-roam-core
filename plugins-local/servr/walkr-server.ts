// The server side of Walkr: the lists, one session, the count at the link, and the writes. Each is read once for all
// owners' pages, and only while a page holds it. The page token of Walkr stays in this file's `grant`.

import {
	arr,
	awaitWithContext,
	bool,
	type FacetHost,
	int,
	invalid,
	method,
	nullable,
	obj,
	oneOf,
	type PiRoamPrincipal,
	type Self,
	str,
} from "@earendil-works/pi-roam/v1";
import { admitOwner, configFile } from "@earendil-works/pi-roam/v1/server";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { Copies, frameUrl, serveFrames } from "./frame-route.ts";
import { messages } from "./messages.ts";
import { folderOf, ServrFile } from "./own.server.ts";
import type { Failure } from "./own.ts";
import { servrPlugin } from "./plugin.ts";
import { failureOf, readAgain, whenNew } from "./read-again.ts";
import { ServrFailure } from "./run.ts";
import { ReadState } from "./travelr-own.ts";
import { readSession, send, sessionRows, type Walkr, waitingCount } from "./walkr.ts";
import {
	ActOn,
	FIRST_ROWS,
	type Group,
	Later,
	MORE_ROWS,
	Outcome,
	type Phase,
	type Session,
	Session as SessionSchema,
	WalkrMore,
	WalkrRow,
	WalkrSession,
	WalkrSessions,
	WalkrWaiting,
} from "./walkr-own.ts";

/** The pauses between two reads. Walkr reads all of its records for each list. */
const PAUSE_MS = { list: 15_000, session: 8_000, count: 60_000 } as const;

/** Makes a reader end with its last holder, as in `travelr-server.ts`. */
const WHILE_HELD = { reads: "while-held" } as const;
const WhileHeld = { reads: oneOf(WHILE_HELD.reads) };

/** The sessions of the list or of the archive. */
const Lists = servrPlugin.local("read-walkr", {
	version: 1,
	params: { ...WhileHeld, place: oneOf("listed", "archive") },
	members: { read: ReadState, rows: nullable(arr(WalkrRow)), refresh: method() },
});

/** One session. */
const One = servrPlugin.local("read-walkr-session", {
	version: 1,
	params: { ...WhileHeld, id: str() },
	members: {
		read: ReadState,
		session: nullable(SessionSchema),
		later: nullable(Later),
		refresh: method(),
		/** A page of HTML of the session by its name. */
		page: method(str(), str()),
	},
});

/** How many sessions wait. */
const Waiting = servrPlugin.local("read-waiting", {
	version: 1,
	params: WhileHeld,
	members: { count: nullable(int()), failed: bool() },
});

/** The writes. Without parameters, so a write outlives its page, and one press sends one write also when it is slow. */
const Desk = servrPlugin.local("desk", {
	version: 1,
	params: {},
	members: {
		/** The last write that ended, whatever came of it; the readers of its session read again. `nth` counts them. */
		last: nullable(obj({ nth: int(), id: str() })),
		act: method(ActOn, Outcome),
	},
});

/** Serves Walkr on `host`. */
export function serveWalkr(host: FacetHost<PiRoamPrincipal>): void {
	const copies = new Copies();
	const grant: Walkr["grant"] = { token: null };
	serveFrames(host, copies);

	host.serve(Lists, ({ place }, own) => {
		const walkr = { folder: folderFor(own), grant };
		const { state, value, refresh, reread } = readAgain(
			own,
			PAUSE_MS.list,
			whenNew((revision) => sessionRows(walkr, place === "archive", revision)),
		);
		onWrite(own, () => reread());
		return { read: state, rows: value, refresh };
	});
	host.serve(One, ({ id }, own) => {
		const walkr = { folder: folderFor(own), grant };
		let revision: number | null = null;
		let pages: ReadonlyMap<string, string> = new Map();
		type Read = { readonly session: Session; readonly later: Later | null };
		const { state, value, refresh, reread } = readAgain<Read>(own, PAUSE_MS.session, async (before) => {
			const answer = await readSession(walkr, id, before?.session.mode ?? null, revision, before?.later ?? null);
			const { later } = answer;
			if (answer.kind === "same") {
				if (before === null) throw new ServrFailure("unreadable");
				return later?.id === before.later?.id ? before : { ...before, later };
			}
			pages = new Map(answer.pages.map(({ name, html }) => [name, html]));
			revision = answer.revision;
			return { session: answer.session, later };
		});
		onWrite(own, (written) => {
			if (written === id) reread();
		});
		return {
			read: state,
			session: own.derive([value], ([now]) => now?.session ?? null),
			later: own.derive([value], ([now]) => now?.later ?? null),
			refresh,
			page: async (name) => {
				const html = pages.get(name);
				if (html === undefined) throw refusal({ why: "gone", detail: "" });
				return html;
			},
		};
	});
	host.serve(Waiting, (_params, own) => {
		const folder = folderFor(own);
		// Why the number isn't known, the page itself says.
		const { state, value, reread } = readAgain(own, PAUSE_MS.count, async () => ({
			count: await waitingCount(folder()),
		}));
		onWrite(own, () => reread());
		return {
			count: own.derive([value], ([now]) => now?.count ?? null),
			failed: own.derive(
				[state],
				([read]) => read.kind === "failed" || (read.kind === "read" && read.failure !== null),
			),
		};
	});
	host.serve(Desk, (_params, own) => {
		const walkr = { folder: folderFor(own), grant };
		const last = own.writable<{ readonly nth: number; readonly id: string } | null>(null);
		const running = new Set<string>();
		return {
			last: own.derive([last], ([now]) => now),
			act: async (on) => {
				// The mark that a session was opened says nothing of the owner's, so it stands in no one's way.
				const answers = on.act.kind !== "seen";
				if (answers && running.has(on.id)) throw refusal({ why: "busy", detail: "" });
				if (answers) running.add(on.id);
				try {
					return await send(walkr, on);
				} catch (error) {
					throw refusal(failureOf(error));
				} finally {
					if (answers) running.delete(on.id);
					last.set({ nth: (last.value?.nth ?? 0) + 1, id: on.id });
				}
			},
		};
	});

	host.serve(
		WalkrSessions,
		({ place }, _principal, _admitted, own) => {
			const list = own.get(Lists, { ...WHILE_HELD, place });
			const desk = own.get(Desk, {});
			return {
				read: list.read,
				groups: own.derive([list.rows], ([rows]) => (rows === null ? null : groupsOf(rows))),
				refresh: (ctx) => list.refresh(ctx),
				act: async (on, ctx) => {
					// From the list a session only moves: what an answer says shows on its own page.
					if (on.act.kind !== "archive" && on.act.kind !== "restore")
						throw refusal({ why: "refused", detail: "" });
					return await desk.act(on, ctx);
				},
			};
		},
		{ admit: admitOwner },
	);
	host.serve(
		WalkrMore,
		({ place, phase, from }, _principal, _admitted, own) => ({
			rows: own.derive([own.get(Lists, { ...WHILE_HELD, place }).rows], ([rows]) =>
				rowsOf(rows ?? [], phase).slice(from, from + MORE_ROWS),
			),
		}),
		{ admit: admitOwner },
	);
	host.serve(
		WalkrSession,
		({ id }, principal, _admitted, own) => {
			const one = own.get(One, { ...WHILE_HELD, id });
			const desk = own.get(Desk, {});
			const signIns = own.get(SignIns, {});
			return {
				read: one.read,
				session: one.session,
				later: one.later,
				refresh: (ctx) => one.refresh(ctx),
				frame: async (name, ctx) => {
					const html = await awaitWithContext(one.page(name, ctx), ctx);
					return await frameUrl(signIns, principal, id, copies.add(html), ctx);
				},
				act: async (act, ctx) => {
					const session = one.session.value;
					// Nothing is sent to a session that this Pi never read.
					if (session === null) throw refusal({ why: "gone", detail: "" });
					return await desk.act({ id, mode: session.mode, act }, ctx);
				},
			};
		},
		{ admit: admitOwner },
	);
	host.serve(
		WalkrWaiting,
		(_params, _principal, _admitted, own) => {
			const waiting = own.get(Waiting, WHILE_HELD);
			return { count: waiting.count, failed: waiting.failed };
		},
		{ admit: admitOwner },
	);
}

/** The order of the groups. */
const PHASES = ["waiting", "agent", "unreadable", "closed"] as const satisfies readonly Phase[];

/** The groups of `rows` that are not empty, each with its first rows: the list grows without a limit. */
function groupsOf(rows: readonly WalkrRow[]): Group[] {
	return PHASES.flatMap((phase) => {
		const group = rowsOf(rows, phase);
		return group.length === 0 ? [] : [{ phase, total: group.length, rows: group.slice(0, FIRST_ROWS) }];
	});
}

const rowsOf = (rows: readonly WalkrRow[], phase: Phase) => rows.filter((row) => row.phase === phase);

/** Servr's configured folder, as it is at each call. */
function folderFor(own: Self<PiRoamPrincipal>): () => string | undefined {
	const settings = own.follow(configFile(own, ServrFile).attach);
	return () => folderOf(settings.value);
}

/** Calls `body` with the session of each write that ends from now on. */
function onWrite(own: Self<PiRoamPrincipal>, body: (id: string) => void): void {
	let known: number | undefined;
	own.on(own.get(Desk, {}).last, ({ value }) => {
		const before = known;
		known = value?.nth ?? 0;
		// The first call has the write from before this reader.
		if (before !== undefined && value !== null && value.nth > before) body(value.id);
	});
}

/** The refusal of a call, with its words for the page. */
function refusal(failure: Failure): Error {
	return invalid("args", `servr: ${failure.why}`, {
		message: messages.message("failure", failure.why, failure.detail),
	});
}
