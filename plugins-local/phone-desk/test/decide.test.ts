// Pure table-driven tests for `decide(row, facts, now)`, covering every numbered line (1-9) of desk-design/design.md.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { EpochMs } from "@earendil-works/pi-roam/v1";
import { type Action, type DecideLimits, decide, type Facts } from "../decide.ts";
import type { StoredPress } from "../store.ts";
import type { SourceQuestion, Words } from "../wire.ts";
import { DEFAULT_PARTS, RECOMMENDED_PARTS } from "./stand-in.ts";

const PI = "pi_112233445566";
const NOW = 1_798_150_100_000;
const LIMITS: DecideLimits = { waitLimitMs: 15 * 60_000, sentSecondLookMs: 3_000, sentLookMaxMs: 60_000 };
const TOMATOES: readonly Words[] = [{ part: "0", words: "Tomatoes and beans" }];
const TOMATOES_REC: readonly Words[] = [{ part: "0", words: "Tomatoes and beans (Recommended)" }];
const HERBS: readonly Words[] = [{ part: "0", words: "Herbs only" }];

function makeQuestion(overrides: Partial<SourceQuestion> = {}): SourceQuestion {
	return {
		q: "q_0123456789abcdef01234567",
		kind: "dialog",
		address: "t1",
		from: "garden-planner",
		space: "Garden",
		at: NOW - 60_000,
		quiet: false,
		open: true,
		note: "",
		version: "v1",
		lookup: { item: "item_1" },
		parts: DEFAULT_PARTS,
		...overrides,
	};
}

function makeRow(overrides: Partial<StoredPress> = {}): StoredPress {
	return {
		press: "p_00000000-0000-4000-8000-000000000001",
		seq: 1,
		rev: 1,
		pi: PI,
		q: "q_0123456789abcdef01234567",
		source: "dialogs",
		signIn: "si_1",
		hash: "hash",
		address: "t1",
		lookup: { item: "item_1" },
		answers: [{ part: "0", choices: ["0"], own: null }],
		originalWords: [...TOMATOES],
		step: "written",
		sentWhy: "",
		open: true,
		state: "taken",
		why: "",
		by: "",
		answer: [],
		tries: 0,
		at: (NOW - 1_000) as EpochMs,
		...overrides,
	};
}

function makeFacts(overrides: Partial<Facts> = {}): Facts {
	return {
		pi: PI,
		deskState: "live",
		open: makeQuestion(),
		confirmed: undefined,
		unsure: false,
		sentLiveSince: undefined,
		lastLook: undefined,
		sentLookRetryAt: undefined,
		limits: LIMITS,
		...overrides,
	};
}

type Case = {
	readonly title: string;
	readonly row: StoredPress;
	readonly facts: Facts;
	readonly now?: number;
	readonly expect: Action;
};

