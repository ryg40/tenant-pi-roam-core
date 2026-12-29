// Fixed-seed randomized model test against the real SQLite store and a counting source stand-in.
// Records violations outside the source, checks after every action, tracks send entries per press, gates `sent` commits and 3 s looks, and seeds all IDs.
// Run a long multi-seed sweep by hand with: MODEL_SEEDS=150 MODEL_STEPS=120 node --import @earendil-works/pi-roam/v1/testing/register --test test/model.test.ts

import assert from "node:assert/strict";
import { cp, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { type Context, BACKGROUND_CONTEXT as context, type EpochMs, withAbortSignal } from "@earendil-works/pi-roam/v1";
import { type TestServer, testServer } from "@earendil-works/pi-roam/v1/testing";
import { type DeskStore, PhoneDesk } from "../desk.ts";
import type { Looked, Prepared, Sent } from "../source.ts";
import { Store } from "../store.ts";
import {
	type Answer,
	compareWords,
	isFinalState,
	originalWordsOf,
	type PressWord,
	type SourceQuestion,
	type Words,
} from "../wire.ts";
import { FakeClock, RECOMMENDED_PARTS, STAND_IN_KEY, standInFiles, TestAgentSource, TWO_PARTS } from "./stand-in.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const SEED_COUNT = Number(process.env.MODEL_SEEDS ?? "50");
const STEPS_PER_SEED = Number(process.env.MODEL_STEPS ?? "100");
const BASE_SEED = Number(process.env.MODEL_BASE_SEED ?? "20261225");

function mulberry32(seed: number): () => number {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

const pickInt = (rng: () => number, max: number): number => Math.floor(rng() * max);
const pickOne = <T>(rng: () => number, items: readonly T[]): T => items[pickInt(rng, items.length)]!;

type PressRecord = {
	readonly press: string;
	readonly q: string;
	readonly signIn: "phoneA" | "phoneB";
	readonly expectOtherPi: boolean;
};

type SentLookTrack = {
	liveSince: number | undefined;
	readonly lookStarts: number[];
};

/** Checks one randomized seed against a real SQLite store with restarts, write faults, source faults, and two phones. */
async function runSeed(
	seed: number,
	server: TestServer,
): Promise<{
	presses: number;
	restarts: number;
	sends: number;
	arrived: number;
	already: number;
	refused: number;
	unsure: number;
}> {
	const rng = mulberry32(seed);
	const clock = new FakeClock(1_798_150_000_000 + Math.abs(seed - 20261225) * 10_000_000);
	const nextHex = (n: number): string => Array.from({ length: n }, () => pickInt(rng, 16).toString(16)).join("");
	const nextQId = (): string => `q_${nextHex(24)}`;
	const nextPressId = (): string => `p_${nextHex(8)}-${nextHex(4)}-4${nextHex(3)}-8${nextHex(3)}-${nextHex(12)}`;

	const srcMain = new TestAgentSource(() => clock.now(), "dialogs", {
		prepareMs: 4_000,
		sendMs: 8_000,
		lookMs: 4_000,
	});
	const srcOther = new TestAgentSource(() => clock.now(), "other");

	const violations: string[] = [];
	const violate = (msg: string): void => {
		violations.push(`seed=${seed}: ${msg}`);
	};
	const assertNoViolations = (): void => {
		if (violations.length > 0) assert.fail(violations.join("\n"));
	};

	const typedForQ = new Map<string, number>();
	const receiptWords = new Map<string, readonly Words[]>();
	const committedReceiptWords = new Map<string, readonly Words[]>();
	const deskNotifiedReceipt = new Map<string, readonly Words[]>();
	const unsureQuestions = new Set<string>();
	const committedPresses = new Set<string>();
	const pressToQ = new Map<string, string>();
	const activeSentPressByQ = new Map<string, string>();
	const sendEntriesByPress = new Map<string, number>();
	const sendLockedPress = new Set<string>();
	const sentLookTrack = new Map<string, SentLookTrack>();
	const inFlightFinalQ = new Set<string>();
	const maxRevSeen = new Map<string, number>();
	const lastCallByQ = new Map<string, { prepare: number; send: number; look: number }>();
	const allPresses: PressRecord[] = [];
	const knownQs: SourceQuestion[] = [];
	let faultEnabled = false;
	let deskRunning = false;
	let forceFailNextSync = false;
	let suppressSyncFault = false;
	let restarts = 0;
	let totalSends = 0;
	let writeFailBudget = 24;

	const emittedOpen = new Map<string, { readonly version: string; readonly kind: SourceQuestion["kind"] }>();
	const syncEmitted = (): void => {
		emittedOpen.clear();
		for (const q of srcMain.open.values()) emittedOpen.set(q.q, { version: q.version, kind: q.kind });
		for (const [q, d] of srcMain.done) {
			if (d.kind === "answered") recordReceipt(q, d.answer, true);
		}
	};
	const origEmit = srcMain.emit.bind(srcMain);
	srcMain.emit = (): void => {
		if (srcMain.listeners.size > 0) syncEmitted();
		origEmit();
	};
	const origFollow = srcMain.follow.bind(srcMain);
	srcMain.follow = (told, ctx) => {
		syncEmitted();
		return origFollow(told, ctx);
	};

	const syncLiveSince = (): void => {
		if (!deskRunning || !srcMain.ready || srcMain.noHc) return;
		const now = clock.now();
		for (const track of sentLookTrack.values()) {
			if (track.liveSince === undefined) track.liveSince = now;
		}
	};

	const setSourceState = (next: { readonly ready?: boolean; readonly noHc?: boolean }): void => {
		srcMain.setState(next);
		syncLiveSince();
	};

	const recordReceipt = (q: string, words: readonly Words[], notified: boolean): void => {
		if (!receiptWords.has(q)) receiptWords.set(q, words);
		if (notified && !deskNotifiedReceipt.has(q)) deskNotifiedReceipt.set(q, receiptWords.get(q)!);
		unsureQuestions.delete(q);
	};

	const checkGuard = (q: string, kind: "prepare" | "send" | "look"): void => {
		const prev = lastCallByQ.get(q) ?? { prepare: -Infinity, send: -Infinity, look: -Infinity };
		const now = clock.now();
		if (now - prev[kind] < 250 && now - prev[kind] >= 0) {
			violate(`repeated ${kind} on ${q} within ${now - prev[kind]} ms`);
		}
		prev[kind] = now;
		lastCallByQ.set(q, prev);
	};

	const pickValidAnswer = (q: SourceQuestion): readonly Answer[] =>
		q.parts.map((p) => ({
			part: p.part,
			choices: [p.choices[pickInt(rng, Math.min(2, p.choices.length))]!.id],
			own: null,
		}));

	let abort = new AbortController();
	let liveCtx: Context = withAbortSignal(abort.signal, context);
	let rawStore = server.host.hold(Store, {}, liveCtx);
	let desk!: PhoneDesk;
	let deskDone!: Promise<void>;

	const commitDeskAnswerAndDrop = async (q: SourceQuestion): Promise<boolean> => {
		if (!srcMain.open.has(q.q) || q.parts.length === 0 || receiptWords.has(q.q)) return false;
		const words = srcMain.answerAtDesk(q.q, pickValidAnswer(q), true);
		if (words === undefined) return false;
		recordReceipt(q.q, words, true);
		if (srcMain.ready && !srcMain.noHc) {
			suppressSyncFault = true;
			try {
				await desk.flushQuestions(liveCtx).catch(() => {});
			} finally {
				suppressSyncFault = false;
			}
		}
		if (committedReceiptWords.has(q.q)) {
			srcMain.done.delete(q.q);
			srcMain.emit();
			return true;
		}
		return false;
	};

	srcMain.onPrepare = async (question, _answers, ctx): Promise<Prepared> => {
		checkGuard(question.q, "prepare");
		if (!faultEnabled) return { kind: "ready" };
		const r = rng();
		if (r < 0.08) return { kind: "not_now", why: rng() < 0.5 ? "waits" : "not_live" };
		if (r < 0.13)
			return { kind: "refused", why: pickOne(rng, ["changed", "terminal", "bad_answer", "not_taken"] as const) };
		if (r < 0.17) throw new Error("model prepare throw");
		if (r < 0.2) {
			await new Promise<void>((resolve) =>
				ctx.abortSignal?.addEventListener("abort", () => resolve(), { once: true }),
			);
			throw new Error("model prepare timeout");
		}
		if (r < 0.25 && srcMain.open.has(question.q)) srcMain.ask({ ...question, version: undefined });
		if (
			r >= 0.25 &&
			r < 0.42 &&
			srcMain.open.has(question.q) &&
			question.parts.length > 0 &&
			!receiptWords.has(question.q)
		) {
			const committed = await commitDeskAnswerAndDrop(question);
			if (committed) {
				if (rng() < 0.5) {
					// Stale reopen with the same version after receipt is committed and dropped from follow.
					srcMain.ask({ ...question });
					return { kind: "ready" };
				}
				return { kind: "refused", why: "not_taken" };
			}
		}
		return { kind: "ready" };
	};

	srcMain.onSend = async (question, answers, version, ctx): Promise<Sent> => {
		checkGuard(question.q, "send");
		const pressId = activeSentPressByQ.get(question.q);
		if (pressId === undefined) {
			violate(`send entered for ${question.q} with no press in sent step`);
		} else {
			const entries = (sendEntriesByPress.get(pressId) ?? 0) + 1;
			sendEntriesByPress.set(pressId, entries);
			if (sendLockedPress.has(pressId)) {
				violate(`press ${pressId} re-entered send without no-effect proof (entries=${entries})`);
			}
			sendLockedPress.add(pressId);
		}
		if (unsureQuestions.has(question.q) && !receiptWords.has(question.q)) {
			violate(`send entered for ${question.q} after unsure`);
		}
		if (deskNotifiedReceipt.has(question.q) || committedReceiptWords.has(question.q)) {
			violate(`send entered for ${question.q} after confirmed answer`);
		}
		const emitted = emittedOpen.get(question.q);
		if (emitted === undefined || emitted.version !== version || emitted.kind === "terminal") {
			violate(
				`send entered for ${question.q} with stale emitted state (emitted=${emitted?.kind ?? "missing"}, got=${version}, want=${emitted?.version ?? "none"})`,
			);
		}
		if (!srcMain.ready || srcMain.noHc) {
			violate(`send entered for ${question.q} while source not live`);
		}
		totalSends++;

		const words = originalWordsOf(question.parts, answers);
		let unlockedNotNow = false;
		let settledTaken = false;
		try {
			const live = srcMain.open.get(question.q);
			if (live === undefined || live.version !== version || live.kind === "terminal") {
				return { kind: "refused", why: "not_taken" };
			}
			if (faultEnabled) {
				const r = rng();
				if (r < 0.14) {
					unlockedNotNow = true;
					if (pressId !== undefined) sendLockedPress.delete(pressId);
					return { kind: "not_now", why: rng() < 0.5 ? "waits" : "not_live" };
				}
				if (r < 0.22) return { kind: "refused", why: pickOne(rng, ["changed", "not_taken", "terminal"] as const) };
				if (r < 0.36) {
					const nextCount = (typedForQ.get(question.q) ?? 0) + 1;
					typedForQ.set(question.q, nextCount);
					if (nextCount > 1) violate(`question ${question.q} typed ${nextCount} times`);
					const side = rng();
					if (side < 0.25) {
						srcMain.open.delete(question.q);
						srcMain.done.set(question.q, { kind: "answered", by: "", answer: words, at: clock.now() });
						recordReceipt(question.q, words, true);
						srcMain.emit();
					} else if (side < 0.45) {
						srcMain.vanish(question.q);
					}
					if (r < 0.27) return { kind: "unknown" };
					if (r < 0.31) throw new Error("model send throw");
					await new Promise<void>((resolve) =>
						ctx.abortSignal?.addEventListener("abort", () => resolve(), { once: true }),
					);
					throw new Error("model send timeout");
				}
			}

			const nextCount = (typedForQ.get(question.q) ?? 0) + 1;
			typedForQ.set(question.q, nextCount);
			if (nextCount > 1) violate(`question ${question.q} typed ${nextCount} times`);
			srcMain.open.delete(question.q);
			srcMain.done.set(question.q, { kind: "answered", by: "phone", answer: words, at: clock.now() });
			recordReceipt(question.q, words, true);
			srcMain.emit();
			settledTaken = true;
			return { kind: "taken", answer: words, by: "phone" };
		} finally {
			if (!unlockedNotNow && !settledTaken && pressId !== undefined && deskRunning) {
				sentLookTrack.set(pressId, {
					liveSince: srcMain.ready && !srcMain.noHc ? clock.now() : undefined,
					lookStarts: [],
				});
			}
		}
	};

	srcMain.onLook = async (target, ctx): Promise<Looked | undefined> => {
		checkGuard(target.q, "look");
		const startedAt = clock.now();
		const sentPress = activeSentPressByQ.get(target.q);
		const track = sentPress === undefined ? undefined : sentLookTrack.get(sentPress);
		if (track !== undefined) track.lookStarts.push(startedAt);

		if (faultEnabled) {
			const r = rng();
			if (r < 0.12) throw new Error("model look throw");
			if (r < 0.16 && knownQs.length > 0) {
				const other = knownQs.find((x) => x.q !== target.q);
				if (other !== undefined) return { kind: "open", q: other.q };
			}
			// Let a first sent look start before 3 s and complete after 3 s (3.5 s < 4 s lookMs deadline).
			if (
				track !== undefined &&
				track.liveSince !== undefined &&
				startedAt < track.liveSince + 3_000 &&
				rng() < 0.5
			) {
				await new Promise<void>((resolve) => {
					const finish = (): void => {
						clock.clearTimeout(timer);
						ctx.abortSignal?.removeEventListener("abort", finish);
						resolve();
					};
					const timer = clock.setTimeout(finish, 3_500);
					ctx.abortSignal?.addEventListener("abort", finish, { once: true });
				});
				if (ctx.abortSignal?.aborted) throw new Error("model slow look aborted");
			}
		}
		const done = srcMain.done.get(target.q);
		if (done?.kind === "answered") recordReceipt(target.q, done.answer, true);
		return undefined;
	};

	srcOther.onSend = async (question) => {
		violate(`wrong source received send for ${question.q}`);
		return { kind: "not_now", why: "not_live" };
	};
	srcOther.onLook = async (target) => {
		violate(`wrong source received look for ${target.q}`);
		return { kind: "unknown" };
	};

	let pi = "";
	const wrapStore = (real: DeskStore): DeskStore => ({
		...real,
		async step(args, ctx) {
			const q = pressToQ.get(args.press);
			const notifiedBefore = q !== undefined && deskNotifiedReceipt.has(q);
			const isFinal = args.op.kind === "final";
			if (isFinal && q !== undefined) inFlightFinalQ.add(q);
			try {
				if (
					faultEnabled &&
					q !== undefined &&
					args.op.kind === "final" &&
					(args.op.state === "unsure" || (args.op.state === "refused" && args.op.why !== "other_pi")) &&
					rng() < 0.25
				) {
					const live = srcMain.open.get(q);
					if (live !== undefined) await commitDeskAnswerAndDrop(live);
				}

				const committedBefore = q !== undefined && committedReceiptWords.has(q);
				const injectFail = faultEnabled && writeFailBudget > 0 && rng() < 0.14;
				if (injectFail) {
					writeFailBudget--;
					if (rng() < 0.5) throw new Error("model pre-commit step error");
				}

				const res = await real.step(args, ctx);
				if (res.kind === "ok") {
					if (args.op.kind === "sent") {
						if (committedBefore)
							violate(`sent committed for ${res.row.press} over SQLite receipt on ${res.row.q}`);
						activeSentPressByQ.set(res.row.q, res.row.press);
						// Mutate the source right after `sent` commits so the post-write same-turn check must catch it.
						if (!injectFail && faultEnabled && rng() < 0.4) {
							const live = srcMain.open.get(res.row.q);
							if (live !== undefined) {
								const m = rng();
								if (m < 0.4 && live.parts.length > 0 && !receiptWords.has(live.q)) {
									const words = srcMain.answerAtDesk(live.q, pickValidAnswer(live), true);
									if (words !== undefined) recordReceipt(live.q, words, true);
								} else if (m < 0.7) {
									srcMain.ask({ ...live, version: undefined });
								} else if (m < 0.85) {
									srcMain.ask({ ...live, kind: "terminal", parts: [], version: undefined });
								} else {
									srcMain.vanish(live.q);
								}
							}
						}
					} else if (args.op.kind === "written_wait") {
						if (activeSentPressByQ.get(res.row.q) === res.row.press) activeSentPressByQ.delete(res.row.q);
						sentLookTrack.delete(res.row.press);
					} else if (args.op.kind === "final") {
						if (
							committedBefore &&
							(args.op.state === "unsure" || (args.op.state === "refused" && args.op.why !== "other_pi"))
						) {
							violate(
								`final ${args.op.state}/${args.op.why} committed for ${res.row.press} over SQLite receipt`,
							);
						}
						if (
							notifiedBefore &&
							res.row.pi === pi &&
							(args.op.state === "unsure" || (args.op.state === "refused" && args.op.why !== "other_pi"))
						) {
							violate(`final ${args.op.state}/${args.op.why} ignored retained receipt for ${res.row.q}`);
						}
						const track = sentLookTrack.get(res.row.press);
						if (args.op.state === "unsure" || (args.op.state === "refused" && track !== undefined)) {
							if (track === undefined || track.liveSince === undefined) {
								violate(`sent press ${res.row.press} ended ${args.op.state} without live inspection tracking`);
							} else if (clock.now() < track.liveSince + 60_000) {
								const hasPost3sLook = track.lookStarts.some((t) => t >= track.liveSince! + 3_000);
								if (!hasPost3sLook) {
									violate(
										`sent press ${res.row.press} ended ${args.op.state} at +${clock.now() - track.liveSince}ms with no look started >=3000ms (starts=${track.lookStarts.map((t) => t - track.liveSince!).join(",")})`,
									);
								}
							}
						}
						if (res.row.state === "unsure") unsureQuestions.add(res.row.q);
						if (res.row.state === "arrived" || res.row.state === "already") {
							if (!committedReceiptWords.has(res.row.q)) committedReceiptWords.set(res.row.q, res.row.answer);
							unsureQuestions.delete(res.row.q);
						}
						if (activeSentPressByQ.get(res.row.q) === res.row.press) activeSentPressByQ.delete(res.row.q);
						sentLookTrack.delete(res.row.press);
					}
				}
				if (injectFail) throw new Error("model post-commit step error");
				return res;
			} finally {
				if (isFinal && q !== undefined) inFlightFinalQ.delete(q);
			}
		},
		async take(args, ctx) {
			const res = await real.take(args, ctx);
			if (res.kind === "created" || res.kind === "existing") {
				committedPresses.add(res.row.press);
				pressToQ.set(res.row.press, res.row.q);
			}
			if (faultEnabled && writeFailBudget > 0 && rng() < 0.1) {
				writeFailBudget--;
				throw new Error("model lost take return");
			}
			return res;
		},
		async syncDesk(args, ctx) {
			if (!suppressSyncFault && forceFailNextSync) {
				forceFailNextSync = false;
				throw new Error("model forced syncDesk error");
			}
			const injectFail = !suppressSyncFault && faultEnabled && writeFailBudget > 0 && rng() < 0.1;
			if (injectFail) {
				writeFailBudget--;
				if (rng() < 0.5) throw new Error("model pre-commit syncDesk error");
			}
			const res = await real.syncDesk(args, ctx);
			for (const v of res.visible) if (unsureQuestions.has(v.q) && !v.unsure) violate(`mark unsure lost on ${v.q}`);
			for (const e of args.ended) {
				if (e.how === "answered" && !committedReceiptWords.has(e.q)) {
					committedReceiptWords.set(e.q, e.answer);
					unsureQuestions.delete(e.q);
				}
			}
			if (injectFail) throw new Error("model post-commit syncDesk error");
			return res;
		},
	});

	const startDesk = async (): Promise<void> => {
		abort = new AbortController();
		liveCtx = withAbortSignal(abort.signal, context);
		rawStore = server.host.hold(Store, {}, liveCtx);
		const openRows = await rawStore.open(liveCtx);
		activeSentPressByQ.clear();
		sentLookTrack.clear();
		for (const row of openRows) {
			pressToQ.set(row.press, row.q);
			if (row.step === "sent") {
				activeSentPressByQ.set(row.q, row.press);
				sentLookTrack.set(row.press, {
					liveSince: srcMain.ready && !srcMain.noHc ? clock.now() : undefined,
					lookStarts: [],
				});
			}
		}
		deskRunning = true;
		desk = new PhoneDesk({
			store: wrapStore(rawStore),
			sources: [srcMain, srcOther],
			clock,
			followAgents: async (cb, ctx) => {
				cb({ kind: "live", agents: [], total: 0 });
				await new Promise<void>((r) => ctx.abortSignal?.addEventListener("abort", () => r(), { once: true }));
			},
			runScoped: (signal, fn) => server.host.root(fn, withAbortSignal(signal, liveCtx)),
		});
		deskDone = desk.start(liveCtx);
		await desk.ready(liveCtx);
		syncLiveSince();
	};

	const stopDesk = async (): Promise<void> => {
		deskRunning = false;
		abort.abort();
		await deskDone.catch(() => {});
		rawStore.release();
		lastCallByQ.clear();
		// A process restart loses volatile RAM; only SQLite-committed or still-present source receipts survive.
		for (const q of [...deskNotifiedReceipt.keys()]) {
			if (!committedReceiptWords.has(q) && srcMain.done.get(q)?.kind !== "answered") deskNotifiedReceipt.delete(q);
		}
	};

	const checkLiveSnapshot = (): void => {
		const snapA = desk.snapshotSync("phoneA");
		const snapB = desk.snapshotSync("phoneB");
		if (snapA.state !== "live" || snapB.state !== "live") return;
		const openQs = new Set(snapA.questions.map((q) => q.q));
		for (const e of snapA.ended) {
			if (openQs.has(e.q)) violate(`${e.q} both open and ended`);
		}
		const allSnapPresses = [...snapA.presses, ...snapB.presses];
		const busyQs = new Set(allSnapPresses.filter((p) => !isFinalState(p.state)).map((p) => p.q));
		for (const q of snapA.questions) {
			if (q.open !== !busyQs.has(q.q)) violate(`live snapshot open mismatch for ${q.q}: open=${q.open}`);
		}
		for (const p of allSnapPresses) {
			if ((p.state === "arrived" || p.state === "already") && openQs.has(p.q)) {
				violate(`live snapshot shows ${p.state} press ${p.press} beside open question ${p.q}`);
			}
		}
	};

	const checkMonotonicRev = async (): Promise<void> => {
		for (const pressId of committedPresses) {
			const row = await rawStore.getPress({ press: pressId }, liveCtx);
			if (row === null) {
				violate(`committed press ${pressId} disappeared from SQLite`);
				continue;
			}
			const prev = maxRevSeen.get(pressId) ?? 0;
			if (row.rev < prev) violate(`rev regressed for ${pressId}: ${row.rev} < ${prev}`);
			maxRevSeen.set(pressId, row.rev);
		}
	};

	try {
		await startDesk();
		pi = await rawStore.pi(liveCtx);
		for (let i = 0; i < 3; i++) {
			knownQs.push(
				srcMain.ask({
					q: nextQId(),
					...(i === 0 ? { parts: RECOMMENDED_PARTS } : i === 1 ? { parts: TWO_PARTS } : {}),
				}),
			);
		}
		await desk.snapshot("phoneA", liveCtx);
		faultEnabled = true;

		for (let step = 0; step < STEPS_PER_SEED; step++) {
			const roll = rng();
			if (roll < 0.14 && knownQs.length < 14) {
				const mode = pickInt(rng, 4);
				knownQs.push(
					srcMain.ask({
						q: nextQId(),
						...(mode === 0
							? { parts: RECOMMENDED_PARTS }
							: mode === 1
								? { parts: TWO_PARTS }
								: mode === 2
									? { kind: "terminal", parts: [], note: "Terminal only" }
									: {}),
					}),
				);
			} else if (roll < 0.46 && knownQs.length > 0) {
				const shown = desk.snapshotSync("phoneA").questions;
				const pickedShown = shown.length > 0 && rng() < 0.75 ? pickOne(rng, shown) : undefined;
				const target =
					pickedShown !== undefined ? knownQs.find((x) => x.q === pickedShown.q)! : pickOne(rng, knownQs);
				const signIn = rng() < 0.5 ? "phoneA" : "phoneB";
				const bad = rng() < 0.12;
				const otherPi = rng() < 0.08;
				const answers: Answer[] =
					bad || target.parts.length === 0
						? [{ part: "0", choices: ["99"], own: null }]
						: target.parts.map((p) => ({
								part: p.part,
								choices: [p.choices[pickInt(rng, Math.min(2, p.choices.length))]!.id],
								own: null,
							}));
				const pid = nextPressId();
				const body = {
					v: 1 as const,
					pi: otherPi ? "pi_000000000000" : pi,
					press: pid,
					q: target.q,
					at: clock.now(),
					answers,
				};
				allPresses.push({ press: pid, q: target.q, signIn, expectOtherPi: otherPi });
				pressToQ.set(pid, target.q);
				try {
					const word = await desk.press(body, signIn, liveCtx);
					if (word.why !== "name_used") committedPresses.add(pid);
				} catch {
					// Lost take return; committedPresses was already recorded in wrapStore.take.
				}
				if (rng() < 0.2) await desk.press(body, signIn, liveCtx).catch(() => {});
			} else if (roll < 0.58 && srcMain.open.size > 0) {
				const q = pickOne(rng, [...srcMain.open.values()]);
				const act = rng();
				if (act < 0.45 && q.parts.length > 0) {
					const dropAfterFail = rng() < 0.5 && !inFlightFinalQ.has(q.q);
					if (dropAfterFail && srcMain.ready && !srcMain.noHc) forceFailNextSync = true;
					const emitNow = dropAfterFail || rng() < 0.7;
					const words = srcMain.answerAtDesk(q.q, pickValidAnswer(q), emitNow);
					if (words !== undefined) recordReceipt(q.q, words, emitNow);
					if (dropAfterFail && words !== undefined) {
						srcMain.done.delete(q.q);
						srcMain.emit();
					}
				} else if (act < 0.72) srcMain.vanish(q.q);
				else srcMain.end(q.q);
			} else if (roll < 0.66 && knownQs.length > 0) {
				const q = pickOne(rng, knownQs);
				if (!srcMain.open.has(q.q) && !receiptWords.has(q.q)) srcMain.ask({ ...q, version: undefined });
				else if (srcMain.open.has(q.q) && q.parts.length > 0) {
					if (rng() < 0.35) srcMain.ask({ ...q, kind: "terminal", parts: [], version: undefined });
					else srcMain.ask({ ...q, version: undefined, parts: q.parts.map((p) => ({ ...p, own: false })) });
				}
			} else if (roll < 0.75) {
				setSourceState(rng() < 0.5 ? { noHc: !srcMain.noHc } : { ready: !srcMain.ready });
			} else if (roll < 0.86) {
				restarts++;
				await stopDesk();
				await clock.advance(pickInt(rng, 2_000));
				await startDesk();
			} else {
				await clock.advance(pickOne(rng, [300, 1_500, 3_500, 12_000]));
			}

			await clock.advance(300);
			checkLiveSnapshot();
			await checkMonotonicRev();
			assertNoViolations();
		}

		// Recovery phase: disable faults, bring desk live, advance virtual clock until everything settles.
		faultEnabled = false;
		forceFailNextSync = false;
		setSourceState({ ready: true, noHc: false });
		await clock.advance(16 * 60_000);
		await desk.flushQuestions(liveCtx);
		checkLiveSnapshot();
		await checkMonotonicRev();
		assertNoViolations();

		let arrived = 0;
		let already = 0;
		let refused = 0;
		let unsure = 0;
		for (const rec of allPresses) {
			const row = await rawStore.getPress({ press: rec.press }, liveCtx);
			assert.equal(
				row!.step,
				"final",
				`seed=${seed}: press ${rec.press} on ${rec.q} did not end (step=${row!.step}, state=${row!.state})`,
			);
			assert.equal(isFinalState(row!.state), true);
			if (row!.state === "arrived") arrived++;
			else if (row!.state === "already") already++;
			else if (row!.state === "refused") refused++;
			else if (row!.state === "unsure") unsure++;
			if (rec.expectOtherPi) {
				assert.equal(row!.state, "refused");
				assert.equal(row!.why, "other_pi");
			}
			if (row!.state === "already") {
				const known = await rawStore.question({ q: rec.q }, liveCtx);
				const fit =
					row!.originalWords.length > 0
						? row!.originalWords
						: known !== null && known.parts.length > 0
							? originalWordsOf(known.parts, row!.answers)
							: [];
				assert.ok(
					fit.length === 0 || compareWords(fit, row!.answer) === "other",
					`seed=${seed}: false already ${rec.press}`,
				);
			}
			if (row!.state === "arrived") {
				const actual = receiptWords.get(rec.q);
				assert.ok(actual !== undefined, `seed=${seed}: press ${rec.press} settled arrived without a receipt!`);
				assert.ok(row!.originalWords.length > 0 && compareWords(row!.originalWords, actual) === "same");
				assert.ok(compareWords(row!.answer, actual) === "same");
			}
			const word: PressWord | undefined = desk.snapshotSync(rec.signIn).presses.find((p) => p.press === rec.press);
			if (word !== undefined) assert.equal(word.state, row!.state);
		}

		// Clean this seed's questions & final presses from SQLite through the real Store API before the next seed.
		srcMain.open.clear();
		srcMain.done.clear();
		srcMain.emit();
		await desk.flushQuestions(liveCtx);
		await rawStore.prune({ before: (clock.now() + 1_000) as EpochMs }, liveCtx);
		return { presses: allPresses.length, restarts, sends: totalSends, arrived, already, refused, unsure };
	} finally {
		await stopDesk();
	}
}

describe("Model test: randomized source, write-fault, restart, and two-phone traces against real SQLite store", () => {
	it(`holds all 5 invariants across ${SEED_COUNT} fixed seeds (${STEPS_PER_SEED} steps each)`, async () => {
		const rootTmp = await mkdtemp(join(tmpdir(), "phone-desk-model-"));
		const pluginDir = join(rootTmp, "phone-desk");
		await cp(ROOT, pluginDir, { recursive: true, filter: (from) => !/\/(?:node_modules|test)$/.test(from) });
		for (const [name, content] of Object.entries(standInFiles())) await writeFile(join(pluginDir, name), content);

		(globalThis as Record<string, unknown>)[STAND_IN_KEY] = new TestAgentSource();
		const server = await testServer({ plugins: [pluginDir], bases: "installed" }, context);

		const totals = { presses: 0, restarts: 0, sends: 0, arrived: 0, already: 0, refused: 0, unsure: 0 };
		try {
			for (let i = 0; i < SEED_COUNT; i++) {
				const stats = await runSeed(BASE_SEED + i, server);
				for (const k of Object.keys(totals) as (keyof typeof totals)[]) totals[k] += stats[k];
			}
			assert.ok(totals.presses > 0 && totals.restarts > 0 && totals.unsure > 0 && totals.arrived > 0);
			console.log(
				`MODEL_OK seeds=${SEED_COUNT} steps=${SEED_COUNT * STEPS_PER_SEED} presses=${totals.presses} restarts=${totals.restarts} sends=${totals.sends} arrived=${totals.arrived} already=${totals.already} refused=${totals.refused} unsure=${totals.unsure}`,
			);
		} finally {
			await server.close(context);
			await rm(rootTmp, { recursive: true, force: true });
		}
	});
});
