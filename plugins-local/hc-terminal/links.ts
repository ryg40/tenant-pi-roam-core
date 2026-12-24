// The links of one terminal. With Ctrl held (Cmd on a Mac) the link under the mouse shows its real target, and a click
// opens what shows; a long press shows it on a touch screen. Without the key nothing here takes a click, so a program
// that tracks the mouse keeps its own.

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

/** A touch held this long without moving shows the link under it. */
const LONG_PRESS_MS = 400;

/** A finger that moves less than this many pixels still holds. */
const SLOP = 8;

const APPLE = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

/** The key that makes a click open a link. */
const OPENS = APPLE ? "Meta" : "Control";

/** The links of one terminal view, listening on its `area`. */
export class Links {
	readonly #area: HTMLElement;
	readonly #sink: LinksSink;
	readonly #lines = document.createElement("div");
	readonly #over = new AbortController();
	/** Where the mouse is over the area, and whether the key is down. */
	#mouse: Point | undefined;
	/** What is under the pointer: shown, or asked for. */
	#hit: Hit | undefined;
	#shown: ShownLink | undefined;
	/** The link that a press began on. */
	#pressed: Link | undefined;
	#touch: { readonly point: Point; readonly timer: ReturnType<typeof setTimeout> } | undefined;

	constructor(area: HTMLElement, sink: LinksSink) {
		this.#area = area;
		this.#sink = sink;
		sink.content.append(this.#lines);
		const { signal } = this.#over;
		// In the capture phase: before the terminal's own pointer (`engine/pointer-input.ts`) sends a click to the program.
		const first = { signal, capture: true };
		area.addEventListener("pointerdown", (event) => this.#down(event), first);
		area.addEventListener("click", (event) => this.#click(event), first);
		area.addEventListener("pointermove", (event) => this.#move(event), { signal });
		area.addEventListener("pointerup", () => this.#endTouch(), { signal });
		area.addEventListener("pointercancel", () => this.#endTouch(), { signal });
		area.addEventListener("pointerleave", () => this.#leave(), { signal });
		document.addEventListener("keydown", (event) => this.#key(event), first);
		document.addEventListener("keyup", (event) => this.#key(event), first);
		window.addEventListener("blur", () => this.#leave(), { signal });
	}

	/** Removes the listeners and the lines. */
	stop(): void {
		this.#over.abort();
		this.#endTouch();
		this.clear();
		this.#lines.remove();
	}

	/** Shows no link any more. */
	clear(): void {
		this.#hit = undefined;
		this.#lines.replaceChildren();
		if (this.#shown === undefined) return;
		this.#shown = undefined;
		this.#area.removeAttribute("data-link");
		this.#sink.onShown(undefined);
	}

	/** The rows were drawn anew: another text can be under the pointer now. A touched link stays, to be opened. */
	drawn(): void {
		if (this.#hit === undefined) return;
		if (this.#shown?.by === "touch") this.#lines.replaceChildren();
		else if (this.#mouse !== undefined) this.#look(this.#mouse, "mouse");
	}

	#key(event: KeyboardEvent): void {
		if (event.key !== OPENS || event.repeat || this.#mouse === undefined) return;
		if (event.type === "keydown") this.#look(this.#mouse, "mouse");
		else this.clear();
	}

	#move(event: PointerEvent): void {
		const point = pointOf(event);
		if (event.pointerType === "touch") {
			const held = this.#touch;
			if (held !== undefined && Math.hypot(point.x - held.point.x, point.y - held.point.y) > SLOP) this.#endTouch();
			return;
		}
		this.#mouse = point;
		if (opens(event)) this.#look(point, "mouse");
		else if (this.#shown?.by !== "touch") this.clear();
	}

	#leave(): void {
		this.#mouse = undefined;
		if (this.#shown?.by !== "touch") this.clear();
	}

	#down(event: PointerEvent): void {
		this.#pressed = undefined;
		if (event.pointerType === "touch") {
			this.#endTouch();
			this.clear();
			if (!event.isPrimary || this.#sink.held()) return;
			const point = pointOf(event);
			this.#touch = { point, timer: setTimeout(() => this.#look(point, "touch"), LONG_PRESS_MS) };
			return;
		}
		// Only what showed before the press opens: nobody clicks an address that they could not read.
		if (event.button !== 0 || !opens(event) || this.#shown === undefined || !this.#covers(pointOf(event))) return;
		this.#pressed = this.#shown.link;
		event.preventDefault();
		event.stopImmediatePropagation();
	}

	#click(event: MouseEvent): void {
		// The end of the long press itself, which would bring the keyboard up.
		if (this.#shown?.by === "touch") {
			event.preventDefault();
			event.stopImmediatePropagation();
			return;
		}
		const pressed = this.#pressed;
		this.#pressed = undefined;
		if (pressed === undefined) return;
		event.preventDefault();
		event.stopImmediatePropagation();
		if (pressed === this.#shown?.link && this.#covers(pointOf(event))) this.#sink.onOpen(pressed);
	}

	#endTouch(): void {
		clearTimeout(this.#touch?.timer);
		this.#touch = undefined;
	}

	/** Shows the link at `point`, or none. */
	#look(point: Point, by: ShownLink["by"]): void {
		const vt = this.#sink.vt();
		const ghostty = this.#sink.ghostty();
		if (vt === undefined || ghostty === undefined) return;
		// What is read now would not be what the person sees. A long press selects the word under it by itself: there the
		// start of the touch decides.
		if (by === "mouse" && this.#sink.held()) {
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

/** Whether the modifier keys of `event` are the ones that open a link, and no other. */
function opens({ ctrlKey, metaKey, shiftKey, altKey }: MouseEvent): boolean {
	return (APPLE ? metaKey && !ctrlKey : ctrlKey && !metaKey) && !shiftKey && !altKey;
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
