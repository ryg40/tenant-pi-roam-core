// One call of the server in the tabs of one browser: one notice for all of them, and none when one shows the agent.
import assert from "node:assert/strict";
import { beforeEach, it, mock } from "node:test";
import { tell } from "../tell.ts";

const CALL = { address: "t1", turn: 2, why: "needs-you", title: "Agent", space: "api / main" } as const;
const WANTS = { sound: false, notice: true };

let shown: string[];
let focused: boolean;

beforeEach(() => {
	mock.timers.reset();
	mock.timers.enable({ apis: ["setTimeout"] });
	shown = [];
	focused = false;
	const held = new Set<string>();
	class Shown {
		static permission = "granted";
		constructor(title: string) {
			shown.push(title);
		}
	}
	// jsdom has neither. The locks are those of one browser: all its tabs share them.
	const locks = {
		request: async (name: string, _options: LockOptions, body: (lock: object | null) => Promise<void>) => {
			if (held.has(name)) return await body(null);
			held.add(name);
			await body({ name }).finally(() => held.delete(name));
		},
	};
	Object.defineProperty(globalThis, "Notification", { value: Shown, configurable: true });
	Object.defineProperty(navigator, "locks", { value: locks, configurable: true });
	Object.defineProperty(window, "isSecureContext", { value: true, configurable: true });
	mock.method(document, "hasFocus", () => focused);
	mock.getter(document, "visibilityState", () => "visible");
	Element.prototype.checkVisibility = () => true;
	mock.method(Element.prototype, "getBoundingClientRect", () => new DOMRect(0, 0, 100, 100));
	document.body.innerHTML = `<div data-hc-terminal="t1" data-hc-terminal-state="live"></div>`;
});

/** A tab hears the call; `looking`: the person has it in front, with the agent on it. */
const hears = (looking = false) => {
	focused = looking;
	void tell(CALL, Date.now(), WANTS, { title: CALL.title, body: "", open: () => {} });
	focused = false;
};

/** Lets the tabs decide. */
const decided = async () => {
	mock.timers.tick(1_000);
	await new Promise((resolve) => setImmediate(resolve));
};

it("shows one notice for two tabs", async () => {
	hears();
	hears();
	await decided();
	assert.deepEqual(shown, ["Agent"]);
});

it("shows none for an agent in sight, also not from another tab", async () => {
	hears();
	hears(true);
	await decided();
	assert.deepEqual(shown, []);
});
