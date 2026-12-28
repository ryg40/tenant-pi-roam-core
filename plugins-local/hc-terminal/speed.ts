// The measuring on the page. It is off, and then each call here reads one variable. While it is on, it follows the way
// from a key or a press to the terminal that shows then, and hands one record to the server when that is over
// (`speed-record.ts` says what is in it). A key or a press can open several terminals: the record is of the one that takes
// the keys, or of the slowest one when none does. It works only when the person does something, and what waits (a frame,
// a focus) ends with the switch to another terminal and with the measuring. The steps are also marks of the browser
// (`performance.mark`, "hc-speed …"), so a trace of Chrome shows them beside its own work.

import { type ServerSteps, type SpeedRecord, STEPS, type Step } from "./speed-record.ts";

/** How long after a key or a press a terminal that comes still counts as its effect. */
const CAUSE_MS = 1_000;

/** A step that comes later is none of the switch: the link was lost, or the tab was hidden. */
const STEP_MS = 60_000;

/** How long after its picture a terminal can become ready: later the person did something else in between. */
const READY_MS = 2_000;

/** How long after a key a picture still counts as its echo. */
const ECHO_MS = 10_000;

/** What is typed later than this after a key is not of the key: the text of an upload, or text that waited. */
const KEY_MS = 100;

/** A key without a picture for this long showed nothing: the time starts again at the next key. */
const SILENT_MS = 1_000;

/** The most times of keys that are kept for the next record. */
const KEYS_MAX = 500;

type Cause = { readonly at: number; readonly by: "key" | "press" };

/** The way to one terminal. */
type Way = {
	readonly address: string;
	readonly from: number;
	readonly known: SpeedRecord["known"];
	readonly steps: (number | null)[];
	server: ServerSteps | null;
	bytes: number;
	cells: { readonly cols: number; readonly rows: number };
};

/** What one key or press opened: one record, of one of its ways. */
type Switch = {
	readonly action: number;
	readonly from: number;
	readonly by: SpeedRecord["by"];
	readonly cause: Cause | undefined;
	/** By address; none any more when `over` aborts. */
	readonly ways: Map<string, Way>;
	/** Aborts when the record is out, or the measuring ends. */
	readonly over: AbortController;
};

type Recorder = {
	readonly send: (record: SpeedRecord) => void;
	readonly seen: Set<string>;
	readonly frames: PerformanceEntry[];
	cause: Cause | undefined;
	current: Switch | undefined;
	/** A key that was not typed into a terminal yet. A busy page hears of it later than it came. */
	pressed: { readonly at: number; readonly heardAt: number } | undefined;
	/** The oldest key that was typed and has no picture yet. */
	typed: { readonly id: number; readonly address: string; readonly at: number } | undefined;
	/** The keys that were typed since the last record, and the times of those that have one. */
	keys: number;
	echoes: number[];
};

let recorder: Recorder | undefined;
let nextKeyId = 0;

/** Starts the measuring; answers what ends it. `send` gets each record. */
export function measure(send: (record: SpeedRecord) => void): () => void {
	const now: Recorder = {
		send,
		seen: new Set(),
		frames: [],
		cause: undefined,
		current: undefined,
		pressed: undefined,
		typed: undefined,
		keys: 0,
		echoes: [],
	};
	recorder = now;
	// Only when, and whether it was a key or a press: never which one.
	const key = (event: Event) => {
		now.cause = { at: event.timeStamp, by: "key" };
		now.pressed = { at: event.timeStamp, heardAt: performance.now() };
	};
	const press = (event: Event) => {
		now.cause = { at: event.timeStamp, by: "press" };
		// What a press types, such as a paste from a menu, is no key.
		now.pressed = undefined;
	};
	// A click acts when the person lets go: how long they held is no time of the page.
	const release = (event: Event) => {
		if (now.cause?.by === "press" && now.cause !== now.current?.cause)
			now.cause = { at: event.timeStamp, by: "press" };
	};
	// A hidden page draws nothing until the person comes back, and that time is theirs.
	const hideOrShow = () => {
		if (now.current !== undefined) finish(now, now.current);
		now.typed = undefined;
	};
	addEventListener("keydown", key, true);
	addEventListener("pointerdown", press, true);
	addEventListener("pointerup", release, true);
	addEventListener("visibilitychange", hideOrShow, true);
	const observer = new PerformanceObserver((list) => {
		now.frames.push(...list.getEntries());
		now.frames.splice(0, now.frames.length - 50);
	});
	if (PerformanceObserver.supportedEntryTypes.includes("long-animation-frame"))
		observer.observe({ type: "long-animation-frame" });
	return () => {
		removeEventListener("keydown", key, true);
		removeEventListener("pointerdown", press, true);
		removeEventListener("pointerup", release, true);
		removeEventListener("visibilitychange", hideOrShow, true);
		observer.disconnect();
		if (now.current !== undefined) end(now.current);
		if (recorder === now) recorder = undefined;
	};
}

