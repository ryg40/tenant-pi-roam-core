// What the terminals of the page read of its look, each value measured once: the palette, and the cell of a font. Both are
// thrown away when the look can have changed: a font arrives, the zoom, the text size or the colours change. Kept only
// while a terminal follows the look, because nobody would hear of a change otherwise.

import type { CellSize } from "./screen.ts";
import { type TerminalPalette, terminalPalette } from "./terminal-palette.ts";
import { pageColorsOf, watchTheme } from "./terminal-theme.ts";

/** The most values of one kind: a page has one font size, or one more for each place that sets its own. */
const MOST = 8;

const cells = new Map<string, CellSize>();
const palettes = new Map<string, TerminalPalette>();

/** The terminals that follow the look. */
const following = new Set<() => void>();
let unwatch: (() => void) | undefined;

/** The palette of the terminal whose rows are in `root`. */
export function paletteOf(root: ShadowRoot): TerminalPalette {
	const style = getComputedStyle(root.host);
	// A part of the page can have colours of its own.
	const key = `${style.getPropertyValue("--semantic-color-text-primary")}|${style.getPropertyValue("--semantic-color-background-canvas")}`;
	return palettes.get(key) ?? keep(palettes, key, terminalPalette(pageColorsOf(root)));
}

/** The cell in the font of `element`, from `measure` when it is not known. */
export function knownCell(element: HTMLElement, measure: () => CellSize): CellSize {
	// A part of the page can have a text size of its own.
	const font = fontOf(element);
	const key = `${font}|${getComputedStyle(element).lineHeight}`;
	const known = cells.get(key);
	if (known !== undefined) return known;
	const cell = measure();
	// Measured in the font that stands in for one on its way.
	return isFontThere(font) ? keep(cells, key, cell) : cell;
}

/** Whether `font` is there. While it loads, `check` alone says so too in WebKit, about the font that stands in for it. */
export function isFontThere(font: string): boolean {
	return document.fonts.status !== "loading" && document.fonts.check(font);
}

/** The font of `element`, as `document.fonts` takes it. */
export function fontOf(element: HTMLElement): string {
	const { fontWeight, fontSize, fontFamily } = getComputedStyle(element);
	return `${fontWeight} ${fontSize} ${fontFamily}`;
}

/** Calls `changed` whenever the look may have changed, after the old values are thrown away. Answers its end. */
export function followLook(changed: () => void): () => void {
	following.add(changed);
	unwatch ??= watchLook(() => {
		forget();
		for (const each of [...following]) each();
	});
	return () => {
		following.delete(changed);
		if (following.size > 0) return;
		unwatch?.();
		unwatch = undefined;
		forget();
	};
}

function forget(): void {
	cells.clear();
	palettes.clear();
}

function keep<T>(values: Map<string, T>, key: string, value: T): T {
	if (following.size === 0) return value;
	if (values.size >= MOST) values.clear();
	values.set(key, value);
	return value;
}

function watchLook(changed: () => void): () => void {
	const root = document.documentElement;
	const over = new AbortController();
	const { signal } = over;
	const unwatchTheme = watchTheme(changed);
	let { fontSize } = root.style;
	const marks = new MutationObserver((records) => {
		// Pi's text size is in this style, and an open dialog changes the style too.
		const isOther =
			root.style.fontSize === fontSize && records.every(({ attributeName }) => attributeName === "style");
		fontSize = root.style.fontSize;
		if (!isOther) changed();
	});
	marks.observe(root, { attributeFilter: ["data-torch-light", "style"] });
	document.fonts.addEventListener("loadingdone", changed, { signal });
	/** The query is true for one zoom only. */
	const watchZoom = () => {
		const zoomed = () => {
			watchZoom();
			changed();
		};
		matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener("change", zoomed, { once: true, signal });
	};
	watchZoom();
	return () => {
		over.abort();
		unwatchTheme();
		marks.disconnect();
	};
}
