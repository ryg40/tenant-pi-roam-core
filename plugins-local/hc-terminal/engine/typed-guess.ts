// Visual-only local echo on slow links, in a known agent's bordered input box (with Enter clearing) and at the prompt of
// a shell.
//
// The page keeps one list: the text of the box after each key since a known start (`states`). The box on the screen must
// equal one of them; where the last one differs from it, its letters and empty cells are drawn, once a visible character
// of the line came back.
//
// One boundary says when a start is known. After an event that makes the text of the box unclear (a paste, an arrow,
// Enter, a limit that passed, ...) the page asks the server for a mark behind its input. Until the newest mark is
// answered, nothing on the screen proves anything, and only the keys typed since are kept. The answer comes behind all
// output that input before the event caused, so from then on each change of the box answers a key of the list.
//
// In a shell the row behind the prompt is the box, from the mark that the shell prints there (OSC 133;B) up to the next
// key that is no plain edit: a program or a hidden question can run after such a key. The mark of the shell asks the
// server for its mark too, so a prompt that crossed an Enter on its way is over before it counts.

import { KNOWN_AGENT_APPS } from "../harnesses.ts";
import type { TerminalStatus } from "../socket-protocol.ts";
import { type Frame, INVERSE, INVISIBLE } from "./ghostty.ts";
import type { BoxView, Grid, MenuBaseline, RecoverMatch } from "./typed-guess-cells.ts";
import * as C from "./typed-guess-cells.ts";

/** High-level classification of typed input handed from `KeyboardInput`. */
export type TypedMeta =
	| { readonly kind: "text"; readonly text: string }
	| { readonly kind: "backspace" }
	| { readonly kind: "enter"; readonly modified: boolean }
	| { readonly kind: "other" };

/** Modes of the terminal that say where a line can stand. `paste`: a line editor turns it on for as long as it reads. */
export type GuessModes = { readonly altScreen: boolean; readonly paste: boolean };

/** One visual-only cell drawn in the prediction overlay layer above the terminal rows. */
export type GuessCell = {
	readonly x: number;
	readonly y: number;
	readonly text: string;
	readonly fg: number;
	readonly bg: number;
	readonly flags: number;
	readonly clear?: boolean;
	readonly underline?: boolean;
};

/** Visual-only prediction overlay to draw over the terminal screen, or `undefined` when nothing is guessed. */
export type GuessOverlay = {
	readonly cells: readonly GuessCell[];
	/** `drawnAt`: the column of the cell that an agent draws as its cursor, in the same row; none with the terminal's own. */
	readonly cursor: { readonly x: number; readonly y: number; readonly drawnAt: number | undefined };
};

/** The text after each key, from the start of the list on, and when each key was sent. */
type Typed = {
	readonly states: string[];
	readonly sentAt: number[];
	/** Its first key was the first one since Enter: in a shell the list starts at the prompt. */
	readonly isWhole: boolean;
};

/** Keys behind an unclear event, or typed without a box. `base`: how much of them the box ended with, behind which text. */
type Ahead = Typed & { readonly kind: "ahead"; base?: { readonly before: string; readonly length: number } };

/** Keys in a box whose start is known. */
type Tracked = Typed & {
	readonly kind: "tracked";
	box: BoxView;
	/** The text before the first key in its row, the column behind it, and how many rows of the box stand above it. */
	readonly prefix: string;
	readonly from: number;
	rowOff: number;
	/** The rows around the box when it was seen empty: only such a line is covered at Enter. */
	readonly menu: MenuBaseline | undefined;
	/** The newest state that the screen showed. */
	confirmed: number;
	/** The state from which on a visible character must come back before something shows. */
	proofFrom: number;
	/** The last state that showed before a pause, kept while `!seen` until caught up or dropped. */
	shown: number;
	seen: boolean;
	/** The rows of the box as they were read last, and where each of them starts in its state. */
	parts: readonly string[];
	starts: readonly number[];
	/** Since when no box is on the screen. */
	missingAt?: number;
};

/** The empty cells over a line that Enter just sent, until the box changes or `until`. */
type Cover = {
	box: BoxView;
	readonly prefix: string;
	readonly end: number;
	readonly states: readonly string[];
	at: number;
	readonly menu: MenuBaseline;
	readonly until: number;
};

