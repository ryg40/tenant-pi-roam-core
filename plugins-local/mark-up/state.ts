// What stands on the picture, what is chosen, and what each act of a person changes. It needs no page. All places are in
// pixels of the pasted picture. A state never changes: undo takes the one before.

export type Point = { readonly x: number; readonly y: number };
export type Rect = Point & { readonly w: number; readonly h: number };

/** A part of the picture that was cut or copied. */
export type Piece = {
	readonly kind: "piece";
	readonly id: number;
	/** Where its pixels came from. */
	readonly from: Rect;
	/** Its left top corner as long as it is not turned. A turn goes around the middle and leaves this alone. */
	readonly x: number;
	readonly y: number;
	/** Quarter turns to the right, 0 to 3, after `isMirrored`. */
	readonly turns: number;
	/** Whether left and right changed places, before the turns. */
	readonly isMirrored: boolean;
	/** A cut leaves a hole, a copy does not. */
	readonly isCut: boolean;
	/** The colour of the hole. */
	readonly fill: string;
	readonly pixels: HTMLCanvasElement;
};
/** Something to remove. It stays on the picture, or the agent would not see what is meant. */
export type Cross = { readonly kind: "cross"; readonly id: number; readonly rect: Rect };
export type Box = { readonly kind: "box"; readonly id: number; readonly rect: Rect; readonly words: string };
/** Goes from its words at `a` to the thing at `b`. */
export type Arrow = {
	readonly kind: "arrow";
	readonly id: number;
	readonly a: Point;
	readonly b: Point;
	readonly words: string;
};
export type Text = { readonly kind: "text"; readonly id: number; readonly at: Point; readonly words: string };

/** A mark that takes words. */
export type Mark = Box | Arrow | Text;
export type Item = Piece | Cross | Mark;

/** The picture with all that was done to it. The later one of two pieces in `items` lies above the other. */
export type State = { readonly crop: Rect; readonly items: readonly Item[] };

export type Chosen =
	| { readonly kind: "nothing" }
	/** A rectangle that waits for what happens with it. */
	| { readonly kind: "rect"; readonly rect: Rect }
	| { readonly kind: "item"; readonly id: number };

export type Editing = {
	/** The size of the whole picture. */
	readonly size: Rect;
	readonly past: readonly State[];
	readonly now: State;
	readonly future: readonly State[];
	readonly chosen: Chosen;
	/**
	 * What the next act belongs to, so that one undo takes both: a cut and the first act on its piece, or moves with the
	 * arrow keys that follow each other.
	 */
	readonly joins: "cut" | "moves" | undefined;
};

const NOTHING: Chosen = { kind: "nothing" };

/** The smallest side of a rectangle that the keys change. */
const RECT_MIN = 10;

/** A picture of `w` times `h` pixels with nothing done to it. */
export function start(w: number, h: number): Editing {
	const size: Rect = { x: 0, y: 0, w, h };
	return { size, past: [], now: { crop: size, items: [] }, future: [], chosen: NOTHING, joins: undefined };
}

/** Whether anything was done to the picture. */
export function isChanged({ now, size }: Editing): boolean {
	return now.items.length > 0 || now.crop.w !== size.w || now.crop.h !== size.h;
}

/** To choose the item that is chosen already changes nothing: its cut still waits for the first move. */
export function choose(editing: Editing, chosen: Chosen): Editing {
	if (chosen.kind === "item" && chosen.id === chosenItem(editing)?.id) return editing;
	return { ...editing, chosen, joins: undefined };
}

/** Chooses the item after the chosen one, so that the keys reach each of them. */
export function chooseNext(editing: Editing): Editing {
	const items = editing.now.items.filter((item) => isSeen(item, editing.now.crop));
	const at = items.findIndex(({ id }) => id === chosenItem(editing)?.id);
	const next = items[(at + 1) % items.length];
	return next === undefined ? editing : choose(editing, { kind: "item", id: next.id });
}

export function chosenItem({ now, chosen }: Editing): Item | undefined {
	return chosen.kind === "item" ? now.items.find(({ id }) => id === chosen.id) : undefined;
}

/** The id for the next item. A later item has a higher one. */
export function nextId({ now }: Editing): number {
	return Math.max(0, ...now.items.map(({ id }) => id)) + 1;
}

/** Adds a mark or a cross. */
export function add(editing: Editing, item: Mark | Cross): Editing {
	return commit(editing, [...editing.now.items, item], NOTHING);
}

/** Adds a piece that was just cut or copied, above all others, and chooses it. */
export function lift(editing: Editing, piece: Piece): Editing {
	const chosen: Chosen = { kind: "item", id: piece.id };
	return { ...commit(editing, [...editing.now.items, piece], chosen), joins: "cut" };
}

