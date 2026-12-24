// Which rows of a terminal count as one address: never two addresses, and never a part of one.

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { it } from "node:test";
import { Ghostty } from "../engine/ghostty.ts";
import { textAround } from "../link-reading.ts";
import { addressAt } from "../link-target.ts";

const ghostty = await Ghostty.load(
	await readFile(new URL("../engine/vendor/ghostty/ghostty-vt.wasm", import.meta.url)),
);
const colors = { foreground: 0xffffff, background: 0, cursor: 0xffffff, palette: Array.from({ length: 16 }, () => 0) };

/** The address at the third cell of `row` when a terminal of 40 columns shows `lines`. */
function addressIn(lines: readonly string[], row: number): string | undefined {
	const vt = ghostty.terminal({ cols: 40, rows: 300, scrollback: 0, colors });
	vt.write(new TextEncoder().encode(lines.join("\r\n")));
	const around = textAround(ghostty, vt, 2, row);
	vt.free();
	return around && addressAt(around.text, around.spots[around.at]!.start)?.text;
}

const FULL = `https://x.example/${"a".repeat(22)}`;

it("two addresses, or an address and another word, in two lines stay two", () => {
	assert.equal(addressIn([FULL, "https://y.example/b"], 0), FULL);
	assert.equal(addressIn([FULL, "https://y.example/b"], 1), "https://y.example/b");
	assert.equal(addressIn([FULL, `https://y.example/${"b".repeat(22)}`], 0), FULL);
	for (const next of ["Done. next", "Done.", "y.example/b", "-".repeat(40)])
		assert.equal(addressIn([FULL, next], 0), FULL, next);
});

it("an address that a program broke over full lines is one", () => {
	const lines = [FULL, "b".repeat(40), "c=1"];
	for (const row of [0, 1, 2]) assert.equal(addressIn(lines, row), lines.join(""));
});

it("an address is whole from each of its rows, or no link when it runs on behind what is read", () => {
	const long = `https://x.example/${"a".repeat(1500)}/end`;
	for (const row of [0, 20, 37]) assert.equal(addressIn([long], row), long);
	const longer = `https://x.example/${"a".repeat(5000)}?to=https://y.example/${"b".repeat(5000)}`;
	for (const row of [0, 60, 130, 240]) assert.equal(addressIn([longer], row), undefined, `row ${row}`);
});
