// Per-project editor state (one tagged union) and save loop outside React. Keeps `ProjectNote` held across chained
// saves inside one `action.overlap` call, tracks waiting projects in `PendingProjects` so `NotesLink` saves and guards
// them across page switches and plugin reloads, reconciles lost RPC answers without false conflicts, debounces saves
// 1 second after the last keystroke, and backs off persistent refusals up to 60 seconds.

import { type Action, slotOf, type useHost } from "@earendil-works/pi-roam/v1/web";
import { DraftSlot, type HeldProjectNote, type OpenSave, PendingProjects, type SavedDraft } from "./hold.ts";
import { type DiskNote, type NoteSnapshot, overLimitBytes, type RefusalReason, type SaveResult } from "./own.ts";

const AUTOSAVE_MS = 1_000;
const RETRY_MIN_MS = 2_000;
const RETRY_MAX_MS = 60_000;

type PageHost = ReturnType<typeof useHost>;

/** Why the editor cannot autosave right now (other than being offline or over the byte limit). */
export type NoteIssue =
	| { readonly kind: "none" }
	| {
			readonly kind: "conflict";
			readonly disk: DiskNote;
			readonly refused?: { readonly reason: RefusalReason; readonly detail: string };
	  }
	| { readonly kind: "refused"; readonly reason: RefusalReason; readonly detail: string }
	| { readonly kind: "failed"; readonly text: string };

/** Complete editor state for one project: one tagged union with no overlapping flags. */
export type EditorState =
	| { readonly kind: "loading" }
	| { readonly kind: "unreadable"; readonly reason: RefusalReason; readonly detail: string }
	| {
			readonly kind: "ready";
			readonly draft: string;
			readonly base: DiskNote;
			readonly saving: boolean;
			readonly issue: NoteIssue;
			/** The saves that can have changed the disk, or still can, without the page knowing: oldest first. */
			readonly unconfirmed: readonly OpenSave[];
	  };

const NONE: NoteIssue = { kind: "none" };

type ReadyState = Extract<EditorState, { kind: "ready" }>;

/**
 * Whether the disk can hold another text than the draft. A draft equal to `base` is not enough: after a lost answer our
 * own older text can be there, and an undo back to `base` must still be saved over it.
 */
function mustSave(state: ReadyState): boolean {
	return state.draft !== state.base.text || state.unconfirmed.length > 0;
}

/** Whether `state` holds text not confirmed on disk yet. */
export function hasUnsaved(state: EditorState): boolean {
	return state.kind === "ready" && (state.saving || mustSave(state) || state.issue.kind === "conflict");
}

function initialEditorState(saved: SavedDraft | null): EditorState {
	if (saved === null) return { kind: "loading" };
	const issue: NoteIssue = saved.conflict !== null ? { kind: "conflict", disk: saved.conflict } : NONE;
	return { kind: "ready", draft: saved.draft, base: saved.base, saving: false, issue, unconfirmed: saved.unconfirmed };
}

function sameSnapshot(a: NoteSnapshot, b: NoteSnapshot): boolean {
	if (a.kind !== b.kind) return false;
	if (a.kind === "loading") return true;
	if (a.kind === "ok") return b.kind === "ok" && a.exists === b.exists && a.stamp === b.stamp && a.text === b.text;
	return b.kind === "refused" && a.reason === b.reason && a.detail === b.detail;
}

function isRetryable(issue: NoteIssue): boolean {
	return (
		issue.kind === "refused" || issue.kind === "failed" || (issue.kind === "conflict" && issue.refused !== undefined)
	);
}

/** Whether `sent` wrote what is on disk, as far as the page can know. */
function wroteIt(sent: OpenSave, disk: DiskNote): boolean {
	return disk.exists && !sent.overtaken && sent.text === disk.text && sent.expected !== disk.stamp;
}

const sameSave = (a: OpenSave, b: OpenSave) => a.text === b.text && a.expected === b.expected;

/**
 * What an answer with the disk text `disk` leaves open. When `seen`, the last snapshot before it, has another text, that
 * one is older or newer: the draft then counts as unsaved until one more save tells which.
 */