describe("decide(row, facts, now): lines 1-9 of desk-design/design.md", () => {
	const qOpen = makeQuestion();
	const qTerminalEmpty = makeQuestion({ kind: "terminal", parts: [], note: "Only in terminal" });
	const qOwnFalse = makeQuestion({ parts: DEFAULT_PARTS.map((p) => ({ ...p, own: false })) });
	const qRec = makeQuestion({ parts: RECOMMENDED_PARTS });

	const cases: readonly Case[] = [
		// Line 1: `final`: nothing. Another `pi`: `refused other_pi`.
		{
			title: "L1: final row does nothing",
			row: makeRow({ step: "final", open: false, state: "arrived", by: "phone", answer: [...TOMATOES] }),
			facts: makeFacts(),
			expect: { kind: "none" },
		},
		{
			title: "L1: another pi is refused other_pi even while offline",
			row: makeRow({ pi: "pi_other" }),
			facts: makeFacts({ deskState: "starting" }),
			expect: { kind: "final", state: "refused", why: "other_pi", by: "", answer: [] },
		},

		// Line 2: confirmed answer: `arrived` with same original words, else `already`.
		{
			title: "L2: confirmed answer matching original words (with Recommended) settles arrived preserving desk author",
			row: makeRow({ originalWords: [...TOMATOES_REC] }),
			facts: makeFacts({ deskState: "no_hc", open: qRec, confirmed: { answer: TOMATOES_REC, by: "desk" } }),
			expect: { kind: "final", state: "arrived", why: "", by: "desk", answer: TOMATOES_REC },
		},
		{
			title: "L2: confirmed answer with different words settles already preserving author",
			row: makeRow({ step: "sent" }),
			facts: makeFacts({ unsure: true, confirmed: { answer: HERBS, by: "phone" } }),
			expect: { kind: "final", state: "already", why: "", by: "phone", answer: HERBS },
		},
		{
			title: "L2: invalid press with empty originalWords settles already (never arrived)",
			row: makeRow({ originalWords: [] }),
			facts: makeFacts({ confirmed: { answer: [], by: "" } }),
			expect: { kind: "final", state: "already", why: "", by: "", answer: [] },
		},
		{
			title: "L2: unclear original words settle unsure for sent and refused gone for written",
			row: makeRow({ step: "sent", originalWords: [{ part: "0", words: "1,,3" }] }),
			facts: makeFacts({ confirmed: { answer: [{ part: "0", words: "1,3" }], by: "" } }),
			expect: { kind: "final", state: "unsure", why: "", by: "", answer: [] },
		},
		{
			title: "L2: unclear original words settle refused gone for unsent written press",
			row: makeRow({ step: "written", originalWords: [{ part: "0", words: "my  file" }] }),
			facts: makeFacts({ confirmed: { answer: [{ part: "0", words: "my file" }], by: "" } }),
			expect: { kind: "final", state: "refused", why: "gone", by: "", answer: [] },
		},

		// Line 3: `written` + mark "unsure": `refused terminal`, also when not live.
		{
			title: "L3: written press on unsure question refuses terminal when live",
			row: makeRow({ step: "written" }),
			facts: makeFacts({ unsure: true }),
			expect: { kind: "final", state: "refused", why: "terminal", by: "", answer: [] },
		},
		{
			title: "L3: written press on unsure question refuses terminal even while no_hc",
			row: makeRow({ step: "written" }),
			facts: makeFacts({ deskState: "no_hc", open: undefined, unsure: true }),
			expect: { kind: "final", state: "refused", why: "terminal", by: "", answer: [] },
		},

		// Line 4: Not live: wait for live.
		{
			title: "L4: written press waits for live when starting or no_hc (even past 15 min)",
			row: makeRow({ waitSince: (NOW - 20 * 60_000) as EpochMs }),
			facts: makeFacts({ deskState: "no_hc" }),
			expect: { kind: "wait", until: null, reason: "live" },
		},
		{
			title: "L4: sent press waits for live when starting (even past 60 s)",
			row: makeRow({ step: "sent" }),
			facts: makeFacts({ deskState: "starting", sentLiveSince: NOW - 90_000 }),
			expect: { kind: "wait", until: null, reason: "live" },
		},

		// Line 5: `sent`: 0 s and 3 s looks started after their moment, growing wait on fault, 60 s hard cap.
		{
			title: "L5: sent press runs first look at 0 s",
			row: makeRow({ step: "sent" }),
			facts: makeFacts({ sentLiveSince: NOW }),
			expect: { kind: "look" },
		},
		{
			title: "L5: sent press waits until 3 s after first look succeeds",
			row: makeRow({ step: "sent" }),
			facts: makeFacts({ sentLiveSince: NOW - 1_000, lastLook: { kind: "open", startedAt: NOW - 1_000 } }),
			expect: { kind: "wait", until: NOW + 2_000, reason: "sent_look" },
		},
		{
			title: "L5: sent press runs second look at 3 s when prior look started before 3 s",
			row: makeRow({ step: "sent" }),
			facts: makeFacts({ sentLiveSince: NOW - 5_000, lastLook: { kind: "open", startedAt: NOW - 5_000 } }),
			expect: { kind: "look" },
		},
		{
			title: "L5: sent press without sentWhy settles unsure after look started at >= 3 s (open, gone, or unknown)",
			row: makeRow({ step: "sent" }),
			facts: makeFacts({ sentLiveSince: NOW - 4_000, lastLook: { kind: "gone", startedAt: NOW - 1_000 } }),
			expect: { kind: "final", state: "unsure", why: "", by: "", answer: [] },
		},
		{
			title: "L5: sent press with sentWhy settles refused(sentWhy) when post-3s look says open",
			row: makeRow({ step: "sent", sentWhy: "changed" }),
			facts: makeFacts({ sentLiveSince: NOW - 4_000, lastLook: { kind: "open", startedAt: NOW - 1_000 } }),
			expect: { kind: "final", state: "refused", why: "changed", by: "", answer: [] },
		},
		{
			title: "L5: sent press with sentWhy settles refused(gone) when post-3s look says gone",
			row: makeRow({ step: "sent", sentWhy: "not_taken" }),
			facts: makeFacts({ sentLiveSince: NOW - 4_000, lastLook: { kind: "gone", startedAt: NOW - 1_000 } }),
			expect: { kind: "final", state: "refused", why: "gone", by: "", answer: [] },
		},
		{
			title: "L5: sent press waits for sentLookRetryAt capped at 60 s after a failed look",
			row: makeRow({ step: "sent" }),
			facts: makeFacts({ sentLiveSince: NOW - 59_000, sentLookRetryAt: NOW + 10_000 }),
			expect: { kind: "wait", until: NOW + 1_000, reason: "look_retry" },
		},
		{
			title: "L5: sent press ends at 60 s cap even after partial success followed by faults",
			row: makeRow({ step: "sent", sentWhy: "" }),
			facts: makeFacts({
				sentLiveSince: NOW - 60_000,
				lastLook: { kind: "open", startedAt: NOW - 60_000 },
				sentLookRetryAt: NOW + 10_000,
			}),
			expect: { kind: "final", state: "unsure", why: "", by: "", answer: [] },
		},
		{
			title: "L5: sent press with sentWhy ends at 60 s cap using last good gone look",
			row: makeRow({ step: "sent", sentWhy: "changed" }),
			facts: makeFacts({ sentLiveSince: NOW - 60_000, lastLook: { kind: "gone", startedAt: NOW - 60_000 } }),
			expect: { kind: "final", state: "refused", why: "gone", by: "", answer: [] },
		},

		// Line 6: `written`, 15 min after `waitSince`: `not_taken` when in list now, else `gone`.
		{
			title: "L6: written press expired while in list settles refused not_taken",
			row: makeRow({ waitSince: (NOW - 15 * 60_000) as EpochMs }),
			facts: makeFacts({ open: qOpen }),
			expect: { kind: "final", state: "refused", why: "not_taken", by: "", answer: [] },
		},
		{
			title: "L6: written press expired while absent from list settles refused gone",
			row: makeRow({ waitSince: (NOW - 15 * 60_000) as EpochMs }),
			facts: makeFacts({ open: undefined }),
			expect: { kind: "final", state: "refused", why: "gone", by: "", answer: [] },
		},

		// Line 7: `written`, before `retryAt`: wait.
		{
			title: "L7: written press waits until retryAt capped at 15 min waitSince",
			row: makeRow({ waitSince: (NOW - 15 * 60_000 + 1_500) as EpochMs, retryAt: (NOW + 30_000) as EpochMs }),
			facts: makeFacts(),
			expect: { kind: "wait", until: NOW + 1_500, reason: "retry" },
		},

		// Line 8: `written`, not in list of its source: look, then gone/unknown -> refused gone, open/fault -> write_wait.
		{
			title: "L8: written press absent from source list runs one look",
			row: makeRow(),
			facts: makeFacts({ open: undefined, lastLook: undefined }),
			expect: { kind: "look" },
		},
		{
			title: "L8: written press absent after look gone settles refused gone",
			row: makeRow(),
			facts: makeFacts({ open: undefined, lastLook: { kind: "gone", startedAt: NOW } }),
			expect: { kind: "final", state: "refused", why: "gone", by: "", answer: [] },
		},
		{
			title: "L8: written press absent after look unknown settles refused gone",
			row: makeRow(),
			facts: makeFacts({ open: undefined, lastLook: { kind: "unknown", startedAt: NOW } }),
			expect: { kind: "final", state: "refused", why: "gone", by: "", answer: [] },
		},
		{
			title: "L8: written press absent after look open writes a wait (never sends directly from look)",
			row: makeRow(),
			facts: makeFacts({ open: undefined, lastLook: { kind: "open", startedAt: NOW } }),
			expect: { kind: "write_wait" },
		},
		{
			title: "L8: written press absent after look fault writes a wait",
			row: makeRow(),
			facts: makeFacts({ open: undefined, lastLook: { kind: "fault", startedAt: NOW } }),
			expect: { kind: "write_wait" },
		},

		// Line 9: `written`, in list: transient hold waits, else terminal first, then bad_answer, else send.
		{
			title: "L9: transient between/lost/parked terminal holds write_wait instead of refusing terminal",
			row: makeRow(),
			facts: makeFacts({ open: { ...qTerminalEmpty, waits: true } }),
			expect: { kind: "write_wait" },
		},
		{
			title: "L9: terminal placeholder with empty parts refuses terminal (not bad_answer)",
			row: makeRow(),
			facts: makeFacts({ open: qTerminalEmpty }),
			expect: { kind: "final", state: "refused", why: "terminal", by: "", answer: [] },
		},
		{
			title: "L9: invalid answer or own text after own=false refuses bad_answer",
			row: makeRow({
				answers: [{ part: "0", choices: [], own: "typed" }],
				originalWords: [{ part: "0", words: "typed" }],
			}),
			facts: makeFacts({ open: qOwnFalse }),
			expect: { kind: "final", state: "refused", why: "bad_answer", by: "", answer: [] },
		},
		{
			title: "L9: valid written press in source list sends (even if an earlier look said unknown before reopen)",
			row: makeRow(),
			facts: makeFacts({ open: qOpen, lastLook: { kind: "unknown", startedAt: NOW - 10 } }),
			expect: { kind: "send", question: qOpen },
		},
	];

	for (const tc of cases) {
		it(tc.title, () => {
			assert.deepEqual(decide(tc.row, tc.facts, tc.now ?? NOW), tc.expect);
		});
	}
});
