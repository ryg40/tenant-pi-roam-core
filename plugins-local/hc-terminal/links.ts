// The links of one terminal. With Ctrl, Shift or Cmd held the link under the mouse shows its real target, and a click
// opens what shows; a long press shows it on a touch screen. Alt never opens a link. Shift alone waits briefly on a
// still pointer so typing capitals flashes nothing, and a Shift press leaves the browser alone so Shift+drag selects as
// before. Without a key nothing here takes a click, so a program that tracks the mouse keeps its own.
// Twin: apps/roam/plugins/terminals/links.ts (web links only).

import type { Ghostty, VtTerminal } from "./engine/ghostty.ts";
import type { Screen } from "./engine/screen.ts";
import { type Around, textAround } from "./link-reading.ts";
import { addressAt, markedLink, namesAt, type Piece, type WebLink, webLink } from "./link-target.ts";
import type { FoundFile } from "./own.ts";
import styles from "./terminal-page.module.css";

/** A link as the page shows it: a web address, a file of the terminal's folder, or a target that does not open. */
export type Link = WebLink | ({ readonly kind: "file" } & FoundFile);

/** The link that shows: who asked for it, and whether it lies in the lower half of the screen. */
export type ShownLink = { readonly link: Link; readonly by: "mouse" | "touch"; readonly low: boolean };

/** What the links act on. */
export type LinksSink = {
	readonly vt: () => VtTerminal | undefined;
	readonly ghostty: () => Ghostty | undefined;
	readonly screen: Screen;
	/** The element that holds the rows: places are relative to it, and it gets the lines under a link. */
	readonly content: HTMLElement;
	/** Whether a selection holds the rows: newer output is in the terminal, but not on the screen. */
	readonly held: () => boolean;
	/** The first of `names` that is a file of the terminal's folder; none also when nothing could show it. */
	readonly file: (names: readonly string[]) => Promise<FoundFile | undefined>;
	readonly onShown: (shown: ShownLink | undefined) => void;
	/** The person clicked the link that showed. */
	readonly onOpen: (link: Link) => void;
};

/** Cells of the screen, for the line under a link: from the column `from` up to `to`. */
type Span = { readonly row: number; readonly from: number; readonly to: number };

type Point = { readonly x: number; readonly y: number };

/** A link that shows, or a word whose files are asked for. `key`: the same one is not looked up again. */
type Hit = { readonly key: string; readonly spans: readonly Span[] };

/** How a held modifier opens a link: directly (Ctrl or Cmd) or cautiously (Shift alone). */
type LinkMode = "direct" | "shift";

/** A press that began on a shown link. */
type Pressed =
	| { readonly kind: "direct"; readonly link: Link; readonly ctrl: boolean }
	| { readonly kind: "shift"; readonly link: Link; readonly point: Point };

/** A touch held this long without moving shows the link under it. */
const LONG_PRESS_MS = 400;

/** Shift alone on a still pointer must be held this long with no other key before showing a link. */
const SHIFT_HOLD_MS = 300;

/** A finger or a Shift click that moves less than this many pixels still counts as stationary. */
const SLOP = 8;

/** Modifier keys that show and open a link. */
const OPEN_KEYS: ReadonlySet<string> = new Set(["Control", "Meta", "Shift"]);

/** The links of one terminal view, listening on its `area`. */
export class Links {
	readonly #area: HTMLElement;
	readonly #sink: LinksSink;
	readonly #lines = document.createElement("div");
	readonly #over = new AbortController();
	/** Where the mouse is over the area. */
	#mouse: Point | undefined;
	/** What is under the pointer: shown, or asked for. */
	#hit: Hit | undefined;
	#shown: ShownLink | undefined;
	/** The link that a press began on. */
	#pressed: Pressed | undefined;
	/** On a Mac, Ctrl+click opened on `contextmenu`; swallow a trailing `click` of the same press. */
	#openedOnMenu = false;
	#shiftTimer: ReturnType<typeof setTimeout> | undefined;
	#touch: { readonly point: Point; readonly timer: ReturnType<typeof setTimeout> } | undefined;
	#hidden = false;
	#looking = false;

