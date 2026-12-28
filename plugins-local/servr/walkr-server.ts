// The server side of Walkr: serves the bundled page route, the owner-only `pass` bridge, and the waiting count at the
// title-bar link. The page token of Walkr stays in this file's `grant`.

import {
	bool,
	constant,
	type FacetHost,
	int,
	invalid,
	method,
	nullable,
	obj,
	oneOf,
	type PiRoamPrincipal,
	type Self,
} from "@earendil-works/pi-roam/v1";
import { admitOwner, configFile } from "@earendil-works/pi-roam/v1/server";
import { serveWalkrRoute } from "./frame-route.ts";
import { messages } from "./messages.ts";
import { folderOf, ServrFile } from "./own.server.ts";
import type { Failure } from "./own.ts";
import { servrPlugin } from "./plugin.ts";
import { failureOf, readAgain } from "./read-again.ts";
import { createWalkrRunner, passWalkr, type Walkr, waitingSnapshot } from "./walkr.ts";
import { WalkrArrivalTracker } from "./walkr-arrivals.ts";
import { NO_WALKR_ARRIVALS, PassAnswer, PassRequest, WalkrArrivals, WalkrBridge, WalkrWaiting } from "./walkr-own.ts";
import { WALKR_DIGEST, WALKR_PROTOCOL } from "./walkr-ui/walkr-ui.mjs";

/** The pause between two reads of the waiting count. */
const COUNT_PAUSE_MS = 60_000;

/** Makes a reader end with its last holder, as in `travelr-server.ts`. */
const WHILE_HELD = { reads: "while-held" } as const;
const WhileHeld = { reads: oneOf(WHILE_HELD.reads) };

/** How many sessions wait and which waiting sessions arrived on the last full read. */
const Waiting = servrPlugin.local("read-waiting", {
	version: 2,
	params: WhileHeld,
	members: { count: nullable(int()), failed: bool(), arrivals: WalkrArrivals },
});

/** Shared write desk: passes Walkr requests and notifies the waiting count after each successful POST. */
const Desk = servrPlugin.local("desk", {
	version: 2,
	params: {},
	members: {
		last: nullable(obj({ nth: int() })),
		pass: method(PassRequest, PassAnswer),
	},
});

/** Serves Walkr on `host`. */
export function serveWalkr(host: FacetHost<PiRoamPrincipal>): void {
	const grant: Walkr["grant"] = { token: null };
	serveWalkrRoute(host);

	host.serve(Waiting, (_params, own) => {
		const folder = folderFor(own);
		const tracker = new WalkrArrivalTracker();
		const arrivals = own.writable<WalkrArrivals>(NO_WALKR_ARRIVALS);
		// Why the number isn't known, the page itself says.
		const { state, value, reread } = readAgain(own, COUNT_PAUSE_MS, async () => {
			try {
				const read = await waitingSnapshot(folder());
				const nextArrivals = tracker.onRead(read);
				if (nextArrivals !== undefined) arrivals.set(nextArrivals);
				return { count: read.count };
			} catch (error) {
				arrivals.set(tracker.onFailure());
				throw error;
			}
		});
		onWrite(own, () => reread());
		return {
			count: own.derive([value], ([now]) => now?.count ?? null),
			failed: own.derive(
				[state],
				([read]) => read.kind === "failed" || (read.kind === "read" && read.failure !== null),
			),
			arrivals: own.derive([arrivals], ([now]) => now),
		};
	});
	host.serve(Desk, (_params, own) => {
		const runner = createWalkrRunner();
		let deskClosed = false;
		own.open(
			async () => runner,
			(active) => {
				deskClosed = true;
				active.close();
			},
		);
		const walkr = { folder: folderFor(own), grant, runner };
		const last = own.writable<{ readonly nth: number } | null>(null);
		return {
			last: own.derive([last], ([now]) => now),
			pass: async (request) => {
				try {
					const answer = await passWalkr(walkr, request, WALKR_PROTOCOL);
					if (
						!deskClosed &&
						request.method === "POST" &&
						// Marking a session seen clears only `isNew` and never changes the waiting count.
						!request.path.endsWith("/seen") &&
						answer.kind === "answer" &&
						answer.status >= 200 &&
						answer.status < 300
					) {
						last.set({ nth: (last.value?.nth ?? 0) + 1 });
					}
					return answer;
				} catch (error) {
					throw refusal(failureOf(error));
				}
			},
		};
	});
	host.serve(
		WalkrBridge,
		(_params, _principal, _admitted, own) => {
			const desk = own.get(Desk, {});
			return {
				digest: constant(WALKR_DIGEST),
				pass: (request, ctx) => desk.pass(request, ctx),
			};
		},
		{ admit: admitOwner },
	);
	host.serve(
		WalkrWaiting,
		(_params, _principal, _admitted, own) => {
			const waiting = own.get(Waiting, WHILE_HELD);
			return {
				count: waiting.count,
				failed: waiting.failed,
				arrivals: waiting.arrivals,
			};
		},
		{ admit: admitOwner },
	);
}

/** Servr's configured folder, as it is at each call. */
function folderFor(own: Self<PiRoamPrincipal>): () => string | undefined {
	const settings = own.follow(configFile(own, ServrFile).attach);
	return () => folderOf(settings.value);
}

/** Calls `body` after each successful POST from now on. */
function onWrite(own: Self<PiRoamPrincipal>, body: () => void): void {
	let known: number | undefined;
	own.on(own.get(Desk, {}).last, ({ value }) => {
		const before = known;
		known = value?.nth ?? 0;
		// The first call has the write from before this reader.
		if (before !== undefined && value !== null && value.nth > before) body();
	});
}

/** The refusal of a call, with its words for the page. */
function refusal(failure: Failure): Error {
	return invalid("args", `servr: ${failure.why}`, {
		message: messages.message("failure", failure.why, failure.detail),
	});
}
