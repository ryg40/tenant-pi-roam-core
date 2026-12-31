// Pure cell, border, box, cursor, wrap-match and menu helpers for `typed-guess.ts`.

import { type Cell, FAINT, INVERSE, INVISIBLE } from "./ghostty.ts";

export type CursorMode = "hw" | "hidden";
export type Grid = { rows: (readonly Cell[] | undefined)[]; cols: number; pal: { fg: number; bg: number } };
export type BoxView = { y: number; x: number; top: number; bot: number; limit: number; mode: CursorMode };
export type MenuBaseline = { bg: number; rows: (readonly Cell[] | undefined)[]; status: number | undefined };
/** `from` and `end`: the columns of `part`. A character can take two cells or two UTF-16 units: no length is a column. */
export type BoxRow = { readonly r: number; readonly from: number; readonly end: number; readonly part: string };
/** Where a line starts: behind `prefix`, in column `from` of row `rowOff` of the box. */
export type LineStart = { readonly rowOff: number; readonly prefix: string; readonly from: number };
export type RecoverMatch = LineStart & { readonly before: string };

const MENU_OFFSETS = [-5, -4, -3, -2, 2, 3, 4, 5] as const;
const MASK_CHARS = new Set("*.•●∙◦◉");
const BORDER_CHARS = new Set("─━═┌┐└┘├┤╭╮╰╯│┃║-=");
const SIDE_BORDERS = new Set("│┃║");
const ALLOWED_CHAR = /^[\x20-\x7e\u00c0-\u00d6\u00d8-\u00f6\u00f8-\u024f]$/;
const PURE_BORDER = /^[─━═┌┐└┘├┤╭╮╰╯│┃║\-=\s]+$/;
/** The prompts that the known agents draw. Pi draws none. */
const EMPTY_PREFIX = /^(?:[│┃║]\s*)?\s*(?:[>❯›]\s*)?$/;
const LEADING_PROMPT = /^(?:[│┃║]\s*)?(?:[>❯›]\s+)/;
const MENU_MARKER = /^\s*(?:[│┃║]\s*)?[→❯›>●]\s+\S/;

const isBlank = (t: string): boolean => t === "" || t === " " || t === "\u00a0";
export const isAllowedChar = (t: string): boolean => t.length === 1 && ALLOWED_CHAR.test(t);
export const hasConfirming = (s: string): boolean => [...s].some((c) => !isBlank(c) && !MASK_CHARS.has(c));
export const isHidden = (c: Cell, p: Grid["pal"], faint = false): boolean =>
	(c.flags & INVISIBLE) !== 0 ||
	(faint && (c.flags & FAINT) !== 0) ||
	((c.fg !== -1 || c.bg !== -1) && (c.fg === -1 ? p.fg : c.fg) === (c.bg === -1 ? p.bg : c.bg));
const isHi = (c: Cell, bg: number, p: Grid["pal"]): boolean =>
	c.width > 0 && !isBlank(c.text) && !isHidden(c, p) && ((c.flags & INVERSE) !== 0 || (c.bg !== -1 && c.bg !== bg));
const sameHi = (a: Cell, b: Cell): boolean =>
	a.text === b.text && a.fg === b.fg && a.bg === b.bg && (a.flags & INVERSE) === (b.flags & INVERSE);
const isBlankTail = (row: readonly Cell[], from: number, limit: number): boolean => {
	for (let x = from; x < Math.min(row.length, limit); x++)
		if (row[x]!.width === 0 || !isBlank(row[x]!.text) || (row[x]!.flags & INVERSE) !== 0) return false;
	return true;
};
const isGhostRow = (row: readonly Cell[], i: number, end: number): boolean => {
	if (!EMPTY_PREFIX.test(rowText(row, 0, i))) return false;
	let hasFaint = false;
	for (let x = i + 1; x < end; x++) {
		const d = row[x]!;
		if ((d.flags & INVERSE) !== 0 || (!isBlank(d.text) && (d.flags & FAINT) === 0)) return false;
		hasFaint ||= !isBlank(d.text);
	}
	return isBlank(row[i]!.text) || (row[i]!.flags & FAINT) !== 0 || ((row[i]!.flags & INVERSE) !== 0 && hasFaint);
};
const rowLimit = (row: readonly Cell[], cols: number): number => {
	const w = Math.min(row.length, cols);
	for (let x = w - 1; x >= 0; x--) if (!isBlank(row[x]!.text)) return SIDE_BORDERS.has(row[x]!.text) ? x : w;
	return w;
};
const menuMarker = (row: readonly Cell[] | undefined, cols: number): string | undefined => {
	const t = row ? rowText(row, 0, cols).trimEnd() : "";
	return MENU_MARKER.test(t) ? t : undefined;
};

export function rowText(row: readonly Cell[], from: number, to: number): string {
	let out = "";
	for (let x = from; x < Math.min(row.length, to); x++)
		out += row[x]!.text === "" || row[x]!.text === "\u00a0" ? " " : row[x]!.text;
	return out;
}