/** Moves the chosen item, as a drag does. */
export function move(editing: Editing, dx: number, dy: number): Editing {
	return moveBy(editing, dx, dy, editing.joins === "cut");
}

/** Moves the chosen item or rectangle by a press of a key. */
export function nudge(editing: Editing, dx: number, dy: number): Editing {
	if (editing.chosen.kind === "rect") {
		const { rect } = editing.chosen;
		const { crop } = editing.now;
		const x = Math.max(crop.x, Math.min(crop.x + crop.w - rect.w, rect.x + dx));
		const y = Math.max(crop.y, Math.min(crop.y + crop.h - rect.h, rect.y + dy));
		return choose(editing, { kind: "rect", rect: { ...rect, x, y } });
	}
	return { ...moveBy(editing, dx, dy, editing.joins !== undefined), joins: "moves" };
}

function moveBy(editing: Editing, dx: number, dy: number, isJoined: boolean): Editing {
	const item = chosenItem(editing);
	return item === undefined ? editing : change(editing, moved(item, dx, dy), isJoined);
}

/** Makes the chosen rectangle larger or smaller at its right and lower side. */
export function resize(editing: Editing, dw: number, dh: number): Editing {
	if (editing.chosen.kind !== "rect") return editing;
	const { rect } = editing.chosen;
	const next = { ...rect, w: Math.max(RECT_MIN, rect.w + dw), h: Math.max(RECT_MIN, rect.h + dh) };
	return choose(editing, { kind: "rect", rect: inside(next, editing.now.crop) });
}

/** Turns the chosen piece a quarter to the right, around its middle. */
export function turn(editing: Editing): Editing {
	return changePiece(editing, (piece) => ({ ...piece, turns: (piece.turns + 1) % 4 }));
}

/** Lets left and right of the chosen piece change places, as it stands now. */
export function mirror(editing: Editing): Editing {
	// A mirror after a turn to the right is the same as a turn to the left after the mirror.
	return changePiece(editing, (piece) => ({
		...piece,
		turns: (4 - piece.turns) % 4,
		isMirrored: !piece.isMirrored,
	}));
}

/** Puts the chosen piece above all other pieces. */
export function toFront(editing: Editing): Editing {
	const item = chosenItem(editing);
	return item?.kind === "piece" ? reorder(editing, [...others(editing, item), item]) : editing;
}

/** Puts the chosen piece below all other pieces. */
export function toBack(editing: Editing): Editing {
	const item = chosenItem(editing);
	return item?.kind === "piece" ? reorder(editing, [item, ...others(editing, item)]) : editing;
}

/** Takes the pieces in the order of `items`. No step for undo when they lie so already. */
function reorder(editing: Editing, items: readonly Item[]): Editing {
	const [now, next] = [piecesOf(editing.now.items), piecesOf(items)];
	return next.every((piece, at) => piece === now[at]) ? editing : commit(editing, items, editing.chosen);
}

/** The pieces from the lowest to the highest. */
export function piecesOf(items: State["items"]): readonly Piece[] {
	return items.filter((item) => item.kind === "piece");
}

/** Marks the chosen rectangle as something to remove, or takes the chosen item away. */
export function remove(editing: Editing): Editing {
	if (editing.chosen.kind === "rect")
		return add(editing, { kind: "cross", id: nextId(editing), rect: editing.chosen.rect });
	const item = chosenItem(editing);
	if (item === undefined) return editing;
	const left = others(editing, item);
	// Cut and then removed means "take this out": it comes back with a cross, so that the agent sees what is meant.
	const isOut = item.kind === "piece" && item.isCut;
	return commit(editing, isOut ? [...left, { kind: "cross", id: item.id, rect: item.from }] : left, NOTHING);
}

/** Leaves only `rect` of the picture. */
export function crop(editing: Editing, rect: Rect): Editing {
	const { items } = editing.now;
	return { ...commit(editing, items, NOTHING), now: { crop: rect, items } };
}

export function undo(editing: Editing): Editing {
	const { past, now, future } = editing;
	const last = past.at(-1);
	if (last === undefined) return editing;
	return {
		...editing,
		past: past.slice(0, -1),
		now: last,
		future: [now, ...future],
		chosen: NOTHING,
		joins: undefined,
	};
}

export function redo(editing: Editing): Editing {
	const { past, now, future } = editing;
	const [next, ...rest] = future;
	if (next === undefined) return editing;
	return { ...editing, past: [...past, now], now: next, future: rest, chosen: NOTHING, joins: undefined };
}

