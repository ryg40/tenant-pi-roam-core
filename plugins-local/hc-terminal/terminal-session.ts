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
import type { Colors, Ghostty, KeyInput, VtTerminal } from "./engine/ghostty.ts";
import { ghosttyOf } from "./engine/ghostty-module.ts";
import { KeyboardInput } from "./engine/keyboard-input.ts";
import { type Applied, OutputPump } from "./engine/output-pump.ts";
import { PointerInput } from "./engine/pointer-input.ts";
import { Screen } from "./engine/screen.ts";
import { SelectionHold } from "./engine/selection-hold.ts";
import { type TerminalPalette, terminalPalette } from "./engine/terminal-palette.ts";
import { pageColorsOf, watchTheme } from "./engine/terminal-theme.ts";
import type { StickyModifiers } from "./engine/typed-change.ts";
import { touchScreenNow } from "./key-row.tsx";
import { lastUse } from "./last-use.ts";
import { type Link, Links, type ShownLink } from "./links.ts";
import type { FoundFile, LostWhy } from "./own.ts";
import { PageLink, type SessionMessage } from "./page-link.ts";
import { SizeClaim } from "./size-claim.ts";
import { type Cells, type Display, FRESH_MS, type InputKind, LOST_MS } from "./socket-protocol.ts";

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

