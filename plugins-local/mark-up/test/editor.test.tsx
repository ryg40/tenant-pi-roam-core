// The way of a person through the editor, from the button to the picture for the agent, with the mouse and with keys alone:
// in a real browser, as places on the screen, layers and the focus decide it.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type ComponentPage, componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { waitFor } from "@testing-library/dom";
import { NOTE } from "../finish.ts";
import { PictureToolView } from "../tool.tsx";
import { pictureOf, read } from "./pictures.ts";

const [GROUND, CARD] = ["240,242,245", "200,0,0"] as const;

/** Opens the editor on a picture of 1000 times 600 with a card in its middle, at 400, 250, 200 wide and 100 high. */
async function open() {
	const page = await componentPage({ builtIns: [] });
	const picture = await pictureOf(1000, 600, (pen) => {
		pen.fillStyle = `rgb(${GROUND})`;
		pen.fillRect(0, 0, 1000, 600);
		pen.fillStyle = `rgb(${CARD})`;
		pen.fillRect(400, 250, 200, 100);
	});
	const done: File[] = [];
	const notes: string[] = [];
	page.render(
		<PictureToolView
			onClose={() => {}}
			onOpen={() => {}}
			onDone={(marked, note) => {
				done.push(marked);
				notes.push(note);
			}}
			picture={picture}
		/>,
	);
	await page.user.click(await page.screen.findByRole("button", { name: /Mark up/ }));
	const stage = await page.screen.findByRole("application");
	await waitFor(() => assert.ok(document.activeElement === stage, "the keys work on the picture"));
	return { page, done, notes };
}

type Place = readonly [x: number, y: number];

/** Where a place of the picture is on the page. */
function onPage([x, y]: Place) {
	const { left, top, width } = document.querySelector("[data-mark-up-stage] svg")!.getBoundingClientRect();
	return { x: left + (x * width) / 1000, y: top + (y * width) / 1000 };
}

/** Drags on the picture, from and to places of it, and does `held` before it lets go. */
async function drag({ user }: ComponentPage, from: Place, to: Place, held = async () => {}) {
	await user.mouse.move(onPage(from));
	await user.mouse.down();
	await user.mouse.move(onPage([(from[0] + to[0]) / 2, (from[1] + to[1]) / 2]));
	await user.mouse.move(onPage(to));
	await held();
	await user.mouse.up();
}

/** What a keyboard sends for a key that stays down. */
const repeat = (key: string) =>
	document.activeElement!.dispatchEvent(
		new KeyboardEvent("keydown", { key, repeat: true, bubbles: true, cancelable: true }),
	);

/** Where the cut part shows on the page. */
const partShown = () => document.querySelector("[data-mark-up-piece]")!.getBoundingClientRect().toJSON();
const words = () => document.querySelector<HTMLInputElement>("[data-mark-up] input");

const isOpen = () => document.querySelector("[data-mark-up]") !== null;

