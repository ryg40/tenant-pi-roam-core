// One terminal shown on the page: its socket feeds a libghostty-vt terminal that is drawn into DOM rows. hc answers the
// program's questions, so this terminal does not, except for the report of its size. It takes its size from hc only: a
// terminal larger than the box is drawn scaled down. Each `screen` makes the terminal anew. Without a live link there is
// no input, and none is kept. When a part of what the person typed may be missing, the terminal takes no input until the
// person chooses it again (`cutOff`): the rest of a line without its start can be another command. No key has a receipt. The
// ways by which a part can be missing:
//
// - It was typed without a live link (`#type`, `#typeNow`, `reserve`).
// - It was typed at most `FRESH_MS` before the link was lost, or the server knew of input without a proof (`#lost`).
// - The session stopped shortly after typing, and the server did not say that all arrived (`stop`, `leaving`).
// - The server dropped it (`dropped`), or lost it with its link to hc (`lost`). The server then takes nothing more until it
//   hears `chosen`.
// - A file or a read of the clipboard is under way as the link is lost or the session stops, fails, or was cancelled by
//   the person (`reserve`).

import type { ConnectionState, Context } from "@earendil-works/pi-roam/v1";
import type { Action } from "@earendil-works/pi-roam/v1/web";
import { DrawPace, FLOOD_SETTLE_MS } from "./engine/draw-pace.ts";
import type { Colors, Ghostty, KeyInput, VtTerminal } from "./engine/ghostty.ts";
import { ghosttyOf } from "./engine/ghostty-module.ts";
import { KeyboardInput } from "./engine/keyboard-input.ts";
import { type Applied, type OutputGate, OutputPump, type ParseOrigin } from "./engine/output-pump.ts";
import { followLook, fontOf, paletteOf } from "./engine/page-look.ts";
import { PointerInput } from "./engine/pointer-input.ts";
import { Screen } from "./engine/screen.ts";
import { SelectionHold } from "./engine/selection-hold.ts";
import type { TerminalPalette } from "./engine/terminal-palette.ts";
import type { StickyModifiers } from "./engine/typed-change.ts";
import { touchScreenNow } from "./key-row.tsx";
import { lastUse } from "./last-use.ts";
import { type Link, Links, type ShownLink } from "./links.ts";
import { type Osc52Event, Osc52Parser } from "./osc52.ts";
import type { FoundFile, LostWhy } from "./own.ts";
import { type OpenLink, PageLink, type SessionMessage } from "./page-link.ts";
import { SizeClaim } from "./size-claim.ts";
import { type Cells, type Display, FRESH_MS, type InputKind, LOST_MS, sameDisplay } from "./socket-protocol.ts";
import { spare } from "./spare.ts";
import {
	actionOf,
	drawnLive,
	drew,
	gotOutput,
	gotServer,
	gotSize,
	pendingKeyOf,
	reached,
	typed,
	wayTo,
} from "./speed.ts";

/** How the terminal stands. Only `live` takes input and shows what is true now. */
export type Standing =
	| { readonly kind: "connecting" }
	| { readonly kind: "live" }
	/** No connection of the page to Pi. */
	| { readonly kind: "page-lost" }
	/** No link of Pi to the terminal. */
	| { readonly kind: "link-lost"; readonly why: LostWhy }
	| { readonly kind: "ended"; readonly exitCode: number | null }
	| { readonly kind: "gone" }
	| { readonly kind: "refused" }
	/** The engine did not load: nothing can be drawn. */
	| { readonly kind: "failed"; readonly error: unknown };

/** Status of the last clipboard write from a selection or an OSC 52 sequence. */
export type CopyStatus =
	| { readonly kind: "none" }
	| { readonly kind: "copied" }
	| { readonly kind: "refused"; readonly text: string }
	| { readonly kind: "blocked"; readonly why: "unfocused" | "hidden" | "large" };

/** What a mounted view gives its session while it shows. */
export type TerminalViewSink = {
	/** A fresh address of the socket (`HcTerminals.attach`). */
	readonly attach: (context: Context) => Promise<{ readonly url: string }>;
	/** The view's latest `overlap`, through which each attach is asked. */
	readonly run: () => Action["overlap"];
	/** The key row's sticky modifiers; asking takes them. */
	readonly modifiers: () => StickyModifiers;
	/** Whether a command of the page takes a key pressed in the field (the view's `useCommandTakes`). */
	readonly takes: (event: KeyboardEvent) => boolean;
	/** Whether ending a mouse selection copies the selected output automatically. */
	readonly copyOnSelect: () => boolean;
	/** Called in the moment of the change, as `onCutOff`: the page's marks say what is true now. */
	readonly onStanding: (standing: Standing) => void;
	/** Whether input may be missing, and the terminal takes none until the person chooses it. */
	readonly onCutOff: (isCutOff: boolean) => void;
	readonly onTitle: (title: string) => void;
	/** Whether output is selected. */
	readonly onSelected: (selected: boolean) => void;
	/** Status of the latest clipboard write ("Copied", browser refusal, or why OSC 52 did not write). */
	readonly onCopyStatus: (status: CopyStatus) => void;
	/** The file of the terminal's folder that one of `names` is, if a page can show it. */
	readonly file: (names: readonly string[]) => Promise<FoundFile | undefined>;
	/** The link under the pointer, to tell its target. */
	readonly onLink: (shown: ShownLink | undefined) => void;
	readonly onOpenLink: (link: Link) => void;
};

/** What a session keeps for its whole life. Nothing here may hold the page around `area`: a kept session outlives it. */
export type TerminalSessionOptions = {
	readonly address: string;
	/** When hc started this terminal (`created_ms`), when an outer page (`hc-window`) knows it. */
	readonly expected?: number | undefined;
	/** The screen with the field: it takes the pointer. */
	readonly area: HTMLElement;
	/** Where the rows are drawn, in the terminal's font. */
	readonly content: HTMLElement;
	readonly field: HTMLTextAreaElement;
	/** Called when a hidden session leaves `live` (lost link, ended, gone, or refused). */
	readonly onHiddenLeave: (address: string, session: TerminalSession) => void;
};

/** Something that the person pasted or dropped and whose text is not there yet. What they type meanwhile comes behind it. */
export type UnderWay = {
	/** Aborts when nothing of it is typed any more. */
	readonly cancelled: AbortSignal;
	/** Types its text in its place. `false`: it was cancelled, or the session is over. */
	readonly type: (text: string) => boolean;
	/** The same for a text that lacks a part: nothing that comes behind it is typed, and the terminal is cut off. */
	readonly typePart: (text: string) => boolean;
};

/** Lines of scrollback the page's terminal keeps. */
const SCROLLBACK = 10_000;

/** How long a terminal claims no size while its font is on its way: a size in cells of another font would be wrong. */
const FONT_MS = 1_000;

/** Parsed output is acknowledged at this many bytes, or after `ACK_MS` (`HIDDEN_ACK_MS` while hidden). hc sends at most 256 KiB ahead. */
const ACK_BYTES = 64 * 1024;
const ACK_MS = 50;
const HIDDEN_ACK_MS = 200;

/** How long the "Copied" sign stays on screen (ms). */
const COPIED_MS = 1_200;

/** How long a short line explaining why an OSC 52 write was not copied stays on screen (ms). */
const BLOCKED_MS = 5_000;

/** Minimum pointer movement in CSS pixels that counts as a drag rather than a jittery click. */
const DRAG_SLOP = 2;

const COPY_NONE: CopyStatus = { kind: "none" };
const COPY_COPIED: CopyStatus = { kind: "copied" };

