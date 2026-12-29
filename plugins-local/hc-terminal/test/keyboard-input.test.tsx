// What the field of a terminal sends for a key that is held while the focus comes to it, and for one right after a
// selection, while the selected text is in the field, and for Cmd+C and Cmd+X.
import assert from "node:assert/strict";
import { it } from "node:test";
import { KeyboardInput } from "../engine/keyboard-input.ts";

it("sends no repeat of a key that was pressed elsewhere or with other modifiers, and each other repeat", () => {
	const sent: string[] = [];
	const field = document.body.appendChild(document.createElement("textarea"));
	const keyboard = new KeyboardInput(field, {
		encodeKey: ({ key }) => new TextEncoder().encode(key),
		encodePaste: () => undefined,
		send: (bytes) => sent.push(new TextDecoder().decode(bytes)),
		modifiers: () => ({ ctrl: false, alt: false }),
		takes: ({ altKey }) => altKey,
	});
	/** Whether the browser goes on with the key: it types it, or a command runs. */
	const down = (key: string, code: string, init: KeyboardEventInit = {}) =>
		field.dispatchEvent(new KeyboardEvent("keydown", { key, code, cancelable: true, ...init }));
	const repeat = { repeat: true };

	field.focus();
	assert.equal(down("Enter", "Enter", repeat), false);
	assert.equal(down("a", "KeyA", repeat), false);
	assert.deepEqual(sent, []);
	// A held key of a command goes on in the terminal that the command went to.
	assert.equal(down("ArrowRight", "ArrowRight", { ...repeat, altKey: true }), true);
	// An on-screen keyboard names no code.
	assert.equal(down("Backspace", "", repeat), false);
	assert.deepEqual(sent, ["Backspace"]);

	down("Enter", "Enter");
	down("Enter", "Enter", repeat);
	assert.equal(down("a", "KeyA"), true);
	assert.equal(down("a", "KeyA", repeat), true);
	assert.deepEqual(sent, ["Backspace", "Enter", "Enter"]);

	// The Alt of a held command comes up before its key.
	assert.equal(down("=", "Equal", { altKey: true }), true);
	assert.equal(down("=", "Equal", { ...repeat, altKey: true }), true);
	assert.equal(down("=", "Equal", repeat), false);
	// Shift+Enter is a new line, and Enter confirms.
	down("Enter", "Enter", { shiftKey: true });
	assert.equal(down("Enter", "Enter", repeat), false);
	assert.deepEqual(sent.splice(3), ["Enter"]);
	// For a plain character Shift may change.
	assert.equal(down("A", "KeyA", { ...repeat, shiftKey: true }), true);

	// Enter comes up here, and "a" comes up in another window.
	field.dispatchEvent(new KeyboardEvent("keyup", { key: "Enter", code: "Enter" }));
	assert.equal(down("Enter", "Enter", repeat), false);
	field.blur();
	field.focus();
	assert.equal(down("a", "KeyA", repeat), false);
	assert.deepEqual(sent, ["Backspace", "Enter", "Enter"]);
	keyboard.stop();
});

it("types a key right after a selection as itself, also behind text typed before", async () => {
	const sent: string[] = [];
	const field = document.body.appendChild(document.createElement("textarea"));
	const keyboard = new KeyboardInput(field, {
		encodeKey: ({ key }) => new TextEncoder().encode(`<${key}>`),
		encodePaste: () => undefined,
		send: (bytes) => sent.push(new TextDecoder().decode(bytes)),
		modifiers: () => ({ ctrl: false, alt: false }),
		takes: () => false,
	});
	const type = (text: string) => {
		field.setRangeText(text, field.selectionStart, field.selectionEnd, "end");
		field.dispatchEvent(new InputEvent("input"));
	};
	field.focus();
	type("l");
	type("s");
	keyboard.offerPrimary("selected\ntext");
	type("x");
	assert.deepEqual(sent, ["l", "s", "x"]);
	keyboard.offerPrimary("selected\ntext");
	await new Promise((resolve) => setTimeout(resolve));
	assert.deepEqual([sent.length, field.value], [3, ""], "nothing of the text is typed");
	keyboard.stop();
});

it("gives Cmd+C and Cmd+X to a program with the Kitty codes, and to no other", () => {
	const sent: string[] = [];
	let hasKitty = true;
	const field = document.body.appendChild(document.createElement("textarea"));
	const keyboard = new KeyboardInput(field, {
		encodeKey: ({ key, meta }) => new TextEncoder().encode(hasKitty && meta ? `\x1b[${key}` : key),
		encodePaste: () => undefined,
		send: (bytes) => sent.push(new TextDecoder().decode(bytes)),
		modifiers: () => ({ ctrl: false, alt: false }),
		takes: () => false,
	});
	const goesOn = (key: string) =>
		field.dispatchEvent(
			new KeyboardEvent("keydown", { key, code: `Key${key.toUpperCase()}`, metaKey: true, cancelable: true }),
		);
	assert.deepEqual(["c", "x", "z"].map(goesOn), [false, false, true]);
	hasKitty = false;
	assert.deepEqual(["c", "x"].map(goesOn), [true, true]);
	assert.deepEqual(sent, ["\x1b[c", "\x1b[x"]);
	keyboard.stop();
});
