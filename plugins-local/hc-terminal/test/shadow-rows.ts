// What the page tests read of a terminal's rows, which are in the shadow root of its screen, and the browser's selection
// there: jsdom selects nothing in a shadow root and has no `getComposedRanges`.

/** The shadow root with the rows of the terminal at `address`, else of the first one of the page. */
export function rowsOf(address?: string): ShadowRoot | undefined {
	const terminal = address === undefined ? "" : `[data-hc-terminal="${address}"] `;
	return document.querySelector(`${terminal}[data-hc-terminal-screen]`)?.shadowRoot ?? undefined;
}

/** The layer of the guessed letters of the same terminal, whose rows are there. */
export function guessLayerOf(address?: string): HTMLElement | null {
	return rowsOf(address)!.querySelector<HTMLElement>("[data-hc-guess-layer]");
}

/** What the browser has selected in the rows. A live range: it collapses when its row is drawn anew, as in a browser. */
let selected: Range | undefined;

/** Selects what lies between two places in the rows, as a finger does: the page is only told that something changed. */
export function selectInRows(start: Node, from: number, end: Node, to: number): void {
	selected = document.createRange();
	selected.setStart(start, from);
	selected.setEnd(end, to);
	document.dispatchEvent(new Event("selectionchange"));
}

/** The text that the browser still has selected in the rows. */
export const selectedInRows = () => selected?.toString() ?? "";

/** The selection as Chromium tells it: the places in the rows only to who names their root, else the place of its host. */
function composedRanges(shadowRoots: readonly ShadowRoot[]): StaticRange[] {
	if (selected === undefined) return [];
	const root = selected.startContainer.getRootNode() as ShadowRoot;
	if (shadowRoots.includes(root)) return [new StaticRange(selected)];
	const parent = root.host.parentNode!;
	const at = [...parent.childNodes].indexOf(root.host);
	return [new StaticRange({ startContainer: parent, startOffset: at, endContainer: parent, endOffset: at + 1 })];
}

/** Puts both into the page of a test, after `pageStandIns`. */
export function standInSelection(): void {
	selected = undefined;
	const selection = window.getSelection()!;
	const removeAll = selection.removeAllRanges.bind(selection);
	selection.getComposedRanges = (options) => composedRanges(options?.shadowRoots ?? []);
	selection.removeAllRanges = () => {
		selected = undefined;
		removeAll();
	};
}
