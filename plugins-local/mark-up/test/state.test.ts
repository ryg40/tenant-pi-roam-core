// What undo takes back, which piece lies above which, and what a cut that is thrown away becomes: rules of `state.ts`
// alone, so no page is needed.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	choose,
	crop,
	type Editing,
	lift,
	move,
	nextId,
	nudge,
	piecesOf,
	type Rect,
	redo,
	remove,
	resize,
	start,
	toBack,
	toFront,
	turn,
	undo,
} from "../state.ts";

const CARD: Rect = { x: 100, y: 100, w: 200, h: 100 };
const OTHER: Rect = { x: 500, y: 100, w: 200, h: 100 };

/** Cuts `from` out, as the editor does it. */
function cut(editing: Editing, from: Rect): Editing {
	// The state only hands the pixels on, and there is no canvas without a page.
	const pixels = {} as HTMLCanvasElement;
	const { x, y } = from;
	return lift(editing, {
		...{ kind: "piece", id: nextId(editing), from, x, y, turns: 0 },
		...{ isMirrored: false, isCut: true, fill: "#fff", pixels },
	});
}

const orderOf = ({ now }: Editing) => piecesOf(now.items).map(({ from }) => from);

describe("undo", () => {
	it("takes back a cut and its first move together, and the next move alone", () => {
		const empty = start(1000, 800);
		const placed = move(cut(empty, CARD), 300, 0);
		const again = move(placed, 0, 50);
		assert.deepEqual(undo(again).now, placed.now);
		assert.deepEqual(undo(undo(again)).now, empty.now);
		// The press of the drag chooses the piece once more.
		const pressed = choose(cut(empty, CARD), { kind: "item", id: 1 });
		assert.deepEqual(undo(move(pressed, 300, 0)).now, empty.now);
		assert.deepEqual(redo(redo(undo(undo(again)))).now, again.now);
	});

	it("takes back a turn of an uncut part with its cut", () => {
		const empty = start(1000, 800);
		assert.deepEqual(undo(turn(cut(empty, CARD))).now, empty.now);
	});

	it("takes back the moves with the arrow keys that follow each other at once", () => {
		const placed = move(cut(start(1000, 800), CARD), 300, 0);
		const nudged = nudge(nudge(nudge(placed, 10, 0), 10, 0), 0, 10);
		assert.deepEqual(undo(nudged).now, placed.now);
	});
});

describe("the order of pieces", () => {
	it("puts a piece in front of all others, or behind them, and a move does not change that", () => {
		const both = cut(cut(start(1000, 800), CARD), OTHER);
		const behind = move(toBack(both), 10, 10);
		assert.deepEqual(orderOf(behind), [OTHER, CARD]);
		assert.deepEqual(orderOf(toFront(behind)), [CARD, OTHER]);
	});
});

it("puts a cross on the old place of a part that was cut and then removed", () => {
	const removed = remove(move(cut(start(1000, 800), CARD), 300, 0));
	assert.deepEqual(removed.now.items, [{ kind: "cross", id: 1, rect: CARD }]);
});

it("keeps a rectangle that the keys move and size inside the part that is left of the picture", () => {
	const cropped = crop(start(1000, 800), CARD);
	const grown = resize(choose(cropped, { kind: "rect", rect: { x: 150, y: 120, w: 50, h: 50 } }), 900, 0);
	assert.deepEqual(nudge(grown, -500, 0).chosen, { kind: "rect", rect: { x: 100, y: 120, w: 150, h: 50 } });
});
