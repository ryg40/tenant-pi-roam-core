// Something of the other computer that is read while a page shows it: at once, then again after a pause, and on request.

import {
	BACKGROUND_CONTEXT,
	type EpochMs,
	isChordError,
	type JsonValue,
	type PiRoamPrincipal,
	reportError,
	type Self,
	sleep,
} from "@earendil-works/pi-roam/v1";
import type { Failure } from "./own.ts";
import { ServrFailure } from "./run.ts";
import type { ReadState } from "./travelr-own.ts";

/** The longest pause after reads that failed. */
const FAILED_PAUSE_MS = 120_000;

/**
 * What `read` gives, read while `own` lives and `pauseMs` after each read. `read` gets the value before and answers the
 * same one when nothing is new. A failed read keeps the value, and the state says of when it is. The pause doubles with
 * each failed read in a row: a read of Walkr can start a program. One read at a time.
 */
export function readAgain<T extends JsonValue & object>(
	own: Self<PiRoamPrincipal>,
	pauseMs: number,
	read: (before: T | null) => Promise<T>,
) {
	const state = own.writable<ReadState>({ kind: "reading" });
	const value = own.writable<T | null>(null);
	let changed = false;
	let failed = 0;
	let out: Promise<void> | undefined;
	const readOnce = async () => {
		try {
			value.set(await read(value.value));
			state.set({ kind: "read", at: Date.now() as EpochMs, failure: null });
			failed = 0;
		} catch (error) {
			const failure = failureOf(error);
			failed += 1;
			state.set(state.value.kind === "read" ? { ...state.value, failure } : { kind: "failed", failure });
		}
	};
	const readNow = async () => {
		do {
			changed = false;
			await readOnce();
			// A write went out while this read ran: what it read can be of before.
		} while (changed);
	};
	const refresh = async () => {
		out ??= readNow().finally(() => {
			out = undefined;
		});
		await out;
		return null;
	};
	own.onLive(async (ctx) => {
		for (;;) {
			await refresh();
			// In steps, so that a good read on request ends the long pause.
			const steps = Math.min(2 ** (failed - 1), FAILED_PAUSE_MS / pauseMs);
			let step = 0;
			do {
				await sleep(pauseMs, ctx);
				step += 1;
			} while (failed > 0 && step < steps);
		}
	});
	return {
		state: own.derive([state], ([now]) => now),
		value: own.derive([value], ([now]) => now),
		refresh,
		/** Reads again after a write, also when a read runs now. */
		reread: () => {
			changed = true;
			refresh().catch(unlessReleased);
		},
	};
}

/** Reports why a read that nobody awaits failed, unless its reader ended meanwhile. */
function unlessReleased(error: unknown): void {
	if (!(isChordError(error) && error.code === "released"))
		reportError("servr: a read after a write failed", error, BACKGROUND_CONTEXT);
}

/** What a program answers that was told which revision the Pi has. */
type Revised<T> = { readonly kind: "same" } | { readonly kind: "read"; readonly revision: string; readonly read: T };

/** A `read` for `readAgain` that asks only for what is new: `ask` gets the revision of the value before, or `""`. */
export function whenNew<T>(ask: (revision: string) => Promise<Revised<T>>): (before: T | null) => Promise<T> {
	let revision = "";
	return async (before) => {
		const answer = await ask(before === null ? "" : revision);
		if (answer.kind === "read") {
			revision = answer.revision;
			return answer.read;
		}
		// Nothing new to what was never read: the program is not the one of this plugin.
		if (before === null) throw new ServrFailure("unreadable");
		return before;
	};
}

/** What an owner is told of `error`; an error of this plugin's own code goes on. */
export function failureOf(error: unknown): Failure {
	if (error instanceof ServrFailure) return error.failure;
	throw error;
}