function openAfter(disk: DiskNote, seen: NoteSnapshot | undefined): readonly OpenSave[] {
	if (seen === undefined || (seen.kind === "ok" && seen.stamp === disk.stamp)) return [];
	return [{ text: disk.text, expected: disk.stamp, overtaken: true }];
}

/**
 * `saves` after the page saw `disk`, which none of them wrote. A save writes only over the text that it expects, so with
 * another one on disk it is over, or it waits for that text to come back. It stays open, but no longer proves whose text
 * is on disk. The same holds for one whose text the page saw (`before`) and that is gone again.
 */
function overtake(saves: readonly OpenSave[], disk: DiskNote, before: NoteSnapshot | undefined): readonly OpenSave[] {
	const passed = (sent: OpenSave) =>
		!sent.overtaken &&
		sent.text !== disk.text &&
		(sent.expected !== disk.stamp || (before?.kind === "ok" && before.text === sent.text));
	return saves.some(passed) ? saves.map((sent) => (passed(sent) ? { ...sent, overtaken: true } : sent)) : saves;
}

/** The save that waits for its answer. */
type InFlight = {
	readonly sent: OpenSave;
	/** An equal save before it, with a lost answer. */
	readonly earlier: OpenSave | undefined;
	/** Whether the person chose "Keep mine" for it. */
	readonly chosen: boolean;
};

/** `state` after `snapshot`, which came after the snapshot `before` and maybe while a save was under way. */
function applySnapshot(
	state: EditorState,
	snapshot: NoteSnapshot,
	before: NoteSnapshot | undefined,
	inFlight: InFlight | null,
): EditorState {
	if (snapshot.kind === "loading") return state;
	if (snapshot.kind === "refused") {
		if (state.kind === "ready" && hasUnsaved(state)) {
			const cur = state.issue;
			if (cur.kind === "conflict") {
				// Only update `refused` after "Keep mine" armed retries; setting it earlier would retry and overwrite disk.
				if (cur.refused === undefined) return state;
				if (cur.refused.reason === snapshot.reason && cur.refused.detail === snapshot.detail) return state;
				return {
					...state,
					issue: {
						kind: "conflict",
						disk: cur.disk,
						refused: { reason: snapshot.reason, detail: snapshot.detail },
					},
				};
			}
			if (cur.kind === "refused" && cur.reason === snapshot.reason && cur.detail === snapshot.detail) return state;
			return { ...state, issue: { kind: "refused", reason: snapshot.reason, detail: snapshot.detail } };
		}
		if (state.kind === "unreadable" && state.reason === snapshot.reason && state.detail === snapshot.detail)
			return state;
		return { kind: "unreadable", reason: snapshot.reason, detail: snapshot.detail };
	}

	const disk: DiskNote = { exists: snapshot.exists, text: snapshot.text, stamp: snapshot.stamp };
	if (state.kind !== "ready" || !hasUnsaved(state)) {
		if (
			state.kind === "ready" &&
			state.draft === disk.text &&
			state.base.stamp === disk.stamp &&
			state.base.exists === disk.exists &&
			state.issue.kind === "none"
		)
			return state;
		return { kind: "ready", draft: disk.text, base: disk, saving: false, issue: NONE, unconfirmed: [] };
	}
	const isUnderWay = (sent: OpenSave) => inFlight !== null && sameSave(sent, inFlight.sent);
	// The save that wrote it is over. The others can only wait for the text that they expect.
	const unconfirmed = overtake(
		state.unconfirmed.filter((sent) => isUnderWay(sent) || !wroteIt(sent, disk)),
		disk,
		before,
	);
	if (disk.stamp === state.base.stamp) {
		const issue = state.issue.kind === "refused" || state.issue.kind === "conflict" ? NONE : state.issue;
		return issue === state.issue && unconfirmed === state.unconfirmed ? state : { ...state, issue, unconfirmed };
	}
	const writer = state.unconfirmed.find((sent) => wroteIt(sent, disk));
	const onlyByAnswer = writer !== undefined && isUnderWay(writer) && (inFlight?.earlier?.overtaken ?? true);
	if ((disk.exists && disk.text === state.draft) || (writer !== undefined && !onlyByAnswer))
		return { ...state, base: disk, unconfirmed, issue: NONE };
	// Only the save under way can have written it: its answer will say so.
	if (onlyByAnswer) return { ...state, unconfirmed };
	if (
		state.issue.kind === "conflict" &&
		state.issue.disk.stamp === disk.stamp &&
		state.issue.disk.exists === disk.exists
	)
		return unconfirmed === state.unconfirmed ? state : { ...state, unconfirmed };
	return { ...state, saving: state.saving || inFlight !== null, unconfirmed, issue: { kind: "conflict", disk } };
}