const MIN_GUESS_RTT_MS = 20;
const UNDERLINE_RTT_MS = 150;
/** How long pending guesses stay in an agent from the oldest unanswered key, and how long an Enter cover stays from Enter. */
const EXPIRY_MS = 5_000;
/** How long pending guesses stay in a shell without an answer to the oldest pending key. */
const SHELL_EXPIRY_MS = 1_000;
/** How long a tracked line survives a missing box (a split redraw), with nothing shown meanwhile. */
const MISSING_BOX_MS = 1_000;
/** After a pause this long between two keys, a visible character must come back again. */
const IDLE_PROOF_MS = 1_000;
const MAX_PENDING = 64;
const RTT_ALPHA = 0.25;
/** Lines that an agent may keep or restore in its box at Enter: a command, a shell command, a file, a line that goes on. */
const ENTER_BLOCK = /^\s*[/!]|@|\\\s*$/;

/** Pure predictive local echo and Enter-clear state machine for the input box of a known agent and the line of a shell. */
export class TypedGuess {
	/** Sends a mark behind all input and answers its number, higher than each one before. */
	readonly #askMark: () => number;
	/** The newest mark, until it is answered. */
	#mark: number | undefined;
	#grid: Grid = { rows: [], cols: 0, pal: { fg: 0xffffff, bg: 0x000000 } };
	#cursor: Frame["cursor"];
	#modes: GuessModes = { altScreen: false, paste: false };
	/** The shell printed the mark of its prompt, and only plain edits were sent since. */
	#hasPrompt = false;
	/** Nothing was sent since Enter. */
	#isNewLine = false;
	#status: TerminalStatus = { app: "", blocked: false };
	#srtt: number | undefined;
	/** The width of the agent's prompt: its further rows start there. */
	#indent = 0;
	#line: Ahead | Tracked | undefined;
	#cover: Cover | undefined;

	constructor(askMark: () => number) {
		this.#askMark = askMark;
	}

	/** Whether a full frame is needed to seed screen rows (e.g. after reset or return from hidden). */
	get needsSnapshot(): boolean {
		return this.#grid.cols === 0;
	}