/** Snapshot of a Range's endpoints, used to distinguish a click inside an existing selection from a new selection. */
type RangeMark = {
	readonly startContainer: Node;
	readonly startOffset: number;
	readonly endContainer: Node;
	readonly endOffset: number;
};

/** One in-flight mouse selection gesture started inside this terminal's screen. */
type SelectionGesture = {
	readonly pointerId: number;
	readonly startX: number;
	readonly startY: number;
	moved: boolean;
	readonly before: RangeMark | undefined;
};

/**
 * The element around a terminal's page that owns the keyboard, in a page with several terminals; `null`: the terminal
 * is alone. An owner gives the focus and the keys itself, so that no terminal takes what is typed for another one.
 */
export function ownerOf(field: Element): Element | null {
	return field.closest("[data-hc-pane]");
}

/** Whether input for `address` may be missing until the person chooses it again. */
export function isAddressCutOff(address: string): boolean {
	return cutOff.has(address);
}

/** The event on the field when input may be missing: the owner of the keyboard takes it from this terminal. */
const CUT_OFF = "hc-terminal-cut-off";

/**
 * The terminals of the page whose input may be missing, until the person chooses them. Kept for the whole page: a tab that
 * was hidden and a change of a plugin start a new session, and the person may be typing on.
 */
const cutOff = new Set<string>();

/** When typed input for a terminal went out last; none after a cut-off. Of the page too: a view can be drawn anew. */
const typedAt = new Map<string, number>();

/**
 * Whether all input of the last session of a terminal arrived, when that was not known at its end. The next session waits
 * for it before it connects.
 */
const leaving = new Map<string, Promise<boolean>>();

/** One terminal on the page, from `start` until `stop`. */
export class TerminalSession {
	readonly #options: TerminalSessionOptions;
	#view: TerminalViewSink | undefined;
	readonly #screen: Screen;
	readonly #link: PageLink;
	readonly #pump: OutputPump;
	readonly #keyboard: KeyboardInput;
	readonly #links: Links;
	readonly #pointer: PointerInput;
	readonly #hold: SelectionHold;
	readonly #osc52 = new Osc52Parser();
	readonly #pace = new DrawPace();
	#floodTimer: ReturnType<typeof setTimeout> | undefined;
	#settleTimer: ReturnType<typeof setTimeout> | undefined;
	readonly #stops: (() => void)[] = [];
	#ghostty: Ghostty | undefined;
	#palette: TerminalPalette;
	#display: Display | undefined;
	#vt: VtTerminal | undefined;
	readonly #size: SizeClaim;
	#standing: Standing["kind"] = "connecting";
	#standingState: Standing = { kind: "connecting" };
	#title = "";
	#blocked = false;
	/** When the latest non-empty output bytes arrived from the socket, for flood quiet-time settling. */
	#lastOutputReceivedAt = Number.NEGATIVE_INFINITY;
	/** When hc started this terminal (`created_ms`), as sent on `screen`. */
	#created: number | undefined;
	/** The start (`created_ms`) expected by the pane around this view, if given. */
	#expected: number | undefined;
	/** The number of the link's `screen`, for the acknowledgements. */
	#number = 0;
	/** The number of the `screen` that is drawn: input is for what the person sees. */
	#shown = 0;
	/** Whether the link that sent the newest `screen` still stands: a screen drawn after its loss is not live. */
	#linked = false;
	/** Output up to the pump's mark still waits to be parsed before `live` (`attach`: fresh screen, `return`: kept). */
	#restoring: false | "attach" | "return" = false;
	/** Parsed bytes not acknowledged yet, and the timer that will. */
	#drawn = 0;
	#ack: ReturnType<typeof setTimeout> | undefined;
	/** The size report that the program got last (`#reportSize`). */
	#reported: string | undefined;
	/** Typed input in its order, while the first of it is under way: that one has no bytes yet. */
	#waiting: { bytes: Uint8Array | undefined }[] = [];
	/** Cancels what is under way. */
	#cancel = new AbortController();
	/** Whether the server takes no input until it hears `chosen`. */
	#dropped = false;
	/** Whether the last key was a repeat of a held one: it is typed, but it is no new use of the terminal. */
	#isRepeat = false;
	#frame = 0;
	/** The next draw draws every row. */
	#full = false;
	/** Output, a resize, a theme change or a scroll arrived since the last draw. */
	#dirty = false;
	/** Live output bytes were parsed and have not been drawn to the DOM yet (for switch-to-live recording). */
	#pendingOutputDraw = false;
	/** Pending typed key eligible when live output bytes arrived (for accurate key-echo recording). */
	#pendingEchoKey: number | undefined;
	/** The next binary output frame was held on the server before the page's input, so it is no echo of a key. */
	#nextOutputBeforeInput = false;
	/** The terminal is kept alive in memory while not shown in the page. */
	#hidden = false;
	/** Parent layout effects of the current mount or return have settled. */
	#settled = false;
	/** The session still waits for its font. No size counts meanwhile, also after a switch away and back. */
	#awaitsFont = false;
	/** The view that shows now was measured in its font: not from a switch away or a cover until the next measurement. */
	#isMeasured = false;
	/** Identifies the current mount or return turn so an earlier microtask cannot act after `hide` or `stop`. */
	#showEpoch = 0;
	/** The page's look changed while the terminal was hidden. */
	#lookStale = false;
	#stopped = false;
	/** In-flight mouse selection gesture started inside this terminal. */
	#selectionGesture: SelectionGesture | undefined;
	/** Latest clipboard write status (including any refused text) and the timer clearing transient signs. */
	#copyStatus: CopyStatus = COPY_NONE;
	#copyTimer: ReturnType<typeof setTimeout> | undefined;
	/** Last owned selection range seen on `selectionchange`, to detect a new selection. */
	#selectionMark: RangeMark | undefined;
	/** Monotonic counter invalidating stale async clipboard write promises. */
	#copyGen = 0;