export const isVisibleSpan = (g: Grid, row: readonly Cell[], from: number, to: number): boolean => {
	if (from < 0 || to > row.length) return false;
	for (let x = from; x < to; x++) if (isHidden(row[x]!, g.pal, true)) return false;
	return true;
};
export const isEmptyBox = (g: Grid, box: BoxView): boolean =>
	box.bot - box.top === 2 && EMPTY_PREFIX.test(rowText(g.rows[box.y]!, 0, box.x));
export const promptText = (s: string): string => LEADING_PROMPT.exec(s)?.[0] ?? "";

function isBorderRow(row: readonly Cell[] | undefined, cols: number): boolean {
	const s = row === undefined ? "" : rowText(row, 0, cols).trim();
	if (s.length < 3) return false;
	if (PURE_BORDER.test(s)) return s.replaceAll(" ", "").length >= 3;
	const horiz = s.match(/[─━═]/g)?.length ?? 0;
	return BORDER_CHARS.has(s[0]!) && BORDER_CHARS.has(s.at(-1)!) && horiz >= Math.max(6, Math.floor(cols / 3));
}

function boxAt(g: Grid, y: number, x: number, limit: number, mode: CursorMode): BoxView | undefined {
	let top = -1;
	for (let r = y - 1; r >= 0 && top < 0; r--) if (isBorderRow(g.rows[r], g.cols)) top = r;
	if (top < 0) return undefined;
	for (let r = y + 1; r < g.rows.length; r++) {
		if (isBorderRow(g.rows[r], g.cols)) return { y, x, top, bot: r, limit, mode };
		if (g.rows[r] !== undefined && !isBlankTail(g.rows[r]!, 0, rowLimit(g.rows[r]!, g.cols))) return undefined;
	}
	return undefined;
}

/** The input box with the cursor in it: with its text up to the cursor, else empty with a grey suggestion. */
export function findBox(g: Grid, cursor: { readonly x: number; readonly y: number } | undefined): BoxView | undefined {
	if (g.cols === 0) return undefined;
	for (const ghost of [false, true]) {
		if (cursor !== undefined) {
			const row = g.rows[cursor.y];
			const lim = row ? rowLimit(row, g.cols) : 0;
			const end = row ? Math.min(row.length, lim) : 0;
			const ok =
				row &&
				cursor.x >= 0 &&
				cursor.x < lim &&
				(ghost ? isGhostRow(row, cursor.x, end) : isBlankTail(row, cursor.x, end));
			const box = ok ? boxAt(g, cursor.y, cursor.x, lim, "hw") : undefined;
			if (box && (!ghost || box.bot - box.top === 2)) return box;
			continue;
		}
		let match: BoxView | undefined;
		let dup = false;
		for (let y = 1; y < g.rows.length - 1 && !dup; y++) {
			const row = g.rows[y];
			if (!row) continue;
			const lim = rowLimit(row, g.cols);
			const end = Math.min(row.length, lim);
			let x = -1;
			for (let i = 0; i < end; i++) {
				const inv = (k: number) => k >= 0 && k < end && (row[k]!.flags & INVERSE) !== 0;
				if (!inv(i) || inv(i - 1) || inv(i + 1) || row[i]!.width === 0) continue;
				if (ghost ? isGhostRow(row, i, end) : isBlank(row[i]!.text) && isBlankTail(row, i + 1, end))
					x = x < 0 ? i : -2;
			}
			const box = x >= 0 ? boxAt(g, y, x, lim, "hidden") : undefined;
			if (!box || (ghost && box.bot - box.top !== 2)) continue;
			if (match) dup = true;
			else match = box;
		}
		if (match && !dup) return match;
	}
	return undefined;
}

/** The line behind the prompt of a shell: the row of the cursor with nothing behind it, as a box without borders. */
export function findPromptLine(g: Grid, cursor: { readonly x: number; readonly y: number } | undefined) {
	const row = cursor && g.rows[cursor.y];
	if (!row || !isBlankTail(row, cursor.x, g.cols)) return undefined;
	// Its height of one row is no empty box of an agent: nothing covers it at Enter.
	const box: BoxView = { y: cursor.y, x: cursor.x, top: cursor.y - 1, bot: cursor.y, limit: g.cols, mode: "hw" };
	return box;
}

function readRows(g: Grid, box: BoxView, firstY: number, from0: number, contX: number, vis = false) {
	const first = g.rows[firstY];
	if (!first) return undefined;
	const ch0 = rowText(first, 0, 1);
	const side = SIDE_BORDERS.has(ch0) ? ch0 : "";
	const out: BoxRow[] = [];
	for (let r = firstY; r <= box.y; r++) {
		const row = g.rows[r];
		if (!row) return undefined;
		let from = from0;
		if (r > firstY || from0 < 0) {
			const lead = rowText(row, 0, contX);
			const okSide = side !== "" && lead[0] === side;
			from = lead.trim() === "" || (okSide && lead.slice(1).trim() === "") ? contX : okSide ? 1 : 0;
		}
		const to = r === box.y ? box.x : box.limit;
		const end = Math.min(row.length, to);
		if (to < from || (vis && !isVisibleSpan(g, row, from, end))) return undefined;
		const raw = rowText(row, from, to);
		const part = r === box.y ? raw : raw.trimEnd();
		out.push({ r, from, end: end - (raw.length - part.length), part });
	}
	return out;
}