/** A terminal begins to show: the way to it starts at the last key or press. `known`: kept from an earlier visit. */
export function wayTo(address: string, known?: "known", at = performance.now()): void {
	const now = recorder;
	if (now === undefined) return;
	let { current } = now;
	if (current === undefined || current.cause !== now.cause || at - current.from >= CAUSE_MS) {
		if (current !== undefined) finish(now, current);
		current = switchAt(at, now.cause, (current?.action ?? 0) + 1);
		now.current = current;
		// A key before it gets no echo any more.
		now.pressed = undefined;
		now.typed = undefined;
	}
	// The record of this key or press is out: another terminal was ready before this one came.
	if (current.over.signal.aborted) return;
	current.ways.set(address, {
		address,
		from: current.from,
		known: known === "known" || now.seen.has(address) ? "known" : "new",
		steps: STEPS.map(() => null),
		server: null,
		bytes: 0,
		cells: { cols: 0, rows: 0 },
	});
	now.seen.add(address);
	reached("mounted", address, at);
}

function switchAt(at: number, cause: Cause | undefined, action: number): Switch {
	const isCaused = cause !== undefined && at - cause.at < CAUSE_MS;
	return {
		action,
		from: isCaused ? cause.at : at,
		by: isCaused ? cause.by : "page",
		cause,
		ways: new Map(),
		over: new AbortController(),
	};
}

/** The number under which the server is asked for its times; none when no way to `address` is open. */
export function actionOf(address: string): number | undefined {
	return wayOf(address) === undefined ? undefined : recorder?.current?.action;
}

/** The open way to `address`. */
function wayOf(address: string): Way | undefined {
	return recorder?.current?.ways.get(address);
}

/** The terminal at `address` came to `step`. Only the first time counts. */
export function reached(step: Step, address: string, when = performance.now()): void {
	const way = wayOf(address);
	if (way === undefined) return;
	const at = STEPS.indexOf(step);
	if (way.steps[at] !== null || when - way.from > STEP_MS) return;
	way.steps[at] = Math.max(0, when - way.from);
	performance.mark(`hc-speed ${step}`);
}

/** Output came for the terminal at `address`. */
export function gotOutput(address: string, bytes: number): void {
	const way = wayOf(address);
	if (way === undefined || way.steps[STEPS.indexOf("drawn")] !== null) return;
	way.bytes += bytes;
	reached("output", address);
}

/** The terminal has this size. */
export function gotSize(address: string, cells: { readonly cols: number; readonly rows: number }): void {
	const way = wayOf(address);
	if (way !== undefined) way.cells = { cols: cells.cols, rows: cells.rows };
}

/** What the server did for the terminal at `address` in the switch with the number `action`. Only the first time counts. */
export function gotServer(address: string, action: number, server: ServerSteps): void {
	const way = wayOf(address);
	if (way !== undefined && recorder?.current?.action === action) way.server ??= server;
}

/**
 * The live terminal at `address` was drawn: the switch is over after its picture, once `field`, which takes the keys,
 * has the focus. `from`: `"frame"` when drawn inside an animation frame, `"layout"` when shown before the next frame.
 */
export function drawnLive(address: string, field: HTMLElement, from: "frame" | "layout" = "frame"): void {
	const now = recorder;
	const current = now?.current;
	const way = wayOf(address);
	if (now === undefined || current === undefined || way === undefined) return;
	if (way.steps[STEPS.indexOf("drawn")] !== null) return;
	reached("drawn", address);
	// Too late to count: the way stays open without it.
	if (way.steps[STEPS.indexOf("drawn")] === null) return;
	const isOpen = () => current.ways.get(address) === way;
	let paintedAt = 0;
	const ready = (at: number) => {
		if (!isOpen() || at - paintedAt > READY_MS) return;
		reached("ready", address, at);
		// The record goes out behind the work of the switch.
		const send = () => finish(now, current);
		if ("requestIdleCallback" in window) requestIdleCallback(send, { timeout: 2_000 });
		// Safari has none.
		else setTimeout(send);
	};
	// The view shows a terminal dimmed until React has drawn that it is live: that can take one frame more.
	const isClear = () => field.closest('[data-hc-terminal-state="live"]') !== null;
	const look = (at: number) => {
		// The person can leave before it is clear, and its program or link can end: then it never is.
		if (!isOpen() || !field.isConnected || at - paintedAt > READY_MS) return;
		if (!isClear()) afterPaint(look);
		else if (document.activeElement === field) ready(at);
		else
			field.addEventListener(
				"focus",
				({ timeStamp }) => {
					// After a new key or press the person gave the focus, and the wait for that is theirs.
					if (now.cause === current.cause) ready(Math.max(timeStamp, paintedAt));
				},
				{ once: true, signal: current.over.signal },
			);
	};
	const waitPaint = () => {
		const wasClear = isClear();
		afterPaint((at) => {
			if (!isOpen() || !field.isConnected) return;
			paintedAt = at;
			reached("painted", address, at);
			if (wasClear) look(at);
			// What is clear since this picture is on the screen with the next one.
			else afterPaint(look);
		});
	};
	if (from === "frame") waitPaint();
	// Drawn outside an animation frame (e.g. a kept terminal shown in layout): enter the frame that paints it first.
	else
		requestAnimationFrame(() => {
			if (isOpen() && field.isConnected) waitPaint();
		});
}

