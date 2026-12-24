// What the field of a terminal sends for a key that is held while the focus comes to it.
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
