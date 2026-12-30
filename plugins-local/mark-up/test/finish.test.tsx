// The picture that the agent gets, by its pixels: only a real browser draws, shrinks and packs one.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { liftOut } from "../draw.ts";
import { finish, NOTE } from "../finish.ts";
import type { Source } from "../source.ts";
import { add, crop, type Editing, lift, mirror, move, type Piece, type Rect, start, turn } from "../state.ts";
import { pictureOf, read } from "./pictures.ts";

const [GROUND, RED, GREEN, BLUE, YELLOW] = ["240,242,245", "200,0,0", "0,160,0", "0,0,200", "220,200,0"] as const;

/** The picture in `file`, as the editor holds it. */
async function sourceOf(file: File): Promise<Source> {
	const image = new Image();
	image.src = URL.createObjectURL(file);
	await image.decode();
	return { image, w: image.naturalWidth, h: image.naturalHeight, bitmap: await createImageBitmap(file) };
}

/** A plain ground with a card of four colours at `CARD`. */
const CARD: Rect = { x: 400, y: 400, w: 200, h: 100 };
const withCard = (w: number, h: number) =>
	pictureOf(w, h, (pen) => {
		const fill = (colour: string, x: number, y: number, w: number, h: number) => {
			pen.fillStyle = `rgb(${colour})`;
			pen.fillRect(x, y, w, h);
		};
		fill(GROUND, 0, 0, w, h);
		fill(RED, 400, 400, 100, 50);
		fill(GREEN, 500, 400, 100, 50);
		fill(BLUE, 400, 450, 100, 50);
		fill(YELLOW, 500, 450, 100, 50);
	});

/** Cuts the card out, with a little of the ground around it. */
function cutCard(source: Source, editing: Editing): Editing {
	const from = { x: CARD.x - 10, y: CARD.y - 10, w: CARD.w + 20, h: CARD.h + 20 };
	return lift(editing, {
		...{ kind: "piece", id: 1, from, x: from.x, y: from.y, turns: 0, isMirrored: false, isCut: true },
		...liftOut(source, editing.now, from),
	});
}

describe("the finished picture", () => {
	it("has the colour of the ground where a part was cut out, and the part at its new place", async () => {
		await componentPage({ builtIns: [] });
		const source = await sourceOf(await withCard(1600, 1000));
		const { picture } = finish(source, move(cutCard(source, start(1600, 1000)), 700, 300).now);
		const { at } = await read(picture);
		assert.deepEqual([at(450, 425), at(550, 475)], [GROUND, GROUND]);
		assert.deepEqual([at(1150, 725), at(1250, 775)], [RED, YELLOW]);
	});

	it("shows a moved part above the hole of a later cut", async () => {
		await componentPage({ builtIns: [] });
		const source = await sourceOf(await withCard(1600, 1000));
		const first = move(cutCard(source, start(1600, 1000)), 700, 300);
		// The ground below the new place of the card, taken away to the top.
		const from: Rect = { x: 1050, y: 650, w: 400, h: 250 };
		const later: Piece = {
			...{ kind: "piece", id: 2, from, x: from.x, y: from.y, turns: 0, isMirrored: false, isCut: true },
			...liftOut(source, first.now, from),
		};
		const both = move(lift(first, later), 0, -600);
		const { at } = await read(finish(source, both.now).picture);
		assert.deepEqual([at(1150, 725), at(1250, 775)], [RED, YELLOW]);
	});

	it("shows a turned and mirrored part so", async () => {
		await componentPage({ builtIns: [] });
		const source = await sourceOf(await withCard(1600, 1000));
		const cut = move(cutCard(source, start(1600, 1000)), 700, 200);
		// The middle of the card: a turn goes around it.
		const [x, y] = [1200, 650];
		const corners = async (editing: Editing) => {
			const { at } = await read(finish(source, editing.now).picture);
			return [at(x - 25, y - 50), at(x + 25, y - 50), at(x - 25, y + 50), at(x + 25, y + 50)];
		};
		assert.deepEqual(await corners(turn(cut)), [BLUE, RED, YELLOW, GREEN]);
		assert.deepEqual(await corners(mirror(turn(cut))), [RED, BLUE, GREEN, YELLOW]);
	});

	it("is at most 2000 pixels wide or high", async () => {
		await componentPage({ builtIns: [] });
		const source = await sourceOf(await withCard(3840, 2160));
		const { w, h } = await read(finish(source, start(3840, 2160).now).picture);
		assert.deepEqual([w, h], [2000, 1125]);
	});

	it("keeps each pixel of a large part that it was cropped to, and makes a small one twice as large", async () => {
		await componentPage({ builtIns: [] });
		const source = await sourceOf(await withCard(3840, 2160));
		const { picture } = finish(source, crop(start(3840, 2160), { x: 399, y: 399, w: 1200, h: 600 }).now);
		const { w, h, at } = await read(picture);
		assert.deepEqual([w, h], [1200, 600]);
		assert.deepEqual([at(0, 0), at(1, 1), at(100, 1), at(101, 1)], [GROUND, RED, RED, GREEN]);
		const small = await read(finish(source, crop(start(3840, 2160), CARD).now).picture);
		assert.deepEqual([small.w, small.h, small.at(150, 50), small.at(250, 150)], [400, 200, RED, YELLOW]);
	});

	it("shows and explains no mark that lies wholly outside the part that it was cropped to", async () => {
		await componentPage({ builtIns: [] });
		const source = await sourceOf(await withCard(1600, 1000));
		const words = "Make this wider";
		const crossed = add(start(1600, 1000), { kind: "cross", id: 1, rect: { x: 20, y: 100, w: 80, h: 40 } });
		const boxed = add(crossed, { kind: "box", id: 2, rect: { x: 20, y: 200, w: 80, h: 40 }, words });
		const pointed = add(boxed, { kind: "arrow", id: 3, a: { x: 20, y: 300 }, b: { x: 90, y: 320 }, words });
		const marked = add(pointed, { kind: "text", id: 4, at: { x: 20, y: 400 }, words });
		assert.equal(finish(source, marked.now).note, NOTE);
		const part: Rect = { x: 800, y: 50, w: 600, h: 500 };
		const { picture, note } = finish(source, crop(marked, part).now);
		assert.equal(note, "");
		const { w, h, at } = await read(picture);
		const seen = new Set<string>();
		for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) seen.add(at(x, y));
		assert.deepEqual([...seen], [GROUND]);
	});

	it("becomes a WebP when it is too large for a message as PNG", async () => {
		await componentPage({ builtIns: [] });
		const noise = await pictureOf(2000, 1200, (pen) => {
			const pixels = pen.createImageData(2000, 1200);
			for (let at = 0; at < pixels.data.length; at++) pixels.data[at] = at % 4 === 3 ? 255 : Math.random() * 256;
			pen.putImageData(pixels, 0, 0);
		});
		assert.ok(noise.size > 5 * 1024 * 1024, "the picture is too large as PNG");
		const { picture } = finish(await sourceOf(noise), start(2000, 1200).now);
		const start4 = new TextDecoder().decode((await picture.slice(0, 12).arrayBuffer()).slice(8));
		assert.deepEqual([picture.type, start4], ["image/webp", "WEBP"]);
		assert.ok(picture.size <= 5 * 1024 * 1024);
	});
});