/** Something was typed into the terminal at `address`. */
export function typed(address: string): void {
	const now = recorder;
	if (now === undefined) return;
	now.keys += 1;
	const key = now.pressed;
	now.pressed = undefined;
	// The text of an upload or a menu has no key.
	if (key === undefined || performance.now() - key.heardAt > KEY_MS) return;
	if (now.typed === undefined || key.at - now.typed.at > SILENT_MS)
		now.typed = { id: ++nextKeyId, address, at: key.at };
}

/** The pending typed key for `address` that output arriving now may echo, or `undefined` if none. */
export function pendingKeyOf(address: string): number | undefined {
	const typedKey = recorder?.typed;
	return typedKey !== undefined && typedKey.address === address ? typedKey.id : undefined;
}

/**
 * Output of the terminal at `address` was drawn: counts as the echo of `keyId` only when that key is still the pending
 * one (so output that arrived before a key never counts for that key).
 * `from`: `"frame"` when drawn inside an animation frame, `"layout"` when drawn outside one (microtask or timer).
 */
export function drew(address: string, keyId: number, from: "frame" | "layout" = "frame"): void {
	const now = recorder;
	const typedKey = now?.typed;
	if (now === undefined || typedKey === undefined || typedKey.address !== address || typedKey.id !== keyId) return;
	now.typed = undefined;
	const waitPaint = () =>
		afterPaint((at) => {
			if (at - typedKey.at <= ECHO_MS && now.echoes.length < KEYS_MAX)
				now.echoes.push(Math.max(0, at - typedKey.at));
		});
	if (from === "frame") waitPaint();
	else requestAnimationFrame(waitPaint);
}

/**
 * Calls `then` at the refresh of the screen behind the animation frame that runs now: the first moment at which its
 * picture can be there. A task after the paint would tell it too late, because Chrome holds tasks back after a key.
 */
function afterPaint(then: (at: number) => void): void {
	// A frame that overran its vsync gets the missed vsync timestamp in `at`, which can be earlier than `drawn`.
	requestAnimationFrame((at) => then(Math.max(at, performance.now())));
}

/**
 * Hands over the record of the way that is `ready`: only the terminal that takes the keys comes there. When none is, it is
 * of the slowest one, so that a fast terminal beside it does not hide it.
 */
function finish(now: Recorder, current: Switch): void {
	if (current.over.signal.aborted) return;
	const slowest = [...current.ways.values()].sort((a, b) => lastStep(a) - lastStep(b) || lastTime(b) - lastTime(a));
	const way = slowest.find((one) => one.steps[STEPS.indexOf("ready")] !== null) ?? slowest[0];
	end(current);
	if (way === undefined) return;
	const until = way.from + lastTime(way);
	const long = now.frames.filter(({ startTime, duration }) => startTime < until && startTime + duration > way.from);
	const { keys } = now;
	const echoes = now.echoes.sort((a, b) => a - b);
	now.keys = 0;
	now.echoes = [];
	now.send({
		action: current.action,
		by: current.by,
		known: way.known,
		where: way.address.includes("/") ? "machine" : "here",
		end: STEPS[lastStep(way)] ?? "none",
		steps: way.steps.map((step) => (step === null ? null : tenth(step))),
		server: way.server,
		bytes: way.bytes,
		...way.cells,
		width: innerWidth,
		height: innerHeight,
		scale: devicePixelRatio,
		drawn: document.querySelectorAll("[data-hc-terminal]").length,
		longFrames: long.length,
		longMs: tenth(long.reduce((sum, { duration }) => sum + duration, 0)),
		keys,
		keyMedian: echoes.length === 0 ? null : tenth(echoes[Math.floor(echoes.length / 2)]!),
		keyP95: echoes.length === 0 ? null : tenth(echoes[Math.ceil(echoes.length * 0.95) - 1]!),
	});
}

/** The place of the last step that `way` came to; -1: none. */
function lastStep(way: Way): number {
	return way.steps.findLastIndex((step) => step !== null);
}

/** The time of the latest step of `way`. */
function lastTime(way: Way): number {
	return Math.max(0, ...way.steps.map((step) => step ?? 0));
}

/** Ends what waits for `current`, and lets go of its ways. */
function end(current: Switch): void {
	current.ways.clear();
	current.over.abort();
	for (const step of STEPS) performance.clearMarks(`hc-speed ${step}`);
}

function tenth(ms: number): number {
	return Math.round(ms * 10) / 10;
}