/** The rectangle between two corners, in whole pixels. */
export function between(a: Point, b: Point): Rect {
	const [x, y] = [Math.round(Math.min(a.x, b.x)), Math.round(Math.min(a.y, b.y))];
	return { x, y, w: Math.round(Math.max(a.x, b.x)) - x, h: Math.round(Math.max(a.y, b.y)) - y };
}

/** The part of `rect` that lies in `place`. */
export function inside(rect: Rect, place: Rect): Rect {
	const a = { x: Math.max(place.x, rect.x), y: Math.max(place.y, rect.y) };
	const b = { x: Math.min(place.x + place.w, rect.x + rect.w), y: Math.min(place.y + place.h, rect.y + rect.h) };
	return b.x <= a.x || b.y <= a.y ? { ...a, w: 0, h: 0 } : between(a, b);
}

export function contains({ x, y, w, h }: Rect, point: Point): boolean {
	return point.x >= x && point.y >= y && point.x <= x + w && point.y <= y + h;
}

/**
 * Whether the part `crop` shows anything of `item`: what lies wholly outside is not drawn and not explained. A text always
 * counts, as only its label knows its size (`labels.ts`).
 */
export function isSeen(item: Item, crop: Rect): boolean {
	const meets = (rect: Rect) => inside(rect, crop).w > 0;
	switch (item.kind) {
		case "piece": {
			const [old, stand] = [item.from, standOf(item)];
			return meets(stand) || (item.isCut && meets(old)) || crosses(middleOf(old), middleOf(stand), crop);
		}
		case "cross":
		case "box":
			return meets(item.rect);
		case "arrow":
			return crosses(item.a, item.b, crop);
		case "text":
			return true;
	}
}

/** Whether the line from `a` to `b` goes through `rect`. */
function crosses(a: Point, b: Point, { x, y, w, h }: Rect): boolean {
	// The shares of the way at which the line comes into `rect` and leaves it, for one direction.
	const within = (from: number, to: number, low: number, high: number): readonly [number, number] => {
		if (from === to) return from >= low && from <= high ? [0, 1] : [1, 0];
		const ends = [(low - from) / (to - from), (high - from) / (to - from)] as const;
		return [Math.min(...ends), Math.max(...ends)];
	};
	const [across, down] = [within(a.x, b.x, x, x + w), within(a.y, b.y, y, y + h)];
	return Math.max(0, across[0], down[0]) <= Math.min(1, across[1], down[1]);
}

/** The middle point of a rectangle. */
export function middleOf({ x, y, w, h }: Rect): Point {
	return { x: x + w / 2, y: y + h / 2 };
}

/** Where a piece stands now. */
export function standOf({ from: { w, h }, x, y, turns }: Piece): Rect {
	if (turns % 2 === 0) return { x, y, w, h };
	// Whole pixels, or the piece would be blurred.
	const by = Math.floor((w - h) / 2);
	return { x: x + by, y: y - by, w: h, h: w };
}

/** Whether a piece stands in another way than where it came from. A copy that was never moved shows nothing. */
export function isMoved({ from, x, y, turns, isMirrored }: Piece): boolean {
	return x !== from.x || y !== from.y || turns !== 0 || isMirrored;
}

function moved<I extends Item>(item: I, dx: number, dy: number): Item {
	const by = <P extends Point>(point: P): P => ({ ...point, x: point.x + dx, y: point.y + dy });
	switch (item.kind) {
		case "piece":
			return { ...item, x: Math.round(item.x + dx), y: Math.round(item.y + dy) };
		case "cross":
		case "box":
			return { ...item, rect: by(item.rect) };
		case "arrow":
			return { ...item, a: by(item.a), b: by(item.b) };
		case "text":
			return { ...item, at: by(item.at) };
	}
}

function changePiece(editing: Editing, to: (piece: Piece) => Piece): Editing {
	const item = chosenItem(editing);
	return item?.kind === "piece" ? change(editing, to(item), editing.joins === "cut") : editing;
}

/** Puts `item` in the place of the one with its id: as a part of the last step, or as a step of its own. */
function change(editing: Editing, item: Item, isJoined: boolean): Editing {
	const items = editing.now.items.map((old) => (old.id === item.id ? item : old));
	if (isJoined) return { ...editing, now: { ...editing.now, items }, joins: undefined };
	return commit(editing, items, editing.chosen);
}

function others({ now }: Editing, item: Item): readonly Item[] {
	return now.items.filter((other) => other !== item);
}

/** A new step with `items`. */
function commit(editing: Editing, items: readonly Item[], chosen: Chosen): Editing {
	const { past, now } = editing;
	return { ...editing, past: [...past, now], now: { ...now, items }, future: [], chosen, joins: undefined };
}
