// The server side of Travelr: one read of servr's data for all owners' pages. The first view (summary, stale issues,
// proposed updates, and the lead initiative tree) travels in one hold answer; other trees, repo cards and older
// sessions are read on demand.

import { type FacetHost, invalid, method, nullable, oneOf, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { admitOwner, configFile } from "@earendil-works/pi-roam/v1/server";
import { folderOf, ServrFile } from "./own.server.ts";
import { servrPlugin } from "./plugin.ts";
import { readAgain, whenNew } from "./read-again.ts";
import { ask } from "./store-host.ts";
import {
	ReadState,
	Travelr,
	type TravelrFirstView,
	TravelrOverview,
	TravelrRead,
	type TravelrSession,
	type TravelrSessionPage,
} from "./travelr-own.ts";

/** The pause between two reads. Travelr writes its data a few times in an hour at most. */
const PAUSE_MS = 60_000;

/** Matches `SESSION_PAGE_SIZE` in servr's `travelr_page.py`. */
const SESSION_PAGE_SIZE = 50;

/** Matches `CURSOR_CHARS` in servr's `travelr_page.py`. */
const CURSOR_CHARS = /^[A-Za-z0-9_-]+$/;

const utf8 = new TextDecoder("utf-8", { fatal: true });

/**
 * The one value of the reader's parameter. It names nothing: Chord keeps a `local` without parameters as long as the
 * server runs, and one with parameters ends with its last holder. So nothing is read while no page shows it.
 */
export const WHILE_HELD = { reads: "while-held" } as const;

/** All of Travelr's data, read while an owner's page shows a part of it. */
export const TravelrData = servrPlugin.local("read-travelr", {
	version: 2,
	params: { reads: oneOf(WHILE_HELD.reads) },
	members: { read: ReadState, data: nullable(Travelr), refresh: method() },
});

function firstViewOf(data: Travelr): TravelrFirstView {
	const lead = data.summary.initiatives.find((init) => init.total > 0) ?? data.summary.initiatives[0];
	const leadInitiative =
		lead === undefined ? null : (data.initiatives.find((tree) => tree.initiative.id === lead.id) ?? null);
	return {
		summary: data.summary,
		stale: data.stale,
		proposals: data.proposals,
		leadInitiative,
	};
}

/** Serves Travelr on `host`. */
export function serveTravelr(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(TravelrData, (_params, own) => {
		const settings = own.follow(configFile(own, ServrFile).attach);
		const { state, value, refresh } = readAgain(
			own,
			PAUSE_MS,
			whenNew((revision) => ask({ op: "travelr", servr: folderOf(settings.value), revision }, TravelrRead)),
		);
		return { read: state, data: value, refresh };
	});
	host.serve(
		TravelrOverview,
		(_params, _principal, _admitted, own) => {
			const travelr = own.get(TravelrData, WHILE_HELD);
			// `readAgain` stamps `read.at` on every poll even when data did not change. Travelr's view only shows
			// `read.at` on a failed refresh, so keep the same object while healthy: zero wire messages while unchanged.
			let healthyRead: ReadState | undefined;
			const read = own.derive([travelr.read], ([now]) => {
				if (now.kind === "read" && now.failure === null) {
					healthyRead ??= now;
					return healthyRead;
				}
				healthyRead = undefined;
				return now;
			});
			return {
				read,
				overview: own.derive([travelr.data], ([data]) => (data === null ? null : firstViewOf(data))),
				refresh: (ctx) => travelr.refresh(ctx),
				sessions: async (cursor) => {
					const data = travelr.data.value;
					return data === null ? null : sessionPage(data.sessions, cursor);
				},
				repo: async (name) => {
					const data = travelr.data.value;
					return data === null ? null : (data.repos.find((card) => card.repo.name === name) ?? null);
				},
				initiative: async (id) => {
					const data = travelr.data.value;
					return data === null ? null : (data.initiatives.find((tree) => tree.initiative.id === id) ?? null);
				},
			};
		},
		{ admit: admitOwner },
	);
}

function cursorOf(session: TravelrSession): string {
	return Buffer.from(JSON.stringify([session.endedAt, session.sessionKey]), "utf8").toString("base64url");
}

function badCursor() {
	return invalid("args", "servr: bad cursor", { message: "The cursor is not the next value of an answer." });
}

function decodeCursor(cursor: string): readonly [string, string] {
	if (!CURSOR_CHARS.test(cursor) || cursor.length % 4 === 1) throw badCursor();
	let parsed: unknown;
	try {
		parsed = JSON.parse(utf8.decode(Buffer.from(cursor, "base64url")));
	} catch {
		throw badCursor();
	}
	if (!Array.isArray(parsed) || parsed.length !== 2 || typeof parsed[0] !== "string" || typeof parsed[1] !== "string")
		throw badCursor();
	return [parsed[0], parsed[1]];
}

function parseTime(value: string): number {
	const ms = Date.parse(value);
	return Number.isNaN(ms) ? -1000 : ms;
}

function sessionPage(all: readonly TravelrSession[], cursor: string | null): TravelrSessionPage {
	let after: readonly TravelrSession[] = all;
	if (cursor !== null) {
		const [endedAt, sessionKey] = decodeCursor(cursor);
		// `all` is already sorted descending by servr; slice after the last equal mark when still present.
		const found = all.findLastIndex((session) => session.endedAt === endedAt && session.sessionKey === sessionKey);
		if (found !== -1) after = all.slice(found + 1);
		else {
			const markMs = parseTime(endedAt);
			after = all.filter((session) => {
				const ms = parseTime(session.endedAt);
				return ms < markMs || (ms === markMs && session.sessionKey < sessionKey);
			});
		}
	}
	const items = after.slice(0, SESSION_PAGE_SIZE);
	const last = items.at(-1);
	const next = after.length > items.length && last !== undefined ? cursorOf(last) : null;
	return { items, next };
}