describe("the editor", () => {
	it("cuts a part and moves it with one drag, and gives the picture with the line that explains it", async () => {
		const { page, done, notes } = await open();
		await drag(page, [390, 240], [610, 360]);
		await drag(page, [500, 300], [500, 500]);
		await page.user.click(page.screen.getByRole("button", { name: /Done/ }));
		await waitFor(() => assert.equal(isOpen(), false));
		const { at } = await read(done[0]!);
		assert.deepEqual([at(420, 270), at(420, 470)], [GROUND, CARD]);
		assert.equal(notes[0], NOTE);
	});

	it("does the same with keys alone", async () => {
		const { page, done } = await open();
		// The rectangle stands in the middle, 300 wide and 180 high: the card is in it.
		await page.user.keyboard(" {Control>}x{/Control}");
		for (let n = 0; n < 20; n++) await page.user.keyboard("{ArrowDown}");
		await page.user.keyboard("{Enter}");
		await waitFor(() => assert.equal(isOpen(), false));
		const { at } = await read(done[0]!);
		assert.deepEqual([at(420, 270), at(420, 470)], [GROUND, CARD]);
	});

	it("shows words that were set beside the picture", async () => {
		const { page, done } = await open();
		await page.user.keyboard("t");
		// In the narrow margin right of the picture.
		await drag(page, [1005, 100], [1005, 100]);
		await page.user.keyboard("Wider{Enter}");
		await page.user.click(page.screen.getByRole("button", { name: /Done/ }));
		await waitFor(() => assert.equal(isOpen(), false));
		const { at } = await read(done[0]!);
		const colours = Array.from({ length: 40 }, (_, n) => at(960 + n, 100));
		assert.ok(colours.some((colour) => colour !== GROUND));
	});

	it("asks one time before Escape drops the marks", async () => {
		const { page, done } = await open();
		await page.user.keyboard(" {Delete}");
		await page.user.keyboard("{Escape}");
		await waitFor(() => assert.ok(document.querySelector("[data-asked]") !== null));
		assert.equal(isOpen(), true);
		await page.user.keyboard("{Escape}");
		await waitFor(() => assert.equal(isOpen(), false));
		assert.equal(done.length, 0);
	});

	it("does not leave by a key that is held: not by its own question, nor by the words that it ends", async () => {
		const { page, done } = await open();
		await page.user.keyboard(" {Delete}");
		await page.user.keyboard("{Escape}");
		await waitFor(() => assert.ok(document.querySelector("[data-asked]") !== null));
		repeat("Escape");
		await page.user.keyboard("t");
		await drag(page, [100, 100], [100, 100]);
		await page.user.keyboard("Wider{Enter}");
		await waitFor(() => assert.ok(words() === null, "the field for words is closed"));
		repeat("Enter");
		// The editor goes after its step in the history: a later act shows that it is still there.
		await page.user.keyboard("{Control>}z{/Control}");
		await waitFor(() =>
			assert.equal(page.screen.getByRole<HTMLButtonElement>("button", { name: /Redo/ }).disabled, false),
		);
		assert.deepEqual([isOpen(), done.length], [true, 0]);
	});

	it("takes no key while the pointer drags: the part stands in the picture where the screen shows it", async () => {
		const { page, done } = await open();
		await drag(page, [390, 240], [610, 360]);
		await drag(page, [500, 300], [500, 500], () => page.user.keyboard("{Escape}{Control>}z{/Control}"));
		const { x, y } = partShown();
		const corner = onPage([390, 440]);
		assert.ok(Math.abs(x - corner.x) < 2 && Math.abs(y - corner.y) < 2, `the part shows at ${x}, ${y}`);
		await page.user.click(page.screen.getByRole("button", { name: /Done/ }));
		await waitFor(() => assert.equal(done.length, 1));
		const { at } = await read(done[0]!);
		assert.deepEqual([at(420, 270), at(420, 470)], [GROUND, CARD]);
	});

	it("moves a part with the first finger alone", async () => {
		const { page, done } = await open();
		await drag(page, [390, 240], [610, 360]);
		await drag(page, [500, 300], [500, 500], async () => {
			const stage = page.screen.getByRole("application");
			const { x: clientX, y: clientY } = onPage([200, 100]);
			for (const type of ["pointerdown", "pointermove", "pointerup"])
				stage.dispatchEvent(
					new PointerEvent(type, { pointerId: 9, isPrimary: false, clientX, clientY, bubbles: true }),
				);
		});
		await page.user.click(page.screen.getByRole("button", { name: /Done/ }));
		await waitFor(() => assert.equal(done.length, 1));
		const { at } = await read(done[0]!);
		assert.deepEqual([at(420, 270), at(420, 470)], [GROUND, CARD]);
	});

	it("keeps the words open when the window loses the focus", async () => {
		const { page } = await open();
		await page.user.keyboard("t");
		await drag(page, [100, 100], [100, 100]);
		await page.user.keyboard("Colour ");
		const field = words()!;
		// As a browser does it: the field stays the active element of the page.
		field.dispatchEvent(new FocusEvent("blur"));
		field.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
		await page.user.keyboard("red");
		assert.ok(words() === field);
		assert.equal(field.value, "Colour red");
	});

	it("gives a second text a field of its own, also after an empty one", async () => {
		const { page } = await open();
		await page.user.keyboard("t");
		for (const [y, text] of [
			[100, ""],
			[300, "Wider"],
			[500, "Smaller"],
		] as const) {
			await drag(page, [100, y], [100, y]);
			assert.deepEqual([words()?.value, document.activeElement === words()], ["", true]);
			await page.user.keyboard(text);
		}
		await page.user.keyboard("{Enter}");
		await waitFor(() => assert.ok(words() === null, "the field for words is closed"));
		const shown = [...document.querySelectorAll("[data-mark-up-stage] svg text")].map((one) => one.textContent);
		assert.deepEqual(shown, ["Wider", "Smaller"]);
	});
});