/** What a view hands its session. */
export type TerminalSessionOptions = {
	readonly address: string;
	/** A fresh address of the socket (`HcTerminals.attach`). */
	readonly attach: (context: Context) => Promise<{ readonly url: string }>;
	/** The view's latest `overlap`, through which each attach is asked. */
	readonly run: () => Action["overlap"];
	/** The screen with the field: it takes the pointer. */
	readonly area: HTMLElement;
	/** Where the rows are drawn, in the terminal's font. */
	readonly content: HTMLElement;
	readonly field: HTMLTextAreaElement;
	/** The key row's sticky modifiers; asking takes them. */
	readonly modifiers: () => StickyModifiers;
	/** Whether a command of the page takes a key pressed in the field (the view's `useCommandTakes`). */
	readonly takes: (event: KeyboardEvent) => boolean;
	readonly onStanding: (standing: Standing) => void;
	/** Whether input may be missing, and the terminal takes none until the person chooses it. */
	readonly onCutOff: (isCutOff: boolean) => void;
	readonly onTitle: (title: string) => void;
	/** Whether output is selected. */
	readonly onSelected: (selected: boolean) => void;
	/** The file of the terminal's folder that one of `names` is, if a page can show it. */
	readonly file: (names: readonly string[]) => Promise<FoundFile | undefined>;
	/** The link under the pointer, to tell its target. */
	readonly onLink: (shown: ShownLink | undefined) => void;
	readonly onOpenLink: (link: Link) => void;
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

/** How long a terminal waits for its font before it connects: the size that it tells then counts the font's cells. */
const FONT_MS = 1_000;

/** Drawn output is acknowledged at this many bytes, or after `ACK_MS`. hc sends at most 256 KiB ahead. */
const ACK_BYTES = 64 * 1024;
const ACK_MS = 50;

/**
 * The element around a terminal's page that owns the keyboard, in a page with several terminals; `null`: the terminal
 * is alone. An owner gives the focus and the keys itself, so that no terminal takes what is typed for another one.
 */
export function ownerOf(field: Element): Element | null {
	return field.closest("[data-hc-pane]");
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
	readonly #screen: Screen;
	readonly #link: PageLink;
	readonly #pump: OutputPump;
	readonly #keyboard: KeyboardInput;
	readonly #links: Links;
	readonly #pointer: PointerInput;
	readonly #hold: SelectionHold;
	readonly #owner: Element | null;
	readonly #stops: (() => void)[] = [];
	#ghostty: Ghostty | undefined;
	#palette: TerminalPalette;
	#display: Display | undefined;
	#vt: VtTerminal | undefined;
	readonly #size: SizeClaim;
	#standing: Standing["kind"] = "connecting";
	/** The number of the link's `screen`, for the acknowledgements. */
	#number = 0;
	/** The number of the `screen` that is drawn: input is for what the person sees. */
	#shown = 0;
	/** Whether the link that sent the newest `screen` still stands: a screen drawn after its loss is not live. */
	#linked = false;
	/** Drawn bytes not acknowledged yet, and the timer that will. */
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
	#stopped = false;

	constructor(options: TerminalSessionOptions) {
		this.#options = options;
		this.#owner = ownerOf(options.field);
		this.#palette = terminalPalette(pageColorsOf(options.content));
		this.#screen = new Screen(options.content);
		this.#hold = new SelectionHold(this.#screen.rows, () => this.#schedule(true));
		this.#pump = new OutputPump({
			ready: () => this.#ghostty !== undefined,
			apply: (applied) => this.#apply(applied),
			parsed: (bytes) => {
				this.#acknowledge(bytes);
				this.#reportSize();
				this.#draw();
			},
		});
		this.#link = new PageLink(options.attach, options.run, {
			onOpen: () => this.#hello(),
			onOutput: (bytes) => this.#pump.push({ kind: "bytes", bytes }),
			onMessage: (message) => this.#message(message),
			onState: (state) => this.#connection(state),
			onRefused: () => this.#stand({ kind: "refused" }),
		});
		this.#size = new SizeClaim(
			this.#measured(),
			(message) => this.#link.tell(message),
			() => document.hasFocus(),
			// A phone shows one view and changes no layout, so no other viewer answers to its use.
			() => (touchScreenNow() ? undefined : lastUse()),
		);
		this.#keyboard = new KeyboardInput(options.field, {
			// Before the first screen nothing can be encoded: that key goes nowhere too.
			encodeKey: (input) => (this.#vt === undefined ? this.inputLost() : this.#vt.encodeKey(input)),
			encodePaste: (text) => (this.#vt === undefined ? this.inputLost() : this.#vt.encodePaste(text)),
			send: (bytes) => this.#type(bytes),
			modifiers: options.modifiers,
			takes: (event) => this.#clipboardKey(event) || (this.#owner !== null && options.takes(event)),
		});
		this.#links = new Links(options.area, {
			vt: () => this.#vt,
			ghostty: () => this.#ghostty,
			screen: this.#screen,
			content: options.content,
			held: () => this.#hold.held,
			file: options.file,
			onShown: options.onLink,
			onOpen: options.onOpenLink,
		});
		this.#pointer = new PointerInput(options.area, {
			vt: () => this.#vt,
			screen: this.#screen,
			content: options.content,
			input: {
				kind: "act",
				field: options.field,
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
		const resize = new ResizeObserver(() => this.#boxChanged());
		resize.observe(content);
		this.#stops.push(
			() => resize.disconnect(),
			watchTheme(() => {
				this.#palette = terminalPalette(pageColorsOf(content));
				this.#paint();
				this.#link.tell({ type: "display", display: this.#display! });
			}),
		);
		const acted = (event: Event) => {
			this.#isRepeat = event instanceof KeyboardEvent && event.repeat;
			if (!this.#isRepeat) this.#size.acted();
		};
		const focused = () => this.#size.focused();
		const blurred = () => this.#size.blurred();
		const pressed = (event: PointerEvent) => {
			// Shift+drag goes on from the caret, and from one in the field the browser selects no output.
			if (event.shiftKey && this.#hold.selection() === undefined) getSelection()?.removeAllRanges();
			this.choose();
			this.#size.used();
		};
		const chosen = () => this.choose();
		this.#options.onCutOff(this.isCutOff);
		window.addEventListener("pointerdown", acted, true);
		window.addEventListener("keydown", acted, true);
		window.addEventListener("resize", acted);
		window.addEventListener("focus", focused);
		window.addEventListener("blur", blurred);
		area.addEventListener("pointerdown", pressed, true);
		field.addEventListener("focus", chosen);
		const selection = () => {
			this.#keyboard.caretMoved();
			this.#hold.changed();
			this.#options.onSelected(this.#hold.selection() !== undefined);
		};
		const copy = (event: ClipboardEvent) => this.#hold.copy(event);
		// Selecting output takes the focus from the field: the next key copies, or brings the focus back and is typed.
		const key = (event: KeyboardEvent) => {
			const focused = document.activeElement;
			if (focused === null || (focused !== document.body && focused !== this.#owner)) return;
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
		area.addEventListener("copy", copy);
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
			area.removeEventListener("copy", copy);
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
		const font = fontOf(content);
		if (font === undefined) {
			this.#connect();
			return;
		}
		// First, so that the font counts in the size of the start; after the limit it corrects that size.
		void font.then(() => {
			if (!this.#stopped) this.#boxChanged();
		});
		const late = new Promise<void>((resolve) => setTimeout(resolve, FONT_MS));
		void Promise.race([font, late]).then(() => {
			if (!this.#stopped) this.#connect();
		});
	}

	/** Detaches and lets go of everything it holds. */
	stop(): void {
		const { address } = this.#options;
		const isLive = this.#standing === "live";
		this.#stopped = true;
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
		for (const stop of this.#stops) stop();
		clearTimeout(this.#ack);
		cancelAnimationFrame(this.#frame);
		this.#vt?.free();
		this.#vt = undefined;
		this.#screen.clear();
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
		return this.#standing === "live" && this.#link.live && !this.isCutOff;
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
		const { address, field, onCutOff } = this.#options;
		cutOff.add(address);
		typedAt.delete(address);
		onCutOff(true);
		// Only a press or a move of the person brings the focus back, and with it the input.
		field.blur();
		field.dispatchEvent(new Event(CUT_OFF, { bubbles: true }));
	}

	/** The person chose the terminal by a press or a move: it takes input again. */
	choose(): void {
		if (cutOff.delete(this.#options.address)) this.#options.onCutOff(false);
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
		// Fires `copy` on the selection, which `SelectionHold.copy` answers; it needs no permission and no https.
		document.execCommand("copy");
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

	#hello(): void {
		// The new socket takes input.
		this.#dropped = false;
		// What the last socket sent is stale, and this one numbers its screens anew.
		this.#pump.drop();
		this.#number = 0;
		this.#shown = 0;
		this.#link.tell({ type: "hello", box: this.#size.wanted, display: this.#display! });
	}

	#connection(state: ConnectionState): void {
		// The end of the session is no loss (`stop`).
		if (state === "connected" || this.#stopped) return;
		this.#linked = false;
		// It connects at the start too: a loss, or an attempt that failed, tells that it waits.
		if (state === "waiting") this.#lost();
		// The first attempt is no loss.
		if (this.#standing === "live" || this.#standing === "link-lost" || state === "waiting")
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

	#stand(standing: Standing): void {
		// The end of the program, of the right and of the engine stay: the socket's close after them says nothing new.
		if (FINAL.has(this.#standing)) return;
		this.#standing = standing.kind;
		this.#options.onStanding(standing);
	}

	#message(message: SessionMessage): void {
		switch (message.type) {
			case "screen":
				// What the last link sent and was not drawn is stale, and its bytes are no credit for this one.
				this.#pump.drop();
				this.#drawn = 0;
				this.#number = message.screen;
				this.#linked = true;
				this.#pump.push({ kind: "snapshot", cols: message.cols, rows: message.rows, bytes: new Uint8Array(0) });
				return;
			case "size":
				this.#pump.push({ kind: "size", cols: message.cols, rows: message.rows });
				return;
			case "title":
				this.#options.onTitle(message.title);
				return;
			case "dropped":
				this.#dropped = true;
				this.inputLost();
				return;
			case "lost":
				this.#linked = false;
				if (!message.isWhole) {
					this.#dropped = true;
					this.inputLost();
				}
				this.#lost();
				this.#stand({ kind: "link-lost", why: message.why });
				return;
			case "ended":
				this.#stand({ kind: "ended", exitCode: message.exitCode });
				return;
			case "gone":
				this.#stand({ kind: "gone" });
				return;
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
				this.#reported = undefined;
				this.#hold.release();
				this.#full = true;
				return;
			case "restored":
				this.#shown = this.#number;
				if (this.#linked) this.#stand({ kind: "live" });
				this.#showScale();
				this.#size.attached();
				return;
			case "size":
				this.#vt?.resize(applied.cols, applied.rows, this.#screen.cell.width, this.#screen.cell.height);
				this.#full = true;
				this.#showScale();
				this.#size.told(applied);
				return;
			case "bytes":
				this.#vt?.write(applied.bytes);
				return;
		}
	}

	/** Paints the terminal in the page's look. */
	#paint(): void {
		const { area } = this.#options;
		area.style.setProperty("--term-fg", hex(this.#palette.foreground));
		area.style.setProperty("--term-bg", hex(this.#palette.background));
		area.style.setProperty("--term-selection", hex(this.#palette.selection));
		this.#vt?.setColors(colorsOf(this.#palette));
		const { width, height } = this.#screen.cell;
		this.#display = {
			fg: hex(this.#palette.foreground),
			bg: hex(this.#palette.background),
			cell: { width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) },
		};
		this.#schedule(true);
	}

	/** Typed input. It waits for what the person pasted or dropped before it and is under way. */
	#type(bytes: Uint8Array): void {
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
		this.#schedule(false);
		// Only here it is sure: the page can have slept since each look before.
		if (this.#send("typed", bytes)) typedAt.set(this.#options.address, performance.now());
		else this.inputLost();
	}

	/** Whether it was sent. */
	#send(kind: InputKind, bytes: Uint8Array): boolean {
		return this.takesInput && this.#link.input(kind, this.#shown, bytes);
	}

	/** Tells a program with mode 2048 each new size inside its input: such a program (Neovim) looks at no signal. */
	#reportSize(): void {
		const vt = this.#vt;
		if (vt === undefined) return;
		const { cell } = this.#display!;
		const report = vt.mode(2048)
			? `\x1b[48;${vt.rows};${vt.cols};${vt.rows * cell.height};${vt.cols * cell.width}t`
			: undefined;
		if (report !== undefined && report !== this.#reported) this.#link.tell({ type: "size-report", report });
		this.#reported = report;
	}

	#acknowledge(bytes: number): void {
		this.#drawn += bytes;
		if (this.#drawn >= ACK_BYTES) this.#flush();
		else if (this.#drawn > 0) this.#ack ??= setTimeout(() => this.#flush(), ACK_MS);
	}

	#flush(): void {
		clearTimeout(this.#ack);
		this.#ack = undefined;
		if (this.#drawn > 0) this.#link.tell({ type: "ack", screen: this.#number, bytes: this.#drawn });
		this.#drawn = 0;
	}

	/** The cells that fit the box now. */
	#measured(): Cells {
		this.#screen.measure();
		return this.#screen.size();
	}

	#boxChanged(): void {
		const { content } = this.#options;
		// Not shown now: no size to tell.
		if (content.clientWidth === 0 || content.clientHeight === 0) return;
		const { width } = this.#screen.cell;
		this.#size.resized(this.#measured());
		if (this.#screen.cell.width !== width) {
			this.#paint();
			this.#link.tell({ type: "display", display: this.#display! });
		}
		this.#showScale();
	}

	#showScale(): void {
		const vt = this.#vt;
		if (vt !== undefined && this.#screen.scaleTo(vt.cols, vt.rows)) this.#schedule(false);
	}

	#schedule(all: boolean): void {
		if (all) this.#full = true;
		if (this.#frame !== 0) return;
		this.#frame = requestAnimationFrame(() => {
			this.#frame = 0;
			this.#draw();
		});
	}

	/** Draws what changed; nothing while a selection holds the rows. */
	#draw(): void {
		const vt = this.#vt;
		if (vt === undefined || this.#hold.held) return;
		cancelAnimationFrame(this.#frame);
		this.#frame = 0;
		const all = this.#full;
		this.#full = false;
		const { field } = this.#options;
		this.#screen.draw(vt.frame(all), vt, (left, top) => {
			// An input method's popup appears where the text goes.
			if (!this.#pointer.menu) field.style.transform = `translate(${left}px, ${top}px)`;
		});
		this.#links.drawn();
	}
}

const FINAL: ReadonlySet<Standing["kind"]> = new Set(["ended", "gone", "refused", "failed"]);

/** Keys that only modify others. */
const MODIFIERS: ReadonlySet<string> = new Set(["Shift", "Control", "Alt", "Meta", "CapsLock", "AltGraph"]);

/** Ends when the font of `element` is there, or when it is sure that it does not come; `undefined`: it is there now. */
function fontOf(element: HTMLElement): Promise<void> | undefined {
	const { fontWeight, fontSize, fontFamily } = getComputedStyle(element);
	const font = `${fontWeight} ${fontSize} ${fontFamily}`;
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