type HostSavers = {
	readonly savers: Map<string, NoteSaver>;
	readonly listeners: Set<() => void>;
	version: number;
	generationMounts: number;
	ended: boolean;
};

const byHost = new WeakMap<object, HostSavers>();
const askBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();

function tableOf(host: PageHost): HostSavers {
	let table = byHost.get(host);
	if (table === undefined) {
		table = { savers: new Map(), listeners: new Set(), version: 0, generationMounts: 0, ended: false };
		byHost.set(host, table);
	}
	return table;
}

function notifyHost(table: HostSavers): void {
	table.version += 1;
	for (const listener of table.listeners) listener();
}

function syncBeforeUnload(host: PageHost, table: HostSavers): void {
	if (table.ended || typeof window === "undefined") return;
	if (slotOf(host, PendingProjects).read().length > 0) window.addEventListener("beforeunload", askBeforeUnload);
	else window.removeEventListener("beforeunload", askBeforeUnload);
}

/** Ties this plugin generation's `beforeunload` guard on `host` to `PendingProjects` and the plugin's page hold. */
export function keepBeforeUnload(host: PageHost): () => void {
	const table = tableOf(host);
	const win = typeof window === "undefined" ? undefined : window;
	table.generationMounts += 1;
	const stopSlot = slotOf(host, PendingProjects).subscribe(() => syncBeforeUnload(host, table));
	syncBeforeUnload(host, table);
	return () => {
		stopSlot();
		table.generationMounts -= 1;
		// StrictMode remounts synchronously in the same commit; only a real unmount ends this generation.
		queueMicrotask(() => {
			if (table.generationMounts > 0 || table.ended) return;
			table.ended = true;
			win?.removeEventListener("beforeunload", askBeforeUnload);
		});
	};
}

/** Subscribes to open-editor and background-saver state changes on `host`. */
export const subscribeHost = (host: PageHost, listener: () => void): (() => void) => {
	const listeners = tableOf(host).listeners;
	listeners.add(listener);
	return () => listeners.delete(listener);
};

/** Monotonic version counter for `subscribeHost`. */
export const hostVersion = (host: PageHost): number => tableOf(host).version;

function toneOf(state: EditorState, online: boolean): "warning" | "error" | undefined {
	if (state.kind === "unreadable") return "error";
	if (state.kind !== "ready") return online ? undefined : "warning";
	if (overLimitBytes(state.draft) !== undefined || isRetryable(state.issue)) return "error";
	return state.issue.kind === "conflict" || (!online && hasUnsaved(state)) ? "warning" : undefined;
}

/** Lists pending projects with no open editor and any blocked ones (conflict, refusal, offline, or over limit). */
export function backgroundProjectsOf(host: PageHost, pending: readonly string[], online: boolean) {
	if (pending.length === 0)
		return { background: [] as string[], blocked: [] as { project: string; tone: "warning" | "error" }[] };
	const { savers } = tableOf(host);
	const background = pending.filter((project) => !savers.get(project)?.hasEditor);
	const blocked = background.flatMap((project) => {
		const tone = toneOf(saverOf(host, project).getSnapshot(), online);
		return tone === undefined ? [] : [{ project, tone }];
	});
	return { background, blocked };
}

/** Returns the single `NoteSaver` for `(host, project)`, creating it on demand from `DraftSlot`. */
export function saverOf(host: PageHost, project: string): NoteSaver {
	const table = tableOf(host);
	let saver = table.savers.get(project);
	if (saver === undefined) {
		saver = new NoteSaver(host, table, project);
		table.savers.set(project, saver);
	}
	return saver;
}

/** Owns editor state, debounced autosave, chained in-flight saves, and refusal retry for one project. */
export class NoteSaver {
	readonly #host: PageHost;
	readonly #table: HostSavers;
	readonly #project: string;
	readonly #listeners = new Set<() => void>();