/** The rows of a line that starts at `start`; `undefined` when a part of it is hidden. */
export function readBox(g: Grid, box: BoxView, start: LineStart, contX: number): string[] | undefined {
	const y = box.top + 1 + start.rowOff;
	const row = y <= box.y ? g.rows[y] : undefined;
	if (!row || rowText(row, 0, start.from) !== start.prefix) return undefined;
	return readRows(g, box, y, start.from, contX, true)?.map((r) => r.part);
}

/** The rows of a line whose start is scrolled out of the box. */
export const readScrolled = (g: Grid, box: BoxView, contX: number): string[] | undefined =>
	readRows(g, box, box.top + 1, -1, contX, true)?.map((r) => r.part);

export const boxRows = (g: Grid, box: BoxView, contX: number) => readRows(g, box, box.top + 1, 0, contX);

export function matchRecover(g: Grid, rows: readonly BoxRow[], state: string): RecoverMatch | undefined {
	let pos = state.length;
	for (let i = rows.length - 1; i >= 0 && pos > 0; i--) {
		const { r, from, end, part } = rows[i]!;
		const row = g.rows[r]!;
		if (i < rows.length - 1) while (pos > 0 && state[pos - 1] === " ") pos -= 1;
		if (pos <= part.length) {
			const col = end - pos;
			if (pos > 0 && (!part.endsWith(state.slice(0, pos)) || !isVisibleSpan(g, row, col, end))) return undefined;
			let before = "";
			for (let j = 0; j < i; j++) before += rows[j]!.part;
			const prefix = rowText(row, 0, col);
			return { rowOff: i, prefix, from: col, before: before + part.slice(0, part.length - pos) };
		}
		if (!state.startsWith(part, pos - part.length) || !isVisibleSpan(g, row, from, end)) return undefined;
		pos -= part.length;
	}
	return undefined;
}

export function matchWrapped(parts: readonly string[], state: string): number[] | undefined {
	if (parts.length === 1) return state === parts[0] ? [0] : undefined;
	const last = parts.at(-1)!;
	if (!state.endsWith(last)) return undefined;
	let pos = state.length - last.length;
	const starts = new Array<number>(parts.length);
	starts[parts.length - 1] = pos;
	for (let i = parts.length - 2; i >= 0; i--) {
		const part = parts[i]!;
		while (pos > 0 && state[pos - 1] === " ") pos -= 1;
		if (pos < part.length || !state.startsWith(part, pos - part.length)) return undefined;
		starts[i] = pos -= part.length;
	}
	return starts;
}

export function makeMenuBaseline(g: Grid, box: BoxView): MenuBaseline {
	const bg = g.rows[box.y]?.[box.limit - 1]?.bg ?? -1;
	const rows = MENU_OFFSETS.map((dy) => g.rows[box.y + dy]);
	const idx = MENU_OFFSETS.findLastIndex(
		(dy, i) => dy > 0 && rows[i]?.some((c, x) => x < g.cols && isHi(c, bg, g.pal)),
	);
	return { bg, rows, status: idx >= 0 ? MENU_OFFSETS[idx] : undefined };
}

export function hasOpenMenu(
	g: Grid,
	y: number,
	limit: number,
	base: MenuBaseline,
	scope: "around" | "first-below" = "around",
): boolean {
	const curBg = g.rows[y]?.[limit - 1]?.bg ?? base.bg;
	return MENU_OFFSETS.some((dy, i) => {
		if (scope === "first-below" && dy !== 2) return false;
		const cur = g.rows[y + dy];
		const prev = base.rows[i];
		if (!cur || (cur === prev && curBg === base.bg)) return false;
		const cm = dy > 0 ? menuMarker(cur, g.cols) : undefined;
		if (cm !== undefined) {
			const pm = menuMarker(prev, g.cols);
			if (pm === undefined || (dy !== base.status && cm !== pm)) return true;
		}
		let curHas = false;
		let prevHas = false;
		let same = true;
		for (let x = 0; x < g.cols; x++) {
			const ha = cur[x] !== undefined && isHi(cur[x]!, curBg, g.pal);
			const hb = prev?.[x] !== undefined && isHi(prev[x]!, base.bg, g.pal);
			curHas ||= ha;
			prevHas ||= hb;
			if (ha !== hb || (ha && !sameHi(cur[x]!, prev![x]!))) same = false;
		}
		return curHas && (!prevHas || (dy !== base.status && !same));
	});
}