	constructor(area: HTMLElement, sink: LinksSink) {
		this.#area = area;
		this.#sink = sink;
		sink.content.append(this.#lines);
		const { signal } = this.#over;
		// In the capture phase: before the terminal's own pointer (`engine/pointer-input.ts`) sends a click to the program.
		const first = { signal, capture: true };
		area.addEventListener("pointerdown", (event) => this.#down(event), first);
		area.addEventListener("click", (event) => this.#click(event), first);
		area.addEventListener("contextmenu", (event) => this.#contextMenu(event), first);
		area.addEventListener("pointermove", (event) => this.#move(event), { signal });
		area.addEventListener("pointerup", () => this.#endTouch(), { signal });
		area.addEventListener(
			"pointercancel",
			() => {
				this.#pressed = undefined;
				this.#openedOnMenu = false;
				this.#endTouch();
			},
			{ signal },
		);
		area.addEventListener("pointerleave", () => this.#leave(), { signal });
		document.addEventListener("keydown", (event) => this.#key(event), first);
		document.addEventListener("keyup", (event) => this.#key(event), first);
		window.addEventListener(
			"blur",
			() => {
				this.#endTouch();
				this.#leave();
			},
			{ signal },
		);
	}

	/** Removes the listeners and the lines. */
	stop(): void {
		this.#over.abort();
		this.#mouse = undefined;
		this.reset();
		this.#lines.remove();
	}

	/** Resets in-flight presses, touches and shown links (for a fresh snapshot on the same terminal). */
	reset(): void {
		this.#pressed = undefined;
		this.#openedOnMenu = false;
		this.#endTouch();
		this.clear();
	}

	/** The terminal is hidden: forgets the pointer, cancels pending touches, and ignores keys until `show`. */
	hide(): void {
		this.#hidden = true;
		this.#mouse = undefined;
		this.reset();
	}

	/** The terminal shows again. */
	show(): void {
		this.#hidden = false;
	}

	/** Shows no link any more. */
	clear(): void {
		this.#cancelShift();
		this.#hit = undefined;
		this.#lines.replaceChildren();
		if (this.#shown === undefined) return;
		this.#shown = undefined;
		this.#area.removeAttribute("data-link");
		this.#sink.onShown(undefined);
	}

	/** The rows were drawn anew: another text can be under the pointer now. A touched link stays, to be opened. */
	drawn(): void {
		if (this.#hidden || this.#looking || this.#hit === undefined) return;
		if (this.#shown?.by === "touch") this.#lines.replaceChildren();
		else if (this.#mouse !== undefined) this.#look(this.#mouse, "mouse");
	}

	#key(event: KeyboardEvent): void {
		if (this.#hidden) return;
		if (event.type === "keydown") {
			if (!OPEN_KEYS.has(event.key)) {
				// Another key (typing capitals with Shift, Ctrl+C, Alt) cancels a Shift hold and ends what shows.
				this.#cancelShift();
				this.#pressed = undefined;
				if (this.#shown?.by !== "touch") this.clear();
				return;
			}
			if (event.repeat) return;
			const mode = keyDownMode(event);
			if (mode === undefined) {
				this.#cancelShift();
				this.#pressed = undefined;
				if (this.#shown?.by !== "touch") this.clear();
				return;
			}
			if (this.#mouse === undefined) return;
			// Keep the shown link while a Shift press is still deciding between click and drag.
			if (this.#pressed?.kind === "shift" && this.#shown !== undefined) return;
			if (mode === "direct") {
				this.#cancelShift();
				this.#look(this.#mouse, "mouse");
				return;
			}
			if (this.#hit !== undefined || this.#shiftTimer !== undefined) return;
			this.#shiftTimer = setTimeout(() => {
				this.#shiftTimer = undefined;
				if (!this.#hidden && this.#mouse !== undefined) this.#look(this.#mouse, "mouse");
			}, SHIFT_HOLD_MS);
			return;
		}
		if (!OPEN_KEYS.has(event.key)) return;
		const remaining = keyUpMode(event);
		if (remaining === undefined) {
			this.#cancelShift();
			this.#pressed = undefined;
			if (this.#shown?.by !== "touch") this.clear();
			return;
		}
		// One of two held keys came up while another stays down: keep what already shows.
		if (remaining === "shift" && this.#hit === undefined) this.#cancelShift();
	}

	#move(event: PointerEvent): void {
		if (this.#hidden) return;
		const point = pointOf(event);
		if (event.pointerType === "touch") {
			const held = this.#touch;
			if (held !== undefined && Math.hypot(point.x - held.point.x, point.y - held.point.y) > SLOP) this.#endTouch();
			return;
		}
		const moved = this.#mouse === undefined || point.x !== this.#mouse.x || point.y !== this.#mouse.y;
		this.#mouse = point;
		const mode = linkMode(event);
		if (this.#pressed?.kind === "shift") {
			if (mode === undefined) {
				this.#pressed = undefined;
				this.#cancelShift();
				if (this.#shown?.by !== "touch") this.clear();
				return;
			}
			// Rows are held frozen by the Shift press; jitter within slop keeps the shown link until click or drag.
			if (Math.hypot(point.x - this.#pressed.point.x, point.y - this.#pressed.point.y) <= SLOP) return;
			this.#pressed = undefined;
		}
		if (mode === "direct") {
			this.#cancelShift();
			this.#look(point, "mouse");
		} else if (mode === "shift") {
			// A browser can emit a synthetic pointermove at the same point when rows redraw while typing capitals.
			if (!moved && this.#hit === undefined) return;
			this.#cancelShift();
			this.#look(point, "mouse");
		} else {
			this.#cancelShift();
			if (this.#shown?.by !== "touch") this.clear();
		}
	}

	#leave(): void {
		this.#mouse = undefined;
		this.#pressed = undefined;
		this.#openedOnMenu = false;
		this.#cancelShift();
		if (this.#shown?.by !== "touch") this.clear();
	}

	#down(event: PointerEvent): void {
		if (this.#hidden) return;
		this.#pressed = undefined;
		this.#openedOnMenu = false;
		this.#cancelShift();
		if (event.pointerType === "touch") {
			this.#endTouch();
			this.clear();
			if (!event.isPrimary || this.#sink.held()) return;
			const point = pointOf(event);
			this.#touch = { point, timer: setTimeout(() => this.#look(point, "touch"), LONG_PRESS_MS) };
			return;
		}
		const mode = linkMode(event);
		const point = pointOf(event);
		// Only what showed before the press opens: nobody clicks an address that they could not read.
		if (event.button !== 0 || mode === undefined || this.#shown === undefined || !this.#covers(point)) return;
		if (mode === "shift") {
			// Shift also selects text (drag or extend): take nothing from the browser here and decide at click.
			this.#pressed = { kind: "shift", link: this.#shown.link, point };
			return;
		}
		this.#pressed = { kind: "direct", link: this.#shown.link, ctrl: event.ctrlKey };
		event.preventDefault();
		event.stopImmediatePropagation();
	}

	#contextMenu(event: MouseEvent): void {
		// On a Mac, Ctrl+click fires `contextmenu` and usually no `click`: open once here and keep the menu away.
		if (this.#hidden || !isApple() || !event.ctrlKey || event.altKey) return;
		const pressed = this.#pressed;
		if (pressed === undefined || pressed.kind !== "direct" || !pressed.ctrl) return;
		this.#pressed = undefined;
		this.#openedOnMenu = true;
		event.preventDefault();
		event.stopImmediatePropagation();
		if (pressed.link === this.#shown?.link && this.#covers(pointOf(event)) && pressed.link.kind !== "refused")
			this.#sink.onOpen(pressed.link);
	}

	#click(event: MouseEvent): void {
		if (this.#hidden) return;
		// The end of the long press itself, which would bring the keyboard up.
		if (this.#shown?.by === "touch") {
			event.preventDefault();
			event.stopImmediatePropagation();
			return;
		}
		if (this.#openedOnMenu) {
			this.#openedOnMenu = false;
			event.preventDefault();
			event.stopImmediatePropagation();
			return;
		}
		const pressed = this.#pressed;
		this.#pressed = undefined;
		if (pressed === undefined) return;
		const point = pointOf(event);
		if (pressed.kind === "shift") {
			if (
				Math.hypot(point.x - pressed.point.x, point.y - pressed.point.y) > SLOP ||
				hasSelection() ||
				pressed.link !== this.#shown?.link ||
				!this.#covers(point)
			)
				return;
			event.preventDefault();
			event.stopImmediatePropagation();
			if (pressed.link.kind !== "refused") this.#sink.onOpen(pressed.link);
			return;
		}
		event.preventDefault();
		event.stopImmediatePropagation();
		if (pressed.link === this.#shown?.link && this.#covers(point) && pressed.link.kind !== "refused")
			this.#sink.onOpen(pressed.link);
	}

	#cancelShift(): void {
		clearTimeout(this.#shiftTimer);
		this.#shiftTimer = undefined;
	}

	#endTouch(): void {
		clearTimeout(this.#touch?.timer);
		this.#touch = undefined;
	}

	/** Shows the link at `point`, or none. */
	#look(point: Point, by: ShownLink["by"]): void {
		if (this.#hidden) return;
		// What is read now would not be what the person sees. A long press selects the word under it by itself: there the
		// start of the touch decides, and `vt()` still refuses if newer output arrived while held.
		if (by === "mouse" && this.#sink.held()) {
			this.clear();
			return;
		}
		this.#looking = true;
		let vt: VtTerminal | undefined;
		try {
			vt = this.#sink.vt();
		} finally {
			this.#looking = false;
		}
		const ghostty = this.#sink.ghostty();
		if (vt === undefined || ghostty === undefined) {
			this.clear();
			return;
		}
		const { column, row } = this.#cellAt(point);
		const inside = column >= 0 && column < vt.cols && row >= 0 && row < vt.rows;
		const around = inside ? textAround(ghostty, vt, column, row) : undefined;
		if (around === undefined) {
			this.clear();
			return;
		}
		const low = row >= vt.rows / 2;
		const spot = around.spots[around.at]!;
		const marked = spot.uri === undefined ? undefined : markedPiece(around);
		const address = marked ?? addressAt(around.text, spot.start);
		if (address !== undefined && !(marked && isFileUri(spot.uri!))) {
			const link = marked === undefined ? webLink(address.text) : markedLink(spot.uri!, marked.text);
			// The text of a marked link can change in place, and with it whether the link opens.
			const key = `${link.kind} ${spot.uri ?? address.text}`;
			this.#show(hitOf(around, address, key, vt.rows), { link, by, low });
			return;
		}
		const names = marked === undefined ? namesAt(around.text, spot.start) : [{ ...marked, text: spot.uri! }];
		if (names.length === 0) {
			this.clear();
			return;
		}
		// A file takes the line of its first name, the longest: which one is there is not known yet.
		const place = marked ?? names[0]!;
		const hit = hitOf(around, place, names.map(({ text }) => text).join("\n"), vt.rows);
		if (sameHit(hit, this.#hit)) return;
		this.clear();
		this.#hit = hit;
		void this.#sink.file(names.map(({ text }) => text)).then((file) => {
			if (file !== undefined && this.#hit === hit) this.#show(hit, { link: { kind: "file", ...file }, by, low });
		});
	}

	#show(hit: Hit, shown: ShownLink): void {
		if (this.#shown !== undefined && sameHit(hit, this.#hit)) return;
		this.#hit = hit;
		this.#shown = shown;
		this.#area.toggleAttribute("data-link", shown.link.kind !== "refused");
		const { width, height } = this.#sink.screen.shownCell;
		this.#lines.replaceChildren(
			...hit.spans.map(({ row, from, to }) => {
				const line = document.createElement("div");
				line.className = styles.link;
				line.style.transform = `translate(${from * width}px, ${row * height}px)`;
				line.style.inlineSize = `${(to - from) * width}px`;
				line.style.blockSize = `${height}px`;
				return line;
			}),
		);
		this.#sink.onShown(shown);
	}

	#covers(point: Point): boolean {
		const { column, row } = this.#cellAt(point);
		return this.#hit?.spans.some((span) => span.row === row && span.from <= column && column < span.to) ?? false;
	}

	#cellAt({ x, y }: Point): { readonly column: number; readonly row: number } {
		const box = this.#sink.content.getBoundingClientRect();
		const { width, height } = this.#sink.screen.shownCell;
		return { column: Math.floor((x - box.left) / width), row: Math.floor((y - box.top) / height) };
	}
}

/** Whether the browser reports an Apple platform, where Ctrl+click fires `contextmenu` instead of `click`. */
function isApple(): boolean {
	return typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
}

/** How the modifiers of `event` open a link: directly (Ctrl or Cmd), cautiously (Shift alone), or not at all. */
function linkMode({
	ctrlKey,
	metaKey,
	shiftKey,
	altKey,
}: {
	readonly ctrlKey: boolean;
	readonly metaKey: boolean;
	readonly shiftKey: boolean;
	readonly altKey: boolean;
}): LinkMode | undefined {
	if (altKey) return undefined;
	if (ctrlKey || metaKey) return "direct";
	if (shiftKey) return "shift";
	return undefined;
}

/** Link mode as `event` goes down, counting the key itself even when a synthetic event omits its flag. */
function keyDownMode(event: KeyboardEvent): LinkMode | undefined {
	return linkMode({
		ctrlKey: event.ctrlKey || event.key === "Control",
		metaKey: event.metaKey || event.key === "Meta",
		shiftKey: event.shiftKey || event.key === "Shift",
		altKey: event.altKey || event.key === "Alt",
	});
}

/** Link mode remaining after `event` comes up, clearing the released key even if a synthetic event leaves its flag set. */
function keyUpMode(event: KeyboardEvent): LinkMode | undefined {
	return linkMode({
		ctrlKey: event.key === "Control" ? false : event.ctrlKey,
		metaKey: event.key === "Meta" ? false : event.metaKey,
		shiftKey: event.key === "Shift" ? false : event.shiftKey,
		altKey: event.key === "Alt" ? false : event.altKey,
	});
}

function hasSelection(): boolean {
	return window.getSelection()?.isCollapsed === false;
}

function pointOf({ clientX, clientY }: MouseEvent): Point {
	return { x: clientX, y: clientY };
}

function isFileUri(uri: string): boolean {
	return /^file:/i.test(uri);
}

/** The text around that has the OSC 8 target of the character pointed at. */
function markedPiece({ text, spots, at }: Around): Piece {
	const { uri } = spots[at]!;
	const from = spots.findLastIndex((spot, index) => index < at && spot.uri !== uri) + 1;
	const to = spots.findIndex((spot, index) => index > at && spot.uri !== uri);
	return { start: spots[from]!.start, text: text.slice(spots[from]!.start, to < 0 ? undefined : spots[to]!.start) };
}

/** The cells of `piece` in the `rows` rows shown. */
function hitOf({ spots }: Around, piece: Piece, key: string, rows: number): Hit {
	const spans: { row: number; from: number; to: number }[] = [];
	for (const { start, row, column, width } of spots) {
		if (start < piece.start || start >= piece.start + piece.text.length || row < 0 || row >= rows) continue;
		const last = spans.at(-1);
		if (last?.row === row) last.to = column + width;
		else spans.push({ row, from: column, to: column + width });
	}
	return { key, spans };
}

function sameHit(a: Hit, b: Hit | undefined): boolean {
	return (
		a.key === b?.key &&
		a.spans.length === b.spans.length &&
		a.spans.every(({ row, from, to }, index) => {
			const other = b.spans[index]!;
			return row === other.row && from === other.from && to === other.to;
		})
	);
}