	#state: EditorState;
	#editors = 0;
	#backgrounds = 0;
	#live: { readonly held: HeldProjectNote; readonly overlap: Action["overlap"] } | null = null;
	#online = false;
	#running = false;
	#flush = false;
	#lastEditAt = 0;
	#retryDelayMs = RETRY_MIN_MS;
	#inFlight: InFlight | null = null;
	#overrideExpected: string | null | undefined = undefined;
	#lastSnapshot: NoteSnapshot | undefined;
	#timer: ReturnType<typeof setTimeout> | undefined;

	constructor(host: PageHost, table: HostSavers, project: string) {
		this.#host = host;
		this.#table = table;
		this.#project = project;
		this.#state = initialEditorState(slotOf(host, DraftSlot, project).read());
	}

	get hasEditor(): boolean {
		return this.#editors > 0;
	}

	get #attached(): boolean {
		return this.#editors > 0 || this.#backgrounds > 0;
	}

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => this.#listeners.delete(listener);
	};

	readonly getSnapshot = (): EditorState => this.#state;

	sync(held: HeldProjectNote, overlap: Action["overlap"], online: boolean, snapshot?: NoteSnapshot): void {
		const wasOnline = this.#online;
		this.#live = { held, overlap };
		this.#online = online;
		if (snapshot !== undefined) this.onSnapshot(snapshot);
		if (this.#attached && !wasOnline && online && this.#state.kind === "ready" && hasUnsaved(this.#state)) {
			if (this.#state.issue.kind === "conflict") {
				if (this.#state.issue.refused !== undefined) this.retryIfRefused();
			} else {
				if (this.#state.issue.kind === "failed" || this.#state.issue.kind === "refused")
					this.#setState({ ...this.#state, issue: NONE });
				this.#resume(this.#editors === 0);
			}
		}
	}

	attach(role: "editor" | "background" = "editor"): void {
		if (role === "editor") {
			this.#editors += 1;
			notifyHost(this.#table);
		} else this.#backgrounds += 1;
		// Re-register in case React StrictMode's simulated unmount removed this instance before remounting.
		this.#table.savers.set(this.#project, this);
		const s = this.#state;
		const dirty = hasUnsaved(s);
		this.#markPending(dirty);
		if (!dirty) {
			slotOf(this.#host, DraftSlot, this.#project).remove();
			return;
		}
		if (s.kind !== "ready") return;
		if (s.issue.kind === "conflict") {
			if (s.issue.refused !== undefined) this.#scheduleRetry();
			return;
		}
		if (!mustSave(s)) return;
		if (s.issue.kind === "none") this.#resume(role === "background");
		else if (this.#online && s.issue.kind === "failed") {
			this.#setState({ ...s, issue: NONE });
			this.#resume(role === "background");
		} else this.#scheduleRetry();
	}

	detach(role: "editor" | "background" = "editor"): void {
		if (role === "editor") {
			this.#editors = Math.max(0, this.#editors - 1);
			notifyHost(this.#table);
		} else this.#backgrounds = Math.max(0, this.#backgrounds - 1);
		if (this.#attached) return;
		this.#clearTimer();
		if (!this.#running) this.#release();
	}

	failHold(error: string): void {
		const s = this.#state;
		if (s.kind !== "ready" || s.issue.kind === "conflict") return;
		if (s.issue.kind === "failed" && s.issue.text === error) return;
		this.#setState({ ...s, saving: false, issue: { kind: "failed", text: error } });
	}

	onSnapshot(snapshot: NoteSnapshot): void {
		if (snapshot.kind === "loading") return;
		if (this.#lastSnapshot !== undefined && sameSnapshot(this.#lastSnapshot, snapshot)) return;
		this.#take(snapshot, this.#lastSnapshot);
	}

	#take(snapshot: NoteSnapshot, last: NoteSnapshot | undefined): void {
		this.#lastSnapshot = snapshot;
		const before = this.#state;
		const next = applySnapshot(before, snapshot, last, this.#inFlight);
		if (next === before) return;
		this.#setState(next, !hasUnsaved(next) && next.kind === "ready" ? next.base.text : undefined);
		if (
			next.kind === "ready" &&
			before.kind === "ready" &&
			mustSave(next) &&
			next.issue.kind === "none" &&
			(before.issue.kind === "refused" || before.issue.kind === "conflict" || before.base.stamp !== next.base.stamp)
		)
			this.#resume(false);
	}

	edit(nextText: string): void {
		if (this.#state.kind !== "ready") return;
		this.#flush = false;
		this.#lastEditAt = Date.now();
		this.#retryDelayMs = RETRY_MIN_MS;
		const issue: NoteIssue =
			this.#state.issue.kind === "conflict" ? { kind: "conflict", disk: this.#state.issue.disk } : NONE;
		this.#setState({ ...this.#state, draft: nextText, issue });
		this.#clearTimer();
		if (this.#attached && this.#canSend("normal")) this.#after(AUTOSAVE_MS, () => this.wake());
	}

	loadFile(): void {
		if (this.#running || this.#state.kind !== "ready" || this.#state.issue.kind !== "conflict") return;
		const disk = this.#state.issue.disk;
		this.#flush = false;
		this.#retryDelayMs = RETRY_MIN_MS;
		this.#clearTimer();
		this.#lastSnapshot = { kind: "ok", ...disk };
		// A lost "Keep mine" can still replace the text that the person chose now: then this text is saved again.
		const unconfirmed = this.#state.unconfirmed.filter((sent) => sent.expected === disk.stamp);
		this.#setState({ kind: "ready", draft: disk.text, base: disk, saving: false, issue: NONE, unconfirmed });
		this.#resume(false);
	}

	keepMine(): void {
		if (this.#running || this.#state.kind !== "ready" || this.#state.issue.kind !== "conflict") return;
		if (!this.#online || this.#live === null || overLimitBytes(this.#state.draft) !== undefined) return;
		this.#overrideExpected = this.#state.issue.disk.stamp;
		this.#resume(false);
	}

	retryIfRefused(): void {
		const s = this.#state;
		if (this.#attached && s.kind === "ready" && isRetryable(s.issue)) {
			this.#retryDelayMs = RETRY_MIN_MS;
			this.#startLoop("retry");
		}
	}

	flush(): void {
		this.#flush = true;
		this.wake();
	}

	wake(): void {
		this.#clearTimer();
		this.#startLoop("normal");
	}

	#resume(immediate: boolean): void {
		this.#retryDelayMs = RETRY_MIN_MS;
		if (immediate) this.#flush = true;
		this.wake();
	}

	#clearTimer(): void {
		clearTimeout(this.#timer);
		this.#timer = undefined;
	}

	#after(ms: number, run: () => void): void {
		this.#timer = setTimeout(() => {
			this.#timer = undefined;
			run();
		}, ms);
	}

	#release(): void {
		this.#live = null;
		// Keep an unsaved saver across the editor -> NotesLink handoff so refusal and backoff state survive.
		if (
			(!hasUnsaved(this.#state) || this.#table.generationMounts === 0) &&
			this.#table.savers.get(this.#project) === this
		)
			this.#table.savers.delete(this.#project);
	}

	#canSend(mode: "normal" | "retry"): boolean {
		const s = this.#state;
		if (s.kind !== "ready" || !this.#online || overLimitBytes(s.draft) !== undefined) return false;
		// After a plugin reload the new copy has the text: the old one stops as soon as the person typed on there.
		if (this.#table.ended && slotOf(this.#host, DraftSlot, this.#project).read()?.draft !== s.draft) return false;
		if (this.#overrideExpected !== undefined) return true;
		if (mode === "retry" && s.issue.kind === "conflict" && s.issue.refused !== undefined) return true;
		if (!mustSave(s)) return false;
		return s.issue.kind === "none" || (mode === "retry" && isRetryable(s.issue));
	}

	#startLoop(mode: "normal" | "retry"): void {
		if (this.#running || this.#live === null || !this.#canSend(mode)) return;
		this.#clearTimer();
		const { held, overlap } = this.#live;
		this.#running = true;
		let step: "normal" | "retry" = mode;

		// One `overlap` call keeps `ProjectNote` (`linger: false`) held across chained saves even after unmount.
		void overlap(async (ctx) => {
			while (this.#online && this.#canSend(step)) {
				const s = this.#state;
				if (s.kind !== "ready") break;
				const textToSave = s.draft;
				const expected =
					this.#overrideExpected !== undefined
						? this.#overrideExpected
						: s.issue.kind === "conflict"
							? s.issue.disk.stamp
							: s.base.stamp;
				this.#overrideExpected = undefined;
				const showSaving = step === "normal" || s.issue.kind === "conflict";
				step = "normal";
				const last = this.#lastSnapshot;
				// When the page saw this text before the send, finding it there later proves nothing.
				const overtaken = last?.kind === "ok" && last.text === textToSave && last.stamp !== expected;
				const sent: OpenSave = { text: textToSave, expected, overtaken };
				const earlier = s.unconfirmed.find((other) => sameSave(other, sent));
				const call = { sent, earlier, chosen: s.issue.kind === "conflict" };
				this.#inFlight = call;
				// Stored before the send, so an undo, a page switch or a plugin reload meanwhile still knows of it.
				const unconfirmed =
					earlier === undefined
						? [...s.unconfirmed.slice(-3), sent]
						: s.unconfirmed.map((other) => (other === earlier ? sent : other));
				if (showSaving)
					this.#setState({
						...s,
						saving: true,
						issue: s.issue.kind === "failed" ? NONE : s.issue,
						unconfirmed,
					});
				else this.#setState({ ...s, unconfirmed });
				const result = await held.plain.save({ expected, text: textToSave }, ctx);
				this.#inFlight = null;
				const seen = this.#lastSnapshot === last ? undefined : this.#lastSnapshot;
				if (!this.#applyResult(call, result, seen)) break;
			}
		}).then((outcome) => {
			this.#inFlight = null;
			// The answer is lost: the last snapshot can show that the save reached the disk.
			if (outcome.kind === "failed" && this.#lastSnapshot !== undefined) this.#take(this.#lastSnapshot, undefined);
			this.#running = false;
			const cur = this.#state;
			if (outcome.kind === "failed" && cur.kind === "ready") {
				// A snapshot can have shown the text on disk before the answer was lost: then nothing failed.
				const issue: NoteIssue =
					cur.issue.kind === "conflict" || !mustSave(cur) ? cur.issue : { kind: "failed", text: outcome.error };
				this.#setState({ ...cur, saving: false, issue });
			} else if (cur.kind === "ready" && cur.saving) this.#setState({ ...cur, saving: false });

			const s = this.#state;
			if (!this.#attached) {
				this.#flush = false;
				this.#release();
			} else if (s.kind === "ready" && s.issue.kind === "none" && this.#canSend("normal")) {
				if (this.#flush) this.#startLoop("normal");
				else if (this.#timer === undefined) {
					const wait = Math.max(0, AUTOSAVE_MS - (Date.now() - this.#lastEditAt));
					if (wait === 0) this.#startLoop("normal");
					else this.#after(wait, () => this.wake());
				}
			} else {
				this.#flush = false;
				this.#scheduleRetry();
			}
		});
	}

	/** Makes `base`, the disk text of an answer, the base of the draft. Returns whether to save again now. */
	#commitBase(base: DiskNote, reconcile: boolean, seen: NoteSnapshot | undefined): boolean {
		const s = this.#state;
		if (s.kind !== "ready") return false;
		const unconfirmed = openAfter(base, seen);
		const unclear = unconfirmed.length > 0;
		this.#lastSnapshot = seen ?? { kind: "ok", ...base };
		this.#retryDelayMs = RETRY_MIN_MS;
		const dirty = s.draft !== base.text || unclear;
		const more =
			dirty && (reconcile || unclear || this.#flush) && overLimitBytes(s.draft) === undefined && this.#online;
		if (!more) this.#flush = false;
		this.#setState({ ...s, base, saving: more, issue: NONE, unconfirmed }, dirty ? undefined : base.text);
		return more;
	}

	/** Applies an answer; `seen` is the last snapshot that came while the save was under way. Returns whether to go on. */
	#applyResult(call: InFlight, result: SaveResult, seen: NoteSnapshot | undefined): boolean {
		const { sent, earlier, chosen } = call;
		let s = this.#state;
		if (s.kind !== "ready") return false;
		// This save wrote nothing, unless it is "saved". An earlier equal one with a lost answer still can have.
		const others = s.unconfirmed.flatMap((other) =>
			!sameSave(other, sent)
				? [other]
				: earlier === undefined
					? []
					: [{ ...other, overtaken: other.overtaken || earlier.overtaken }],
		);
		switch (result.kind) {
			case "saved":
				return this.#commitBase({ exists: true, text: sent.text, stamp: result.stamp }, false, seen);
			case "conflict": {
				// The server handles one save after another: with this answer all earlier ones are over too.
				const { current } = result;
				if (
					current.stamp === s.base.stamp ||
					(current.exists && current.text === s.draft) ||
					others.some((other) => wroteIt(other, current))
				)
					return this.#commitBase(current, true, seen);
				this.#lastSnapshot = { kind: "ok", ...current };
				const unconfirmed = openAfter(current, seen);
				this.#setState({ ...s, saving: false, issue: { kind: "conflict", disk: current }, unconfirmed });
				if (seen !== undefined) this.#take(seen, undefined);
				return false;
			}
			case "refused": {
				this.#setState({ ...s, unconfirmed: others });
				if (seen !== undefined) this.#take(seen, undefined);
				s = this.#state;
				if (s.kind !== "ready") return false;
				const cur = s.issue;
				if (cur.kind === "conflict") {
					// Refused before this conflict was known: nobody chose "Keep mine" for this version.
					if (!chosen || sent.expected !== cur.disk.stamp) {
						if (s.saving) this.#setState({ ...s, saving: false });
					} else if (s.saving || cur.refused?.reason !== result.reason || cur.refused.detail !== result.detail)
						this.#setState({
							...s,
							saving: false,
							issue: {
								kind: "conflict",
								disk: cur.disk,
								refused: { reason: result.reason, detail: result.detail },
							},
						});
					return false;
				}
				// The person went back to the text on disk meanwhile: nothing is refused any more.
				if (!mustSave(s)) this.#setState({ ...s, saving: false, issue: NONE });
				else if (s.saving || cur.kind !== "refused" || cur.reason !== result.reason || cur.detail !== result.detail)
					this.#setState({
						...s,
						saving: false,
						issue: { kind: "refused", reason: result.reason, detail: result.detail },
					});
				return false;
			}
		}
	}

	#scheduleRetry(): void {
		this.#clearTimer();
		const s = this.#state;
		if (!this.#attached || this.#running || s.kind !== "ready") return;
		if (typeof document !== "undefined" && document.hidden) return;
		if (isRetryable(s.issue) && this.#canSend("retry")) {
			const delay = this.#retryDelayMs;
			this.#retryDelayMs = Math.min(delay * 2, RETRY_MAX_MS);
			this.#after(delay, () => this.#startLoop("retry"));
		}
	}

	#markPending(dirty: boolean): void {
		if (this.#table.ended) return;
		const pending = slotOf(this.#host, PendingProjects);
		const list = pending.read();
		const has = list.includes(this.#project);
		if (dirty && !has) pending.set([...list, this.#project]);
		else if (!dirty && has) pending.set(list.filter((item) => item !== this.#project));
		syncBeforeUnload(this.#host, this.#table);
	}

	#setState(next: EditorState, savedText?: string): void {
		this.#state = next;
		const dirty = hasUnsaved(next);
		this.#markPending(dirty);
		const slot = slotOf(this.#host, DraftSlot, this.#project);
		const stored = slot.read();
		if (dirty && next.kind === "ready") {
			if (this.#attached || (stored === null ? !this.#table.ended : stored.draft === next.draft)) {
				slot.set({
					draft: next.draft,
					base: next.base,
					conflict: next.issue.kind === "conflict" ? next.issue.disk : null,
					unconfirmed: next.unconfirmed,
				});
			}
		} else if (stored !== null && (this.#attached || (savedText !== undefined && stored.draft === savedText))) {
			slot.remove();
		}
		for (const listener of this.#listeners) listener();
		if (this.#editors === 0) notifyHost(this.#table);
	}
}