	constructor(options: TerminalSessionOptions, view: TerminalViewSink) {
		const { address, area, content, field } = options;
		this.#options = options;
		this.#expected = options.expected;
		this.#view = view;
		this.#palette = paletteOf(content);
		this.#screen = new Screen(content);
		this.#hold = new SelectionHold(this.#screen.rows, () => this.#schedule(true));
		this.#pump = new OutputPump({
			ready: () => this.#ghostty !== undefined,
			apply: (applied) => this.#apply(applied),
			parsed: (bytes, origin) => {
				this.#acknowledge(bytes);
				if (this.#hidden) return;
				const wasRestoring = this.#restoring;
				if (wasRestoring !== false && !this.#pump.marked) this.#finishRestore();
				this.#reportSize();
				const now = performance.now();
				if (bytes > 0) {
					this.#pace.onOutput(
						Number.isFinite(this.#lastOutputReceivedAt) ? this.#lastOutputReceivedAt : now,
						bytes,
					);
					this.#pendingOutputDraw = true;
				}
				const quietDone =
					!this.#pump.pending &&
					Number.isFinite(this.#lastOutputReceivedAt) &&
					now - this.#lastOutputReceivedAt >= FLOOD_SETTLE_MS;
				const forceDraw =
					wasRestoring !== false ||
					this.#pump.marked ||
					this.#full ||
					bytes === 0 ||
					FINAL.has(this.#standing) ||
					quietDone;
				if (forceDraw || this.#pace.shouldDrawNow(now, this.#blocked)) {
					this.#draw(origin, wasRestoring === "return");
				} else {
					this.#scheduleFloodDraw(now);
				}
			},
		});
		this.#link = new PageLink(
			(ctx) => {
				const view = this.#view;
				if (view === undefined) return Promise.reject(new Error("hidden"));
				return view.attach(ctx);
			},
			() => this.#view?.run() ?? HIDDEN_RUN,
			{
				onOpen: (link) => this.#hello(link),
				onAttached: () => reached("attached", address),
				onOutput: (bytes) => {
					const beforeInput = this.#nextOutputBeforeInput;
					this.#nextOutputBeforeInput = false;
					if (bytes.length > 0) this.#lastOutputReceivedAt = performance.now();
					if (!this.#hidden) gotOutput(address, bytes.length);
					const echoKey =
						!beforeInput && !this.#hidden && this.#restoring === false && !this.#pump.marked && bytes.length > 0
							? pendingKeyOf(address)
							: undefined;
					this.#pump.push({
						kind: "bytes",
						bytes,
						gate: this.#outputGate(),
						...(echoKey === undefined ? {} : { echoKey }),
					});
				},
				onMessage: (message) => this.#message(message),
				onState: (state) => this.#connection(state),
				onRefused: () => this.#stand({ kind: "refused" }),
			},
			spare,
		);
		this.#size = new SizeClaim(
			undefined,
			(message) => this.#link.tell(message),
			() => document.hasFocus(),
			// A phone shows one view and changes no layout, so no other viewer answers to its use.
			() => (touchScreenNow() ? undefined : lastUse()),
		);
		this.#keyboard = new KeyboardInput(field, {
			// Before the first screen nothing can be encoded: that key goes nowhere too.
			encodeKey: (input) => (this.#vt === undefined ? this.inputLost() : this.#vt.encodeKey(input)),
			encodePaste: (text) => (this.#vt === undefined ? this.inputLost() : this.#vt.encodePaste(text)),
			send: (bytes) => this.#type(bytes),
			modifiers: () => this.#view?.modifiers() ?? NO_MODIFIERS,
			takes: (event) => this.#clipboardKey(event) || (this.#owner !== null && this.#view?.takes(event) === true),
		});
		this.#links = new Links(area, {
			vt: () => this.#shownVt(),
			ghostty: () => this.#ghostty,
			screen: this.#screen,
			content,
			held: () => this.#hold.held,
			file: (names) => this.#view?.file(names) ?? Promise.resolve(undefined),
			onShown: (shown) => this.#view?.onLink(shown),
			onOpen: (link) => this.#view?.onOpenLink(link),
		});
		this.#pointer = new PointerInput(area, {
			vt: () => this.#vt,
			shownVt: () => this.#shownVt(),
			screen: this.#screen,
			content,
			input: {
				kind: "act",
				field,
				report: (bytes) => this.#send("report", bytes),
				hover: (bytes) => this.#send("report", bytes),
				// A turn of the wheel is no typed text: nothing is lost with it.
				arrow: (code) => {
					const bytes = this.takesInput ? this.#vt?.encodeKey({ code, key: code }) : undefined;
					if (bytes === undefined) return;
					this.#keyboard.clear();
					this.#size.used();
					this.#send("report", bytes);
				},
			},
			selected: () => this.#hold.selection() !== undefined,
			pans: () => false,
			scrolled: () => {
				this.#hold.release();
				this.#pace.onInteraction(performance.now());
				this.#clearFloodTimers();
				this.#schedule(false);
			},
		});
	}

	/** Connects, loads the engine, and follows the box, the look and the selection. */
	start(): void {
		const { content, area, field } = this.#options;
		this.#paint();
		// The field can still have the text of the last session, which got it.
		this.#keyboard.clear();
		const resize = new ResizeObserver(() => {
			if (!this.#hidden) this.#boxChanged();
		});
		resize.observe(content);
		this.#stops.push(
			() => resize.disconnect(),
			followLook(() => {
				if (this.#hidden) this.#lookStale = true;
				else this.#takeLook();
			}),
		);
		const acted = (event: Event) => {
			if (this.#hidden) return;
			this.#isRepeat = event instanceof KeyboardEvent && event.repeat;
			if (!this.#isRepeat) this.#size.acted();
		};
		const focused = () => {
			if (!this.#hidden) this.#size.focused();
		};
		const blurred = () => {
			if (!this.#hidden) this.#size.blurred();
		};
		const pressed = (event: PointerEvent) => {
			if (this.#hidden) return;
			// Shift+drag goes on from the caret, and from one in the field the browser selects no output.
			if (event.shiftKey && this.#hold.selection() === undefined) getSelection()?.removeAllRanges();
			this.choose();
			this.#size.used();
			this.#wakeDraw();
		};
		const chosen = () => {
			if (!this.#hidden) this.choose();
		};
		this.#view?.onCutOff(this.isCutOff);
		window.addEventListener("pointerdown", acted, true);
		window.addEventListener("keydown", acted, true);
		window.addEventListener("resize", acted);
		window.addEventListener("focus", focused);
		window.addEventListener("blur", blurred);
		area.addEventListener("pointerdown", pressed, true);
		field.addEventListener("focus", chosen);
		const selection = () => {
			if (this.#hidden) return;
			this.#keyboard.caretMoved();
			this.#hold.changed();
			const range = this.#hold.selection();
			const owned = range !== undefined && this.#hold.owns(range);
			if (owned && !sameRange(this.#selectionMark, range)) {
				this.#selectionMark = snapshotRange(range);
				this.#pace.onInteraction(performance.now());
				this.#clearFloodTimers();
				if (this.#copyStatus.kind === "refused") this.#clearCopyState();
				else this.#copyGen += 1;
			} else if (!owned) {
				this.#selectionMark = undefined;
			}
			this.#view?.onSelected(owned && this.#selectedText(range) !== undefined);
		};
		const copy = (event: ClipboardEvent) => {
			if (!this.#hidden && this.#hold.copy(event)) {
				this.#copyGen += 1;
				this.#showCopied();
			}
		};
		const pointerDown = (event: PointerEvent) => {
			if (this.#hidden || event.pointerType === "touch" || event.button !== 0) return;
			if (event.defaultPrevented) {
				// Mouse-tracking program took the pointer: focus the field now so an OSC 52 emitted on release sees focus.
				if (this.#shownVt()?.mouseTracking() === true && !event.shiftKey && !touchScreenNow() && !this.isCutOff) {
					field.focus({ preventScroll: true });
				}
				return;
			}
			this.#selectionGesture = {
				pointerId: event.pointerId,
				startX: event.clientX,
				startY: event.clientY,
				moved: false,
				before: snapshotRange(this.#hold.selection()),
			};
			this.#hold.beginDrag();
		};
		const pointerMove = (event: PointerEvent) => {
			const gesture = this.#selectionGesture;
			if (gesture === undefined || event.pointerId !== gesture.pointerId) return;
			if (!gesture.moved && Math.hypot(event.clientX - gesture.startX, event.clientY - gesture.startY) > DRAG_SLOP) {
				gesture.moved = true;
			}
		};
		const mouseUp = (event: MouseEvent) => {
			const gesture = this.#selectionGesture;
			if (gesture === undefined || event.button !== 0) return;
			this.#selectionGesture = undefined;
			this.#hold.endDrag();
			if (this.#hidden || this.#view?.copyOnSelect() !== true) return;
			const moved =
				gesture.moved || Math.hypot(event.clientX - gesture.startX, event.clientY - gesture.startY) > DRAG_SLOP;
			const isMultiClick = event.detail >= 2;
			const range = this.#hold.selection();
			if (range === undefined || !this.#hold.owns(range)) return;
			if (!moved && !isMultiClick && !(event.shiftKey && !sameRange(gesture.before, range))) return;
			if (!isMultiClick && sameRange(gesture.before, range)) return;
			const text = this.#hold.text(range);
			if (text === undefined || text.trim() === "") return;
			this.#selectionMark = snapshotRange(range);
			this.#writeClipboard(text, true);
		};
		const cancelSelection = () => {
			if (this.#selectionGesture === undefined) return;
			this.#selectionGesture = undefined;
			this.#hold.endDrag();
		};
		// Selecting output takes the focus from the field: the next key copies, or brings the focus back and is typed.
		const key = (event: KeyboardEvent) => {
			if (this.#hidden) return;
			const focused = document.activeElement;
			const atOwner =
				this.#owner !== null && (focused === this.#owner || focused === this.#owner.closest("[data-pane-body]"));
			if (focused === null || (focused !== document.body && !atOwner)) return;
			if (event.metaKey || MODIFIERS.has(event.key)) return;
			if (event.ctrlKey && (event.key === "Insert" || (event.shiftKey && event.code === "KeyC"))) {
				if (this.#clipboardKey(event)) event.preventDefault();
				return;
			}
			if (this.#owner !== null || this.isCutOff) return;
			field.focus({ preventScroll: true });
			if (!field.dispatchEvent(new KeyboardEvent("keydown", event))) event.preventDefault();
		};
		document.addEventListener("selectionchange", selection);
		document.addEventListener("keydown", key);
		document.addEventListener("copy", copy);
		area.addEventListener("pointerdown", pointerDown);
		window.addEventListener("pointermove", pointerMove);
		window.addEventListener("mouseup", mouseUp);
		window.addEventListener("pointercancel", cancelSelection);
		window.addEventListener("blur", cancelSelection);
		this.#stops.push(() => {
			window.removeEventListener("pointerdown", acted, true);
			window.removeEventListener("keydown", acted, true);
			window.removeEventListener("resize", acted);
			window.removeEventListener("focus", focused);
			window.removeEventListener("blur", blurred);
			area.removeEventListener("pointerdown", pressed, true);
			field.removeEventListener("focus", chosen);
			document.removeEventListener("selectionchange", selection);
			document.removeEventListener("keydown", key);
			document.removeEventListener("copy", copy);
			area.removeEventListener("pointerdown", pointerDown);
			window.removeEventListener("pointermove", pointerMove);
			window.removeEventListener("mouseup", mouseUp);
			window.removeEventListener("pointercancel", cancelSelection);
			window.removeEventListener("blur", cancelSelection);
		});
		ghosttyOf(window).then(
			(ghostty) => {
				if (this.#stopped) return;
				this.#ghostty = ghostty;
				this.#pump.resume();
			},
			(error: unknown) => {
				if (this.#stopped) return;
				this.#link.stop();
				this.#stand({ kind: "failed", error });
			},
		);
		const mountedAt = performance.now();
		// Measure and connect after parent layout effects settle (e.g. a column covered by a half-screen panel).
		queueMicrotask(() => {
			// Not hidden: only a terminal that was live is kept.
			if (this.#stopped) return;
			const font = fontOnItsWay(content);
			this.#awaitsFont = font !== undefined;
			this.#settled = true;
			if (this.#hasBox) {
				wayTo(this.#options.address, undefined, mountedAt);
				const cells = this.#measured();
				if (this.#sizeCounts) this.#size.initial(cells);
			}
			this.#connect();
			if (font === undefined) return;
			// It attaches without a size meanwhile. A font that comes after the limit is a change of the look.
			const late = new Promise<void>((resolve) => setTimeout(resolve, FONT_MS));
			void Promise.race([font, late]).then(() => {
				this.#awaitsFont = false;
				// A hidden one measures when it shows again.
				if (!this.#stopped && !this.#hidden) this.#boxChanged();
			});
		});
	}

	/** Leaves the page while staying live: takes no input, claims no size, and draws nothing until `show`. */
	hide(): void {
		this.#hidden = true;
		this.#settled = false;
		this.#isMeasured = false;
		this.#showEpoch += 1;
		this.#selectionGesture = undefined;
		this.#selectionMark = undefined;
		this.#clearCopyOnDetach();
		this.#links.hide();
		this.#view = undefined;
		if (this.#restoring === "return") {
			this.#restoring = false;
			if (this.#linked && this.#link.live && !FINAL.has(this.#standing)) {
				this.#standing = "live";
				this.#standingState = { kind: "live" };
				this.#options.area.toggleAttribute("data-old", false);
			}
		}
		const { field } = this.#options;
		if (document.activeElement === field) field.blur();
		this.#keyboard.clear();
		this.#pointer.reset();
		this.#hold.release();
		this.#size.covered();
		this.#clearFloodTimers();
		this.#pace.reset();
		this.#lastOutputReceivedAt = Number.NEGATIVE_INFINITY;
		this.#pendingOutputDraw = false;
		this.#pendingEchoKey = undefined;
		cancelAnimationFrame(this.#frame);
		this.#frame = 0;
		this.#pump.hide();
	}

	/**
	 * Enters the page again with `view`: checks start, parses up to the return mark until 50 ms pass (finishing in normal
	 * frames as `connecting` if more remains), draws before paint when live, and claims size once the mark and parent
	 * layout settle. Returns `false` when the link is no longer fresh or the session cannot be resumed.
	 */
	show(view: TerminalViewSink, expected?: number): boolean {
		if (this.#stopped) return false;
		if (expected !== undefined) this.#expected = expected;
		if (!this.#matchesStart(this.#created)) {
			this.#mismatch();
			return false;
		}
		if (!this.isLive) return false;
		const mountedAt = performance.now();
		this.#view = view;
		// Parse up to what was queued at return for at most RETURN_BUDGET_MS; larger backlogs finish in normal frames.
		this.#pump.show();
		if (this.#stopped || !this.#linked || !this.#link.live || FINAL.has(this.#standing)) return false;
		this.#hidden = false;
		this.#settled = false;
		const epoch = ++this.#showEpoch;
		this.#keyboard.clear();
		this.#links.show();
		this.#selectionMark = undefined;
		this.#clearCopyState();
		if (this.#lookStale) this.#takeLook();
		if (this.#pump.marked) {
			this.#restoring = "return";
			this.#stand({ kind: "connecting" });
		} else {
			if (this.#restoring !== false) {
				this.#restoring = false;
				this.#stand({ kind: "live" });
			}
			if (this.#dirty || this.#full) this.#draw();
		}
		queueMicrotask(() => {
			if (this.#stopped || this.#hidden || this.#showEpoch !== epoch) return;
			this.#settled = true;
			if (!this.#hasBox) {
				this.#size.covered();
				return;
			}
			wayTo(this.#options.address, "known", mountedAt);
			if (this.#vt !== undefined) gotSize(this.#options.address, this.#vt);
			this.#size.acted();
			if (this.#restoring !== false) return;
			this.#boxChanged();
			if (this.#dirty || this.#full) this.#draw();
			if (this.#standing === "live") drawnLive(this.#options.address, this.#options.field, "layout");
		});
		return true;
	}

	/** Detaches and lets go of everything it holds. */
	stop(): void {
		const { address } = this.#options;
		const isLive = this.#standing === "live" || this.#restoring === "return";
		this.#stopped = true;
		this.#selectionGesture = undefined;
		this.#selectionMark = undefined;
		this.#clearCopyOnDetach();
		this.#view = undefined;
		if (isLive && this.#waiting.length > 0) leaving.set(address, Promise.resolve(false));
		else if (isLive && this.#mayMiss) leaving.set(address, this.#link.leave());
		this.#link.stop();
		this.#cancel.abort();
		this.#pump.stop();
		this.#keyboard.stop();
		this.#links.stop();
		this.#pointer.stop();
		this.#hold.stop();
		this.#size.stop();
		this.#osc52.reset();
		this.#clearFloodTimers();
		this.#pace.reset();
		this.#lastOutputReceivedAt = Number.NEGATIVE_INFINITY;
		this.#pendingOutputDraw = false;
		this.#pendingEchoKey = undefined;
		this.#nextOutputBeforeInput = false;
		for (const stop of this.#stops) stop();
		clearTimeout(this.#ack);
		cancelAnimationFrame(this.#frame);
		this.#vt?.free();
		this.#vt = undefined;
		this.#screen.clear();
	}

	/** How the terminal stands now. */
	get standing(): Standing {
		return this.#standingState;
	}

	/** The last title reported by hc. */
	get title(): string {
		return this.#title;
	}

	/** When hc started this terminal (`created_ms`), if told. */
	get created(): number | undefined {
		return this.#created;
	}

	/** Whether this session is live and its socket still has fresh server beats. */
	get isLive(): boolean {
		return !this.#stopped && this.#standing === "live" && this.#link.live;
	}

	/** Whether this session can be parked while hidden: live, or finishing a return on a still-live link. */
	get canKeep(): boolean {
		return (
			!this.#stopped &&
			this.#linked &&
			this.#link.live &&
			(this.#standing === "live" || this.#restoring === "return")
		);
	}

	/** Whether an upload or clipboard read is waiting for its place in typed input. */
	get isBusy(): boolean {
		return this.#waiting.length > 0;
	}

	/** Whether the field is under a finger for the browser's Paste menu. */
	get menu(): boolean {
		return this.#pointer.menu;
	}

	/** A key from the key row. */
	key(input: KeyInput): void {
		this.#keyboard.key(input);
	}

	/** Whether the terminal takes input now. */
	get takesInput(): boolean {
		return (
			!this.#hidden &&
			this.#standing === "live" &&
			this.#restoring === false &&
			!this.#pump.marked &&
			this.#link.live &&
			!this.isCutOff &&
			this.#shown > 0 &&
			this.#shown === this.#number &&
			this.#matchesStart(this.#created)
		);
	}

	/** Whether input may be missing since the person chose the terminal. */
	get isCutOff(): boolean {
		return cutOff.has(this.#options.address);
	}

	/** Something that the person typed, pasted or dropped may be missing: nothing after it may arrive without it. */
	inputLost(): undefined {
		if (this.#stopped) return;
		this.#waiting = [];
		this.#cancel.abort();
		this.#cancel = new AbortController();
		// No input comes after the end of the program.
		if (this.isCutOff || FINAL.has(this.#standing)) return;
		const { address, field } = this.#options;
		cutOff.add(address);
		typedAt.delete(address);
		this.#view?.onCutOff(true);
		// Only a press or a move of the person brings the focus back, and with it the input.
		field.blur();
		field.dispatchEvent(new Event(CUT_OFF, { bubbles: true }));
	}

	/** The person chose the terminal by a press or a move: it takes input again. */
	choose(): void {
		if (cutOff.delete(this.#options.address)) this.#view?.onCutOff(false);
		if (!this.#dropped) return;
		this.#dropped = false;
		this.#link.tell({ type: "chosen" });
	}

	/**
	 * The place of a text that comes later, among what the person types. A loss of the link, the end of the session and the
	 * person cancel it (`inputLost`). `undefined`: the terminal takes no input now, so the text is lost.
	 */
	reserve(): UnderWay | undefined {
		if (!this.takesInput) return this.inputLost();
		const place: { bytes: Uint8Array | undefined } = { bytes: undefined };
		this.#waiting.push(place);
		const { signal } = this.#cancel;
		const type = (text: string) => {
			if (signal.aborted) return false;
			place.bytes = this.#vt!.encodePaste(text);
			this.#keyboard.clear();
			while (this.#waiting[0]?.bytes !== undefined) this.#typeNow(this.#waiting.shift()!.bytes!);
			return !signal.aborted;
		};
		const typePart = (text: string) => {
			if (signal.aborted) return false;
			this.#waiting.length = this.#waiting.indexOf(place) + 1;
			const isTyped = text !== "" && type(text) && this.#waiting.length === 0;
			this.inputLost();
			return isTyped;
		};
		return { cancelled: signal, type, typePart };
	}

	/** Tells no link any more. */
	clearLink(): void {
		this.#links.clear();
	}

	/** Copies the selected output. */
	copy(): void {
		const range = this.#hold.selection();
		const text = this.#selectedText(range);
		if (text === undefined) return;
		this.#selectionMark = snapshotRange(range);
		this.#writeClipboard(text, true);
	}

	/** Copies the current selection if any, else the refused text, inside this button press. */
	retryCopy(): void {
		const range = this.#hold.selection();
		const selected = this.#selectedText(range);
		const text = selected ?? (this.#copyStatus.kind === "refused" ? this.#copyStatus.text : undefined);
		if (text === undefined) return;
		if (selected !== undefined) this.#selectionMark = snapshotRange(range);
		this.#writeClipboard(text, true, true);
	}

	/** Dismisses the copy status notice and drops any pending clipboard text. */
	clearCopyStatus(): void {
		this.#clearCopyState();
	}

	/** Leaves the browser's own clipboard keys to the browser: Shift+Insert pastes. Ctrl+Insert copies output. */
	#clipboardKey(event: KeyboardEvent): boolean {
		if (event.key === "Insert" && event.shiftKey && !event.ctrlKey) return true;
		const copies = event.ctrlKey && (event.key === "Insert" || (event.shiftKey && event.code === "KeyC"));
		if (!copies || this.#hold.selection() === undefined) return false;
		this.copy();
		return true;
	}

	/** Connects, once it is known whether the input of the last session arrived. */
	#connect(): void {
		const { address } = this.#options;
		reached("connects", address);
		const left = leaving.get(address);
		if (left === undefined) {
			this.#link.start();
			return;
		}
		void left.then((isWhole) => {
			if (this.#stopped) return;
			leaving.delete(address);
			if (!isWhole) this.inputLost();
			this.#link.start();
		});
	}

	#hello(link: OpenLink): void {
		// The new socket takes input.
		this.#dropped = false;
		// What the last socket sent is stale, and this one numbers its screens anew.
		this.#pump.drop();
		this.#nextOutputBeforeInput = false;
		this.#number = 0;
		this.#shown = 0;
		reached("open", this.#options.address);
		const action = actionOf(this.#options.address);
		const box = this.#size.wanted;
		this.#link.tell({
			type: "hello",
			...(link === "spare" ? { address: this.#options.address } : {}),
			box,
			display: this.#display!,
			...(action === undefined ? {} : { action }),
		});
	}

	#connection(state: ConnectionState): void {
		// The end of the session is no loss (`stop`).
		if (state === "connected" || this.#stopped) return;
		const wasReturn = this.#restoring === "return";
		this.#linked = false;
		this.#restoring = false;
		// It connects at the start too: a loss, or an attempt that failed, tells that it waits.
		if (state === "waiting") this.#lost();
		// The first attempt is no loss.
		if (this.#standing === "live" || this.#standing === "link-lost" || wasReturn || state === "waiting")
			this.#stand({ kind: "page-lost" });
	}

	/** The link is over, the one of the page or the one of Pi. */
	#lost(): void {
		if (this.#mayMiss || this.#waiting.length > 0) this.inputLost();
	}

	/**
	 * Whether typed input can be lost with a link that is lost now: the server knew of some without a proof, or it is too
	 * fresh for the server to know. A page that slept hears of a loss long after it: then the time counts at which it would
	 * have heard of it awake.
	 */
	get #mayMiss(): boolean {
		if (!this.#link.isWhole) return true;
		const typed = typedAt.get(this.#options.address) ?? Number.NEGATIVE_INFINITY;
		return Math.min(performance.now(), this.#link.heard + LOST_MS) - typed < FRESH_MS;
	}

	get #owner(): Element | null {
		return ownerOf(this.#options.field);
	}

	#stand(standing: Standing): void {
		// The end of the program, of the right and of the engine stay: the socket's close after them says nothing new.
		if (FINAL.has(this.#standing)) return;
		this.#standing = standing.kind;
		this.#standingState = standing;
		this.#options.area.toggleAttribute("data-old", standing.kind !== "live");
		if (this.#hidden && standing.kind !== "live") this.#options.onHiddenLeave(this.#options.address, this);
		else this.#view?.onStanding(standing);
	}

	#message(message: SessionMessage): void {
		switch (message.type) {
			case "screen": {
				const known = this.#created ?? this.#expected;
				if (known !== undefined && message.created !== undefined && message.created !== known) {
					this.#mismatch();
					return;
				}
				if (
					known !== undefined &&
					message.created === undefined &&
					(this.#created !== undefined || this.#standing === "link-lost" || this.#standing === "page-lost")
				)
					this.inputLost();
				// What the last link sent and was not parsed is stale, and its bytes are no credit for this one.
				this.#pump.drop();
				this.#nextOutputBeforeInput = false;
				this.#drawn = 0;
				this.#restoring = false;
				this.#number = message.screen;
				this.#created = message.created ?? this.#created;
				if (!this.#hidden) {
					reached("screen", this.#options.address);
					gotSize(this.#options.address, message);
				}
				this.#linked = true;
				this.#blocked = false;
				this.#pump.push({ kind: "snapshot", cols: message.cols, rows: message.rows, bytes: new Uint8Array(0) });
				return;
			}
			case "size":
				this.#pump.push({ kind: "size", cols: message.cols, rows: message.rows });
				return;
			case "title":
				this.#title = message.title;
				this.#view?.onTitle(message.title);
				return;
			case "status":
				this.#blocked = message.blocked;
				if (message.blocked) {
					this.#pump.flush();
					this.#wakeDraw();
				}
				return;
			case "before-input":
				this.#nextOutputBeforeInput = true;
				return;
			case "times":
				if (!this.#hidden) gotServer(this.#options.address, message.action, message.server);
				return;
			case "dropped":
				this.#dropped = true;
				this.inputLost();
				return;
			case "lost":
				this.#linked = false;
				this.#restoring = false;
				this.#nextOutputBeforeInput = false;
				if (!message.isWhole) {
					this.#dropped = true;
					this.inputLost();
				}
				this.#lost();
				this.#stand({ kind: "link-lost", why: message.why });
				return;
			case "ended":
				this.#restoring = false;
				this.#stand({ kind: "ended", exitCode: message.exitCode });
				if (!this.#hidden) {
					this.#clearFloodTimers();
					if (this.#dirty && !this.#hold.held) this.#draw("layout");
				}
				return;
			case "gone":
				this.#restoring = false;
				this.#stand({ kind: "gone" });
				return;
		}
	}

	/** Whether a screen started at `actual` conflicts with neither the expected nor the previously seen start. */
	#matchesStart(actual: number | undefined): boolean {
		const known = this.#expected ?? this.#created;
		return known === undefined || actual === undefined || actual === known;
	}

	/** Another terminal took this address: stop input, drop pending text, inform the pane owner, and end as `gone`. */
	#mismatch(): void {
		this.#linked = false;
		this.#restoring = false;
		this.#pump.drop();
		this.#drawn = 0;
		this.#waiting = [];
		this.#cancel.abort();
		this.#cancel = new AbortController();
		this.#link.stop();
		const { field } = this.#options;
		if (document.activeElement === field) field.blur();
		field.dispatchEvent(new Event(CUT_OFF, { bubbles: true }));
		this.#stand({ kind: "gone" });
	}

	#finishRestore(): void {
		const restoring = this.#restoring;
		this.#restoring = false;
		if (this.#linked && !this.#link.live) {
			this.#link.drop();
			if (this.#linked) {
				this.#linked = false;
				this.#lost();
				this.#stand({ kind: "page-lost" });
			}
			return;
		}
		if (this.#linked) this.#stand({ kind: "live" });
		this.#showScale();
		if (restoring === "attach") {
			if (this.#sizeCounts && this.#hasBox) this.#size.initial(this.#measured());
			this.#size.attached();
		} else if (restoring === "return" && this.#settled) {
			this.#size.acted();
			this.#boxChanged();
		}
	}

	#apply(applied: Applied): void {
		switch (applied.kind) {
			case "reset":
				this.#vt?.free();
				this.#vt = this.#ghostty!.terminal({
					cols: applied.cols,
					rows: applied.rows,
					scrollback: SCROLLBACK,
					colors: colorsOf(this.#palette),
				});
				this.#osc52.reset();
				this.#clearFloodTimers();
				this.#pace.reset();
				this.#lastOutputReceivedAt = Number.NEGATIVE_INFINITY;
				this.#pendingOutputDraw = false;
				this.#pendingEchoKey = undefined;
				this.#selectionGesture = undefined;
				this.#selectionMark = undefined;
				if (this.#copyStatus.kind === "refused") this.#clearCopyState();
				this.#reported = undefined;
				this.#pointer.reset();
				this.#links.reset();
				this.#hold.release();
				this.#full = true;
				this.#dirty = true;
				return;
			case "restored":
				this.#shown = this.#number;
				this.#restoring = "attach";
				this.#pump.mark();
				return;
			case "size":
				this.#vt?.resize(applied.cols, applied.rows, this.#screen.cell.width, this.#screen.cell.height);
				this.#full = true;
				this.#dirty = true;
				this.#showScale();
				this.#size.told(applied);
				return;
			case "bytes":
				this.#vt?.write(applied.bytes);
				if (applied.bytes.length > 0) {
					this.#dirty = true;
					const replaying =
						this.#hidden || this.#standing !== "live" || this.#restoring !== false || this.#pump.marked;
					if (!replaying && applied.echoKey !== undefined) this.#pendingEchoKey = applied.echoKey;
					const gate: OutputGate = replaying ? "replay" : (applied.gate ?? "allowed");
					this.#osc52.feed(applied.bytes, gate, (event) => this.#onOsc52(event));
				}
				return;
		}
	}

	/** The page's look may be another one: takes its colours, its cell, and the size in this cell. */
	#takeLook(): void {
		this.#lookStale = false;
		this.#palette = paletteOf(this.#options.content);
		this.#paint();
		this.#boxChanged();
	}

	/** Paints the terminal in the page's look, and tells hc when that is another one. */
	#paint(): void {
		const { area } = this.#options;
		area.style.setProperty("--term-fg", hex(this.#palette.foreground));
		area.style.setProperty("--term-bg", hex(this.#palette.background));
		area.style.setProperty("--term-selection", hex(this.#palette.selection));
		this.#vt?.setColors(colorsOf(this.#palette));
		const { width, height } = this.#screen.cell;
		const before = this.#display;
		this.#display = {
			fg: hex(this.#palette.foreground),
			bg: hex(this.#palette.background),
			cell: { width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) },
		};
		if (before !== undefined && !sameDisplay(before, this.#display))
			this.#link.tell({ type: "display", display: this.#display });
		this.#schedule(true);
	}

	/** Typed input. It waits for what the person pasted or dropped before it and is under way. */
	#type(bytes: Uint8Array): void {
		if (this.#hidden) return;
		if (!this.takesInput) this.inputLost();
		else if (this.#waiting.length > 0) this.#waiting.push({ bytes });
		else this.#typeNow(bytes);
	}

	/** Sends typed input: the screen goes back to the bottom, as a terminal's does. */
	#typeNow(bytes: Uint8Array): void {
		if (!this.#isRepeat) this.#size.used();
		this.#pointer.stopFling();
		this.#hold.release();
		this.#vt?.scroll("bottom");
		const now = performance.now();
		if (bytes.length === 1 && bytes[0] === 0x0d) this.#pace.onEnter(now);
		else this.#pace.onInteraction(now);
		this.#clearFloodTimers();
		// Send input before any DOM redraw so a deferred flood draw never delays outbound keys.
		if (this.#send("typed", bytes)) {
			typedAt.set(this.#options.address, performance.now());
			typed(this.#options.address);
		} else this.inputLost();
		this.#schedule(false);
	}

	/** Whether it was sent. */
	#send(kind: InputKind, bytes: Uint8Array): boolean {
		return this.takesInput && this.#link.input(kind, this.#shown, bytes);
	}

	/**
	 * Whether a size report is right now. It is input: only for the terminal whose screen was checked and is drawn whole,
	 * and only with the measurement of the view that shows.
	 */
	get #reportCounts(): boolean {
		return (
			this.#linked &&
			this.#shown > 0 &&
			this.#shown === this.#number &&
			this.#restoring === false &&
			this.#isMeasured
		);
	}

	/** Tells a program with mode 2048 each new size inside its input: such a program (Neovim) looks at no signal. */
	#reportSize(): void {
		const vt = this.#vt;
		if (vt === undefined) return;
		if (!vt.mode(2048)) {
			// Also while no report counts: the next program that turns the mode on knows no size yet.
			this.#reported = undefined;
			return;
		}
		if (!this.#reportCounts) return;
		const { cell } = this.#display!;
		const report = `\x1b[48;${vt.rows};${vt.cols};${vt.rows * cell.height};${vt.cols * cell.width}t`;
		if (report === this.#reported) return;
		this.#link.tell({ type: "size-report", screen: this.#shown, report });
		this.#reported = report;
	}

	#acknowledge(bytes: number): void {
		this.#drawn += bytes;
		const wait = this.#hidden ? HIDDEN_ACK_MS : ACK_MS;
		if (this.#drawn >= ACK_BYTES) this.#flush();
		else if (this.#drawn > 0) this.#ack ??= setTimeout(() => this.#flush(), wait);
	}

	#flush(): void {
		clearTimeout(this.#ack);
		this.#ack = undefined;
		if (this.#drawn > 0) this.#link.tell({ type: "ack", screen: this.#number, bytes: this.#drawn });
		this.#drawn = 0;
	}

	/** The cells that fit the box now. Takes the cell of the font that is there, and tells hc a new one. */
	#measured(): Cells {
		const before = this.#screen.cell;
		this.#screen.measure();
		if (this.#screen.cell !== before) this.#paint();
		this.#isMeasured = this.#sizeCounts;
		return this.#screen.size();
	}

	/** Whether the terminal shows. Another view or page can cover it in a page with several terminals. */
	get #hasBox(): boolean {
		const { content } = this.#options;
		return content.clientWidth > 0 && content.clientHeight > 0;
	}

	/** Whether a size in cells is right now: the page around the box has settled, and the font is there or too late. */
	get #sizeCounts(): boolean {
		return this.#settled && !this.#awaitsFont;
	}

	#boxChanged(): void {
		if (!this.#sizeCounts || this.#restoring === "return") return;
		if (!this.#hasBox) {
			this.#isMeasured = false;
			this.#size.covered();
			return;
		}
		const cells = this.#measured();
		// It holds the cell too. Before the new size: until hc answers, the terminal has its old columns and rows.
		this.#reportSize();
		this.#size.resized(cells);
		this.#showScale();
	}

	#showScale(): void {
		const vt = this.#vt;
		if (!this.#hidden && vt !== undefined && this.#screen.scaleTo(vt.cols, vt.rows)) this.#schedule(false);
	}

	#schedule(all: boolean): void {
		if (all) this.#full = true;
		this.#dirty = true;
		if (this.#hidden || this.#frame !== 0) return;
		this.#frame = requestAnimationFrame(() => {
			this.#frame = 0;
			this.#draw("frame");
		});
	}

	/**
	 * Parser state matching the rows on screen: draws waiting output first unless a selection holds the rows, and returns
	 * `undefined` when newer output sits undrawn behind a held selection.
	 */
	#shownVt(): VtTerminal | undefined {
		if (this.#vt === undefined) return undefined;
		if (this.#dirty && !this.#hidden) {
			if (this.#hold.held) return undefined;
			this.#draw("layout");
		}
		return this.#vt;
	}

	/** Draws what changed; nothing while a selection holds the rows or the terminal is hidden. */
	#draw(origin: ParseOrigin = "layout", returned = false): void {
		const vt = this.#vt;
		if (vt === undefined || this.#hold.held || this.#hidden) return;
		cancelAnimationFrame(this.#frame);
		this.#frame = 0;
		this.#clearFloodTimers();
		const all = this.#full;
		this.#full = false;
		this.#dirty = false;
		this.#pace.onDraw(performance.now());
		const { address, field } = this.#options;
		this.#screen.draw(vt.frame(all), vt, (left, top) => {
			// An input method's popup appears where the text goes.
			if (!this.#pointer.menu) field.style.transform = `translate(${left}px, ${top}px)`;
		});
		this.#links.drawn();
		const hadOutput = this.#pendingOutputDraw;
		const echoKey = this.#pendingEchoKey;
		this.#pendingOutputDraw = false;
		this.#pendingEchoKey = undefined;
		if (echoKey !== undefined && this.#restoring === false) drew(address, echoKey, origin);
		if (this.#standing === "live" && !this.#pump.marked && (hadOutput || returned)) drawnLive(address, field, origin);
	}

	/** Defers DOM drawing during a sustained idle flood: refreshes on the cadence timer or once output goes quiet. */
	#scheduleFloodDraw(now: number): void {
		if (this.#floodTimer === undefined) {
			this.#floodTimer = setTimeout(() => {
				this.#floodTimer = undefined;
				if (!this.#stopped && !this.#hidden && this.#dirty) this.#draw("layout");
			}, this.#pace.cadenceDelay(now));
		}
		const quietAt = Number.isFinite(this.#lastOutputReceivedAt) ? this.#lastOutputReceivedAt : now;
		this.#scheduleSettle(Math.max(0, quietAt + FLOOD_SETTLE_MS - now));
	}

	#scheduleSettle(delay: number): void {
		clearTimeout(this.#settleTimer);
		this.#settleTimer = setTimeout(() => {
			this.#settleTimer = undefined;
			if (this.#stopped || this.#hidden || !this.#dirty) return;
			const left = Number.isFinite(this.#lastOutputReceivedAt)
				? this.#lastOutputReceivedAt + FLOOD_SETTLE_MS - performance.now()
				: 0;
			if (left > 0) {
				this.#scheduleSettle(left);
				return;
			}
			if (!this.#pump.pending) this.#draw("layout");
		}, delay);
	}

	/** Restores full-speed drawing immediately on user interaction or a blocked agent prompt. */
	#wakeDraw(): void {
		this.#pace.onInteraction(performance.now());
		this.#clearFloodTimers();
		if (this.#dirty && !this.#hidden && !this.#hold.held) this.#draw("layout");
	}

	#clearFloodTimers(): void {
		clearTimeout(this.#floodTimer);
		this.#floodTimer = undefined;
		clearTimeout(this.#settleTimer);
		this.#settleTimer = undefined;
	}

	/** Eligibility of output bytes for OSC 52 clipboard writes at the moment they arrive from the socket. */
	#outputGate(): OutputGate {
		if (this.#hidden || this.#standing !== "live" || this.#restoring !== false || this.#pump.marked) return "replay";
		if (document.visibilityState !== "visible") return "hidden";
		if (!this.#hasFocus()) return "unfocused";
		return "allowed";
	}

	/** Non-empty text of the current selection owned by this terminal, if any. */
	#selectedText(range: Range | undefined = this.#hold.selection()): string | undefined {
		if (range === undefined || !this.#hold.owns(range)) return undefined;
		const text = this.#hold.text(range);
		return text === undefined || text === "" ? undefined : text;
	}

	/** Handles a live OSC 52 event: rechecks visibility and focus directly before writing to the clipboard. */
	#onOsc52(event: Osc52Event): void {
		if (event.kind === "blocked") {
			if (event.why === "hidden" || document.visibilityState !== "visible") this.#showCopyBlocked("hidden");
			else if (event.why === "unfocused" || !this.#hasFocus()) this.#showCopyBlocked("unfocused");
			else this.#showCopyBlocked("large");
			return;
		}
		if (document.visibilityState !== "visible") {
			this.#showCopyBlocked("hidden");
			return;
		}
		if (!this.#hasFocus()) {
			this.#showCopyBlocked("unfocused");
			return;
		}
		this.#writeClipboard(event.text, false);
	}

	/** Whether this terminal owns keyboard focus in a focused browser window. */
	#hasFocus(): boolean {
		if (!document.hasFocus()) return false;
		const active = document.activeElement;
		if (active === null) return false;
		if (this.#options.area.contains(active)) return true;
		return this.#owner !== null && active === this.#owner;
	}

	/** Writes `text` to the clipboard; on browser refusal keeps `text` together with its notice for one Copy press. */
	#writeClipboard(text: string, inUserEvent: boolean, allowFallback = false): void {
		const gen = ++this.#copyGen;
		if (!allowFallback && this.#copyStatus.kind === "refused") {
			clearTimeout(this.#copyTimer);
			this.#copyTimer = undefined;
			this.#setCopyStatus(COPY_NONE);
		}
		const clipboard = navigator.clipboard;
		if (clipboard?.writeText !== undefined) {
			void clipboard.writeText(text).then(
				() => {
					if (this.#staleCopy(gen)) return;
					this.#showCopied();
				},
				() => {
					if (this.#staleCopy(gen)) return;
					if (allowFallback && inUserEvent && execCommandCopy(text)) {
						this.#showCopied();
						return;
					}
					this.#showCopyRefused(text);
				},
			);
			return;
		}
		if (inUserEvent && execCommandCopy(text)) {
			this.#showCopied();
			return;
		}
		this.#showCopyRefused(text);
	}

	#staleCopy(gen: number): boolean {
		return this.#stopped || this.#hidden || gen !== this.#copyGen;
	}

	#showCopied(): void {
		clearTimeout(this.#copyTimer);
		this.#setCopyStatus(COPY_COPIED);
		this.#copyTimer = setTimeout(() => {
			this.#copyTimer = undefined;
			if (!this.#stopped && !this.#hidden && this.#copyStatus.kind === "copied") this.#setCopyStatus(COPY_NONE);
		}, COPIED_MS);
	}

	#showCopyRefused(text: string): void {
		clearTimeout(this.#copyTimer);
		this.#copyTimer = undefined;
		this.#setCopyStatus({ kind: "refused", text });
	}

	#showCopyBlocked(why: "unfocused" | "hidden" | "large"): void {
		this.#copyGen += 1;
		clearTimeout(this.#copyTimer);
		this.#setCopyStatus({ kind: "blocked", why });
		this.#copyTimer = setTimeout(() => {
			this.#copyTimer = undefined;
			if (!this.#stopped && !this.#hidden && this.#copyStatus.kind === "blocked") this.#setCopyStatus(COPY_NONE);
		}, BLOCKED_MS);
	}

	#clearCopyOnDetach(): void {
		const keepHidden =
			this.#copyStatus.kind === "blocked" &&
			this.#copyStatus.why === "hidden" &&
			document.visibilityState !== "visible";
		this.#clearCopyState(!keepHidden);
	}

	#clearCopyState(notify = true): void {
		this.#copyGen += 1;
		clearTimeout(this.#copyTimer);
		this.#copyTimer = undefined;
		if (this.#copyStatus.kind !== "none") {
			this.#copyStatus = COPY_NONE;
			if (notify) this.#view?.onCopyStatus(COPY_NONE);
		}
	}

	#setCopyStatus(status: CopyStatus): void {
		this.#copyStatus = status;
		this.#view?.onCopyStatus(status);
	}
}

const NO_MODIFIERS: StickyModifiers = { ctrl: false, alt: false };

const HIDDEN_RUN: Action["overlap"] = async () => ({ kind: "failed", error: "hidden" });

const FINAL: ReadonlySet<Standing["kind"]> = new Set(["ended", "gone", "refused", "failed"]);

/** Keys that only modify others. */
const MODIFIERS: ReadonlySet<string> = new Set(["Shift", "Control", "Alt", "Meta", "CapsLock", "AltGraph"]);

/** Ends when the font of `element` is there, or when it is sure that it does not come; `undefined`: it is there now. */
function fontOnItsWay(element: HTMLElement): Promise<void> | undefined {
	const font = fontOf(element);
	if (document.fonts.check(font)) return undefined;
	const over = () => {};
	return document.fonts.load(font).then(over, over);
}

/** `palette` as the engine's colours. */
function colorsOf({ foreground, background, cursor, ansi }: TerminalPalette): Colors {
	return { foreground, background, cursor, palette: ansi };
}

/** 0xRRGGBB as CSS. */
function hex(color: number): string {
	return `#${color.toString(16).padStart(6, "0")}`;
}

function snapshotRange(range: Range | undefined): RangeMark | undefined {
	if (range === undefined) return undefined;
	return {
		startContainer: range.startContainer,
		startOffset: range.startOffset,
		endContainer: range.endContainer,
		endOffset: range.endOffset,
	};
}

function sameRange(mark: RangeMark | undefined, range: Range): boolean {
	return (
		mark !== undefined &&
		mark.startContainer === range.startContainer &&
		mark.startOffset === range.startOffset &&
		mark.endContainer === range.endContainer &&
		mark.endOffset === range.endOffset
	);
}

/**
 * Copies `text` via a one-shot capture `copy` listener and `execCommand("copy")`, falling back to a temporary off-screen
 * textarea when no DOM selection is active (e.g. retrying a refused OSC 52 write). Returns whether the browser wrote it.
 */
function execCommandCopy(text: string): boolean {
	if (typeof document.execCommand !== "function") return false;
	let wrote = false;
	const onCopy = (event: ClipboardEvent) => {
		if (event.clipboardData === null) return;
		event.preventDefault();
		event.stopImmediatePropagation();
		event.clipboardData.setData("text/plain", text);
		wrote = true;
	};
	document.addEventListener("copy", onCopy, true);
	try {
		if (document.execCommand("copy") && wrote) return true;
		const prev = document.activeElement;
		const box = document.createElement("textarea");
		box.value = text;
		box.setAttribute("readonly", "");
		box.style.cssText = "position:fixed;inset-block-start:0;inset-inline-start:0;opacity:0;pointer-events:none;";
		document.body.append(box);
		try {
			box.select();
			return document.execCommand("copy") && wrote;
		} finally {
			box.remove();
			if (prev instanceof HTMLElement && prev.isConnected) prev.focus({ preventScroll: true });
		}
	} finally {
		document.removeEventListener("copy", onCopy, true);
	}
}
