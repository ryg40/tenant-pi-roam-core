// What counts as a use of the page.
import assert from "node:assert/strict";
import { it } from "node:test";
import { followUse, lastUse } from "../last-use.ts";

it("is the first press of a held key, and none of its repeats", () => {
	const stop = followUse();
	const key = (repeat: boolean) => window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", repeat }));
	key(false);
	const use = lastUse();
	assert.notEqual(use, undefined);
	key(true);
	assert.equal(lastUse(), use);
	stop();
});
