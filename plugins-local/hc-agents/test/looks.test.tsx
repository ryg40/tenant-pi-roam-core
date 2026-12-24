// Which agents in the window count as looked at: only what is drawn and current, in a window that has the focus.
import assert from "node:assert/strict";
import { beforeEach, it, mock } from "node:test";
import { newLooks } from "../looks.tsx";

const UNSEEN = ["t1", "t2", "t3", "t4"].map((address) => ({ address, turn: 2 }));

let focused: boolean;
let visibility: DocumentVisibilityState;

beforeEach(() => {
	focused = true;
	visibility = "visible";
	mock.method(document, "hasFocus", () => focused);
	mock.getter(document, "visibilityState", () => visibility);
	// The test's document has no layout: everything is drawn, but not what is `hidden`.
	Element.prototype.checkVisibility = function () {
		return this.closest("[hidden]") === null;
	};
	mock.method(Element.prototype, "getBoundingClientRect", () => new DOMRect(0, 0, 100, 100));
	document.body.innerHTML = `
		<div data-hc-terminal="t1" data-hc-terminal-state="live"></div>
		<div data-hc-thread="t2"><div data-hc-current=""></div></div>
		<div data-hc-terminal="t3" data-hc-terminal-state="link-lost"></div>
		<div hidden><div data-hc-terminal="t4" data-hc-terminal-state="live"></div></div>`;
});

const looks = (told: Map<string, number>) => newLooks(UNSEEN, told).map(({ address }) => address);

it("takes a drawn terminal and a drawn chat, and neither an old nor a hidden one", () => {
	assert.deepEqual(looks(new Map()), ["t1", "t2"]);
});

it("takes nothing in a hidden page, nor in a window without the focus", () => {
	visibility = "hidden";
	assert.deepEqual(looks(new Map()), []);
	visibility = "visible";
	focused = false;
	assert.deepEqual(looks(new Map()), []);
});

it("takes a turn once while it stays in sight, and again after the person was away", () => {
	const told = new Map<string, number>();
	assert.deepEqual(looks(told), ["t1", "t2"]);
	assert.deepEqual(looks(told), []);
	focused = false;
	assert.deepEqual(looks(told), []);
	focused = true;
	assert.deepEqual(looks(told), ["t1", "t2"]);
});
