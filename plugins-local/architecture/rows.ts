// The lines of a view from top to bottom, records and the heads of their groups, with their places: so the page draws
// only the ones that show, however many there are.

import { groupedBy, shownBy } from "./core/query.ts";
import type { Field, RecordRow, Value, View } from "./core/types.ts";
import type { Names } from "./core/values.ts";

/** One line. `n` counts the records of the whole view from 1. */
export type Line =
	| {
			readonly kind: "group";
			readonly id: string;
			readonly top: number;
			readonly field: Field;
			readonly value: Value | null;
			readonly count: number;
			readonly isFolded: boolean;
	  }
	| {
			readonly kind: "record";
			readonly id: string;
			readonly top: number;
			readonly record: RecordRow;
			readonly n: number;
	  }
	| { readonly kind: "add"; readonly id: string; readonly top: number; readonly value: Value | null };

/** The heights of the lines in pixels. */
export type Heights = { readonly group: number; readonly record: number; readonly add: number };

/** All lines of a view. */
export type Lines = {
	readonly lines: readonly Line[];
	/** The height of all lines together. */
	readonly height: number;
	/** The records that the view shows, also those in folded groups. */
	readonly count: number;
	/** The keys of all groups. */
	readonly groups: readonly string[];
};

/** The lines of `view` for the records of its table. */
export function linesOf(
	{ config }: View,
	fields: readonly Field[],
	records: readonly RecordRow[],
	names: Names,
	search: string,
	folded: readonly string[],
	heights: Heights,
): Lines {
	const shown = shownBy(config, fields, records, names, search);
	const lines: Line[] = [];
	let top = 0;
	let n = 0;
	const addRecords = (all: readonly RecordRow[], value: Value | null, key: string) => {
		for (const record of all) {
			n += 1;
			lines.push({ kind: "record", id: `r${record.id}`, top, record, n });
			top += heights.record;
		}
		if (heights.add === 0) return;
		lines.push({ kind: "add", id: `a${key}`, top, value });
		top += heights.add;
	};
	const field = fields.find(({ id }) => id === config.group);
	if (field === undefined) {
		addRecords(shown, null, "");
		return { lines, height: top, count: shown.length, groups: [] };
	}
	const groups = groupedBy(field, shown, names);
	for (const { key, value, given, records: all } of groups) {
		const isFolded = folded.includes(key);
		lines.push({ kind: "group", id: `g${key}`, top, field, value, count: all.length, isFolded });
		top += heights.group;
		if (isFolded) n += all.length;
		else addRecords(all, given, key);
	}
	return { lines, height: top, count: shown.length, groups: groups.map(({ key }) => key) };
}

/** The lines between two places. */
export function linesBetween(lines: readonly Line[], from: number, to: number): readonly Line[] {
	return lines.slice(Math.max(0, indexAt(lines, from) - 1), indexAt(lines, to) + 1);
}

/** The index of the first line that starts at `place` or below it. */
function indexAt(lines: readonly Line[], place: number): number {
	let [low, high] = [0, lines.length];
	while (low < high) {
		const middle = (low + high) >> 1;
		if (lines[middle]!.top < place) low = middle + 1;
		else high = middle;
	}
	return low;
}