	/** Whether shown predictions, an Enter-clear, or a missing box wait for a frame. */
	get hasPending(): boolean {
		const l = this.#line;
		if (this.#cover !== undefined) return true;
		if (l?.kind !== "tracked") return false;
		return l.missingAt !== undefined || (l.seen ? l.confirmed < l.states.length - 1 : l.confirmed < l.shown);
	}

	/** Forgets the screen and the line (a new screen, a hidden page, a lost link); keeps the echo time. */
	reset(): void {
		this.#grid.rows = [];
		this.#grid.cols = 0;
		this.#cursor = undefined;
		this.#modes = { altScreen: false, paste: false };
		this.#hasPrompt = false;
		this.#indent = 0;
		this.#unclear();
	}

	/** Takes hc's status; one with the same app and `blocked` changes nothing. */
	setStatus(status: TerminalStatus): void {
		if (status.app === this.#status.app && status.blocked === this.#status.blocked) return;
		this.#status = status;
		this.#unclear();
	}

	/** Input that is no plain key was sent, or is under way (paste, composition, arrows, queued input). */
	onNonText(): void {
		this.#hasPrompt = false;
		this.#isNewLine = false;
		this.#unclear();
	}

	/** The shell printed the mark at the end of its prompt, in live output. A second one for the same prompt is nothing new. */
	onPrompt(): void {
		if (this.#hasPrompt) return;
		this.#hasPrompt = true;
		if (!this.#isAgent) this.#unclear();
	}

	/** Records a typed key after its bytes have been sent to the program. */
	onTyped(meta: TypedMeta, now: number): void {
		this.expire(now);
		if (meta.kind === "backspace" || (meta.kind === "text" && C.isAllowedChar(meta.text))) {
			if (this.#canGuess) this.#onEdit(meta.kind === "text" ? meta.text : undefined, now);
			this.#isNewLine = false;
		} else if (meta.kind === "enter" && !meta.modified) this.#onEnter(now);
		else this.onNonText();
	}

	/** The server answered mark `mark`, and all output before the answer was in the frames so far. */
	onMarked(mark: number): void {
		if (mark !== this.#mark) return;
		this.#mark = undefined;
		this.#checkPrompt();
		const box = this.#findBox();
		if (box && this.#line?.kind === "ahead") this.#recover(this.#line, box);
	}

	/** Compares the latest screen frame with the line. */
	onFrame(frame: Frame, modes: GuessModes, now: number): void {
		const g = this.#grid;
		g.pal = { fg: frame.foreground, bg: frame.background };
		const resized = frame.cols !== g.cols || frame.rows !== g.rows.length;
		const isOther = g.cols > 0 && (resized || modes.altScreen !== this.#modes.altScreen);
		if (resized) {
			g.cols = frame.cols;
			g.rows = new Array(frame.rows);
		}
		this.#modes = modes;
		for (const { y, cells } of frame.changed) if (y >= 0 && y < frame.rows) g.rows[y] = cells;
		this.#cursor = frame.cursor;
		if (isOther) {
			this.#unclear();
			return;
		}
		if (!this.#canGuess) return;
		this.#checkPrompt();
		const box = this.#findBox();
		if (box) this.#indent = C.promptText(C.rowText(g.rows[box.top + 1]!, 0, box.limit)).length || this.#indent;
		if (this.#cover) this.#checkCover(this.#cover, box);
		const l = this.#line;
		if (l?.kind === "tracked") {
			if (box) this.#follow(l, box, now);
			else l.missingAt ??= now;
		} else if (l && box && this.#mark === undefined) this.#recover(l, box);
	}

	/** Returns the visual-only overlay to draw right now, or `undefined` when nothing should show. */
	overlay(): GuessOverlay | undefined {
		if (this.#cover) return this.#coverCells(this.#cover);
		const l = this.#line;
		if (l?.kind !== "tracked") return undefined;
		const target = l.seen ? l.states.at(-1)! : l.confirmed < l.shown ? l.states[l.shown]! : undefined;
		return target === undefined ? undefined : this.#lineOverlay(l, target);
	}

	#lineOverlay(l: Tracked, target: string): GuessOverlay | undefined {
		if (l.missingAt !== undefined) return undefined;
		const row = this.#grid.rows[l.box.y];
		const cur = l.states[l.confirmed]!;
		const rtt = this.#srtt ?? 0;
		if (!row || rtt < MIN_GUESS_RTT_MS || target === cur) return undefined;
		let same = 0;
		while (same < cur.length && target[same] === cur[same]) same += 1;
		// Only the row of the cursor is drawn. A change in the row above waits, with this row empty.
		const rowStart = l.starts.at(-1)!;
		const from = Math.max(same, rowStart);
		const text = same < rowStart ? "" : target.slice(from);
		const ref = row[Math.min(Math.max(0, l.box.x - 1), Math.min(row.length, l.box.limit) - 1)];
		if (!ref || C.isHidden(ref, this.#grid.pal, true)) return undefined;
		const ul = rtt >= UNDERLINE_RTT_MS ? { underline: true } : {};
		const style = { y: l.box.y, fg: ref.fg, bg: ref.bg, flags: ref.flags & ~(INVERSE | INVISIBLE), ...ul };
		const cells: GuessCell[] = [];
		let x = l.box.x - (cur.length - from);
		for (let i = 0; i < text.length && x < l.box.limit - 1; i++, x++) cells.push({ x, text: text[i]!, ...style });
		if (x < l.box.x) cells.push(...this.#emptyCells(l.box, x, l.box.x));
		return cells.length === 0 ? undefined : { cells, cursor: { x, y: l.box.y, drawnAt: drawnCursor(l.box) } };
	}

	/** Milliseconds until the earliest active deadline (cover, pending state or missing box), or `undefined`. */
	nextExpiry(now: number): number | undefined {
		const at = Math.min(this.#cover?.until ?? Infinity, this.#deadline());
		return at === Infinity ? undefined : Math.max(0, at - now);
	}

	/** Drops a cover or a line whose time is over; returns whether the overlay went away. */
	expire(now: number): boolean {
		const had = this.overlay() !== undefined;
		if (this.#cover && now >= this.#cover.until) this.#cover = undefined;
		if (now >= this.#deadline()) this.#unclear();
		return had && this.overlay() === undefined;
	}

	get #isAgent(): boolean {
		return KNOWN_AGENT_APPS.has(this.#status.app) && !this.#status.blocked;
	}

	/** Whether a line can stand on the screen: in the box of an agent, or behind the prompt of a shell. */
	get #canGuess(): boolean {
		return this.#isAgent || (this.#hasPrompt && this.#status.app === "" && !this.#status.blocked);
	}

	/**
	 * Ends the prompt of a shell when no line editor reads: a program runs, which another viewer can have started too.
	 * While a mark waits, the shell can still be on its way to turn its line editor on.
	 */
	#checkPrompt(): void {
		if (!this.#isAgent && !this.#modes.paste && this.#mark === undefined) this.onNonText();
	}

	#findBox(): BoxView | undefined {
		if (this.#isAgent) return C.findBox(this.#grid, this.#cursor);
		return this.#canGuess && !this.#modes.altScreen ? C.findPromptLine(this.#grid, this.#cursor) : undefined;
	}

	/** The page does not know the text of the box any more: nothing proves anything until a new mark is answered. */
	#unclear(): void {
		this.#line = undefined;
		this.#cover = undefined;
		// Where nothing is guessed, nothing is asked. The status of an agent and the prompt of a shell come here again.
		this.#mark = this.#canGuess ? this.#askMark() : undefined;
	}

	#onEdit(text: string | undefined, now: number): void {
		const l = this.#line;
		if (l === undefined) {
			// A Backspace takes away a character of which the list knows nothing.
			if (text === undefined) this.#unclear();
			else this.#start(text, now);
			return;
		}
		const last = l.states.at(-1)!;
		// In an empty box and at the prompt of a shell, a Backspace changes nothing: a held one goes on there.
		if (text === undefined && last === "" && l.kind === "tracked" && (this.#isAgent ? l.menu : l.isWhole)) return;
		const isIdle = now - l.sentAt.at(-1)! > IDLE_PROOF_MS;
		const waiting = l.states.length - 1 - (l.kind === "tracked" ? l.confirmed : 0);
		if ((text === undefined && last === "") || waiting >= MAX_PENDING || (isIdle && l.kind === "ahead")) {
			this.#unclear();
			return;
		}
		if (isIdle && l.kind === "tracked") this.#doubt(l);
		if (text === undefined) this.#cover = undefined;
		l.states.push(text === undefined ? last.slice(0, -1) : last + text);
		l.sentAt.push(now);
	}

	/** Starts a list with the key `text`: from the box as it stands, when nothing else is under way. */
	#start(text: string, now: number): void {
		const typed: Typed = { states: ["", text], sentAt: [now, now], isWhole: this.#isNewLine };
		const box = this.#mark === undefined ? this.#findBox() : undefined;
		this.#line = box ? this.#track(box, typed) : { kind: "ahead", ...typed };
	}

	#track(box: BoxView, { states, sentAt, isWhole }: Typed): Tracked {
		const g = this.#grid;
		return {
			kind: "tracked",
			states,
			sentAt,
			isWhole,
			box,
			prefix: C.rowText(g.rows[box.y]!, 0, box.x),
			from: box.x,
			rowOff: box.y - box.top - 1,
			menu: C.isEmptyBox(g, box) ? C.makeMenuBaseline(g, box) : undefined,
			confirmed: 0,
			proofFrom: 0,
			shown: 0,
			seen: false,
			parts: [""],
			starts: [0],
		};
	}

	/** A pause: what came back before it proves nothing for the keys after it; keep only what already showed. */
	#doubt(l: Tracked): void {
		if (l.seen) l.shown = this.#shownState(l);
		l.seen = false;
		l.proofFrom = l.states.length - 1;
	}

	/** The newest state index whose text matches what shows on screen, or `0` when covered or without a box. */
	#shownState(l: Tracked): number {
		if (this.#cover || l.missingAt !== undefined) return 0;
		const target = l.states.at(-1)!;
		const cur = l.states[l.confirmed]!;
		const ov = this.#lineOverlay(l, target);
		const visible = !ov ? cur : (ov.cells[0]!.clear ? cur : target).slice(0, cur.length + ov.cursor.x - l.box.x);
		return l.states.lastIndexOf(visible);
	}

	/** Sends the line: covers it when the agent surely takes it. The next line waits for its mark, always. */
	#onEnter(now: number): void {
		const l = this.#line;
		const cover = l?.kind === "tracked" ? this.#coverOf(l, now) : undefined;
		this.onNonText();
		this.#isNewLine = true;
		this.#cover = cover;
	}

	#coverOf(l: Tracked, now: number): Cover | undefined {
		const g = this.#grid;
		const box = this.#findBox();
		const target = l.states.at(-1)!;
		const cur = l.states[l.confirmed]!;
		// The drawn cursor stands behind the last letter only when no letter is missing.
		const end = l.box.x + target.length - cur.length;
		const allShown = l.seen && (target === cur || this.#lineOverlay(l, target)?.cursor.x === end);
		const states = l.states.slice(l.confirmed);
		// An empty box ends the cover: it is no text of the line, so none of the answers still to come may show one.
		if (!allShown || states.includes("") || ENTER_BLOCK.test(target) || (this.#srtt ?? 0) < MIN_GUESS_RTT_MS)
			return undefined;
		if (!box || box.bot - box.top !== 2 || !sameBox(box, l.box) || !l.menu) return undefined;
		if (C.rowText(g.rows[box.y]!, 0, l.prefix.length) !== l.prefix) return undefined;
		if (C.hasOpenMenu(g, box.y, box.limit, l.menu)) return undefined;
		const width = Math.max(...states.map((s) => s.length));
		const coverEnd = Math.min(box.limit, l.prefix.length + width);
		return { box, prefix: l.prefix, end: coverEnd, states, at: 0, menu: l.menu, until: now + EXPIRY_MS };
	}

	#coverCells({ box, prefix, end }: Cover): GuessOverlay {
		const cells = this.#emptyCells(box, prefix.length, end);
		return { cells, cursor: { x: prefix.length, y: box.y, drawnAt: drawnCursor(box) } };
	}

	/** Empty cells over the row of the cursor, from column `from` up to `end`. */
	#emptyCells(box: BoxView, from: number, end: number): GuessCell[] {
		const bg = this.#grid.rows[box.y]?.[box.limit - 1]?.bg ?? -1;
		const cells: GuessCell[] = [];
		for (let x = from; x < end; x++) cells.push({ x, y: box.y, text: " ", fg: -1, bg, flags: 0, clear: true });
		return cells;
	}

	/** Keeps the cover only over a text of the line that was sent, never an empty one, and without a menu. */
	#checkCover(c: Cover, box: BoxView | undefined): void {
		const g = this.#grid;
		this.#cover = undefined;
		if (!box || box.bot - box.top !== 2 || !sameBox(box, c.box)) return;
		const text = C.rowText(g.rows[box.y]!, 0, box.x);
		const at = text.startsWith(c.prefix) ? c.states.indexOf(text.slice(c.prefix.length), c.at) : -1;
		if (at < 0 || C.hasOpenMenu(g, box.y, box.limit, c.menu)) return;
		c.box = box;
		c.at = at;
		this.#cover = c;
	}

	/**
	 * Finds the keys of `l` in a box that may show some of them already. All input before them is answered. So an empty
	 * box is their start, and a text that grew by their next characters since the last frame is their echo. A typed `>` can
	 * look like the prompt of an empty box: then it must grow too.
	 */
	#recover(l: Ahead, box: BoxView): void {
		const g = this.#grid;
		const shown = C.rowText(g.rows[box.y]!, 0, box.x);
		if (C.isEmptyBox(g, box) && !l.states.some((state) => state !== "" && shown.endsWith(state))) {
			this.#line = this.#track(box, l);
			return;
		}
		const rows = C.boxRows(g, box, this.#indent);
		if (!rows) return;
		let at = 0;
		let match: RecoverMatch | undefined;
		// The longest one, and of equal ones the earliest: an earlier match never skips a pending correction.
		for (let k = 1; k < l.states.length; k++) {
			const state = l.states[k]!;
			const found = state.length > l.states[at]!.length ? C.matchRecover(g, rows, state) : undefined;
			if (found) [at, match] = [k, found];
		}
		const state = l.states[at]!;
		const { base } = l;
		l.base = { before: match ? match.before : rows.map((r) => r.part).join(""), length: state.length };
		if (!match || base?.before !== match.before || !C.hasConfirming(state.slice(base.length))) return;
		const { prefix, from, rowOff } = match;
		const parts = C.readBox(g, box, match, this.#indent);
		const starts = parts && C.matchWrapped(parts, state);
		if (!starts) return;
		const line = this.#track(box, l);
		this.#line = { ...line, prefix, from, rowOff, menu: undefined, confirmed: at, seen: true, parts, starts };
	}

	/** Moves `l` on to the state that `box` shows; a box that shows none of them, or a menu right below it, makes the text unclear. */
	#follow(l: Tracked, box: BoxView, now: number): void {
		l.missingAt = undefined;
		const hasMenu =
			box.bot - box.top === 2 &&
			l.menu !== undefined &&
			C.hasOpenMenu(this.#grid, box.y, box.limit, l.menu, "first-below");
		const hit = sameBox(box, l.box) && !hasMenu ? this.#find(l, box) : undefined;
		if (!hit) {
			this.#unclear();
			return;
		}
		const { at, rowOff, parts, starts, isChanged } = hit;
		if (at > l.confirmed) this.#recordRtt(now - l.sentAt[firstNew(l, at)]!);
		let kept = l.states[l.proofFrom]!.length;
		for (let i = l.proofFrom + 1; i <= at; i++) kept = Math.min(kept, l.states[i]!.length);
		const isProof = at > l.proofFrom && C.hasConfirming(l.states[at]!.slice(Math.max(kept, starts[0]!)));
		l.seen = isProof && (l.seen || isChanged);
		if (l.seen || at >= l.shown || !C.hasConfirming(l.states[at]!.slice(starts[0]!))) l.shown = 0;
		Object.assign(l, { box, confirmed: at, rowOff, parts, starts });
	}

	/** The state that the box shows, from the confirmed one on. */
	#find(l: Tracked, box: BoxView) {
		const g = this.#grid;
		const pick = (parts: readonly string[], rowOff: number, match: (k: number) => number[] | undefined) => {
			for (let at = l.confirmed; at < l.states.length; at++) {
				let starts = match(at);
				if (!starts) continue;
				// A scrolled box can look the same after more of the same letters: then nothing came back that is seen.
				const isChanged = parts.length !== l.parts.length || parts.some((part, i) => part !== l.parts[i]);
				// A space at the end of a full row does not show: when the box changed, step onto it once without crossing a pause.
				const next =
					at === l.confirmed && at !== l.proofFrom && isChanged && l.states[at + 1] === `${l.states[at]} `
						? match(at + 1)
						: undefined;
				if (next) [at, starts] = [at + 1, next];
				return { at, rowOff, parts, starts, isChanged };
			}
			return undefined;
		};
		for (let rowOff = l.rowOff; rowOff >= 0; rowOff--) {
			const parts = C.readBox(g, box, { rowOff, prefix: l.prefix, from: l.from }, this.#indent);
			if (!parts) continue;
			const hit = pick(parts, rowOff, (k) => {
				const starts = C.matchWrapped(parts, l.states[k]!);
				return starts?.[0] === 0 ? starts : undefined;
			});
			if (hit) return hit;
		}
		// The start is scrolled out of the box: its top row is one that was seen before.
		const parts = box.y > box.top + 1 ? C.readScrolled(g, box, this.#indent) : undefined;
		return parts
			? pick(parts, 0, (k) => {
					const starts = C.matchWrapped(parts, l.states[k]!);
					return starts && starts[0]! > 0 && l.starts.includes(starts[0]!) ? starts : undefined;
				})
			: undefined;
	}

	/** When the tracked line is given up without an answer; `Infinity` when none is due. */
	#deadline(): number {
		const l = this.#line;
		if (l?.kind !== "tracked") return Infinity;
		const missing = l.missingAt === undefined ? Infinity : l.missingAt + MISSING_BOX_MS;
		if (l.confirmed === l.states.length - 1) return missing;
		const pending = l.sentAt[l.confirmed + 1]! + (this.#isAgent ? EXPIRY_MS : SHELL_EXPIRY_MS);
		return Math.min(missing, pending);
	}

	#recordRtt(sample: number): void {
		this.#srtt = this.#srtt === undefined ? sample : this.#srtt * (1 - RTT_ALPHA) + sample * RTT_ALPHA;
	}
}

/** The column of the cursor that the agent draws itself, as an inverse cell. */
function drawnCursor(box: BoxView): number | undefined {
	return box.mode === "hidden" ? box.x : undefined;
}

function sameBox(a: BoxView, b: BoxView): boolean {
	return a.mode === b.mode && a.limit === b.limit;
}

/** The key that made state `end` differ from the confirmed one for good: from it the echo time counts. */
function firstNew(l: Tracked, end: number): number {
	const from = l.states[l.confirmed]!;
	for (let i = end - 1; i > l.confirmed; i--) if (l.states[i] === from) return i + 1;
	return l.confirmed + 1;
}
