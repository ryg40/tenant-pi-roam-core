// Which agents in the window count as looked at: only what is drawn and current, in a window that has the focus, and
// without polling layout at rest.
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, standInValue } from "@earendil-works/pi-roam/v1/testing/page";
import { waitFor } from "@testing-library/dom";
import { Looks, newLooks } from "../looks.tsx";
import { HcAgents, type Overview, type Unseen } from "../own.ts";

const UNSEEN = ["t1", "t2", "t3", "t4"].map((address) => ({ address, turn: 2 }));

let focused: boolean;
let visibility: DocumentVisibilityState;

beforeEach(() => {
	focused = true;
	visibility = "visible";
	mock.method(document, "hasFocus", () => focused);
	mock.getter(document, "visibilityState", () => visibility);
	// The test's document has no layout: everything is drawn, but not what is `hidden` or `data-hc-covered`.
	Element.prototype.checkVisibility = function () {
		return this.closest("[hidden], [data-hc-covered]") === null;
	};
	mock.method(Element.prototype, "getBoundingClientRect", () => new DOMRect(0, 0, 100, 100));
});

const looks = (told: Map<string, Unseen>) => newLooks(UNSEEN, told).map(({ address }) => address);

describe("newLooks", () => {
	beforeEach(() => {
		document.body.innerHTML = `
			<div data-hc-terminal="t1" data-hc-terminal-state="live"></div>
			<div data-hc-thread="t2"><div data-hc-current=""></div></div>
			<div data-hc-terminal="t3" data-hc-terminal-state="link-lost"></div>
			<div hidden><div data-hc-terminal="t4" data-hc-terminal-state="live"></div></div>`;
	});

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

	it("takes no terminal that a scroll container around it cuts off", () => {
		const box = document.createElement("div");
		box.style.overflowY = "auto";
		box.innerHTML = `<p><span data-hc-terminal="t3" data-hc-terminal-state="live"></span></p>`;
		document.body.replaceChildren(box);
		box.getBoundingClientRect = () => new DOMRect(0, 100, 100, 300);
		assert.deepEqual(looks(new Map()), []);
		box.getBoundingClientRect = () => new DOMRect(0, 99, 100, 300);
		assert.deepEqual(looks(new Map()), ["t3"]);
	});

	it("takes no chat that keeps its box under a page over it", () => {
		Element.prototype.checkVisibility = function (options) {
			return options?.visibilityProperty !== true || getComputedStyle(this).visibility !== "hidden";
		};
		document.body.innerHTML = `
			<div style="visibility: hidden"><div data-hc-thread="t2"><div data-hc-current=""></div></div></div>`;
		assert.deepEqual(looks(new Map()), []);
	});

	it("takes a turn once while it stays in sight, and again after the person was away", () => {
		const told = new Map<string, Unseen>();
		assert.deepEqual(looks(told), ["t1", "t2"]);
		assert.deepEqual(looks(told), []);
		focused = false;
		assert.deepEqual(looks(told), []);
		focused = true;
		assert.deepEqual(looks(told), ["t1", "t2"]);
	});
});

describe("Looks", () => {
	let page: PageStandIns | undefined;
	let unseen: ReturnType<typeof standInValue<Unseen[]>>;
	let looked: Unseen[];
	let container: HTMLDivElement | undefined;
	let failNext = false;

	async function mountLooks(initial: Unseen[]) {
		looked = [];
		failNext = false;
		unseen = standInValue<Unseen[]>(initial);
		const overview = standInValue<Overview>({ kind: "live", machines: [], agents: [] });
		const needsYou = standInValue<number | null>(0);
		page = await pageStandIns(
			{
				as: { person: ids.person("anna"), name: "Anna", owner: true },
				builtIns: ["things"],
				serve: [
					{
						serve: (host) =>
							host.serve(
								HcAgents,
								(_params, _who, _admitted, self) => ({
									overview: overview.watch(self),
									needsYou: needsYou.watch(self),
									unseen: unseen.watch(self),
									called: self.events(),
									looked: async (args) => {
										if (failNext) {
											failNext = false;
											throw new Error("hc unreachable");
										}
										looked.push(args);
										return {};
									},
								}),
								{ admit: () => constant(allow({})) },
							),
					},
				],
			},
			context,
		);
		// Re-install mocks on the fresh jsdom window created by `pageStandIns`.
		mock.method(document, "hasFocus", () => focused);
		mock.getter(document, "visibilityState", () => visibility);
		Element.prototype.checkVisibility = function () {
			return this.closest("[hidden], [data-hc-covered]") === null;
		};
		mock.method(Element.prototype, "getBoundingClientRect", () => new DOMRect(0, 0, 100, 100));
	}

	afterEach(async () => {
		mock.timers.reset();
		container?.remove();
		container = undefined;
		if (page !== undefined) {
			await page.close(context);
			page = undefined;
		}
	});

	it("reads no layout over 60 s at rest with a finished agent, also during terminal output", async () => {
		await mountLooks([{ address: "t2", turn: 2 }]);
		container = document.createElement("div");
		container.innerHTML = `
			<div data-hc-terminal="t1" data-hc-terminal-state="live"><div data-hc-terminal-screen=""></div></div>
			<div hidden><div data-hc-terminal="t2" data-hc-terminal-state="live"></div></div>`;
		document.body.append(container);
		let layoutReads = 0;
		const { getBoundingClientRect: origRect, checkVisibility: origVisibility } = Element.prototype;
		Element.prototype.getBoundingClientRect = () => {
			layoutReads++;
			return new DOMRect(0, 0, 100, 100);
		};
		// A look at a hidden agent ends with this one, before its box.
		Element.prototype.checkVisibility = function () {
			layoutReads++;
			return origVisibility.call(this);
		};
		try {
			mock.timers.enable({ apis: ["setInterval"] });
			page!.render(<Looks />);
			// `waitFor` polls with `setInterval`, which is mocked here; use real `setTimeout` to wait for mount.
			let mounted = false;
			for (let i = 0; i < 100; i++) {
				if (page!.rendered("Looking").length > 0) {
					mounted = true;
					break;
				}
				await new Promise((resolve) => setTimeout(resolve, 5));
			}
			assert.ok(mounted);
			await new Promise((resolve) => setTimeout(resolve, 25));
			layoutReads = 0;
			// Terminal output mutations inside an active terminal must not trigger layout reads either.
			const screen = container.querySelector("[data-hc-terminal-screen]")!;
			const line = document.createElement("div");
			line.textContent = "output";
			screen.append(line);
			mock.timers.tick(60_000);
			await new Promise((resolve) => setTimeout(resolve, 25));
			assert.equal(layoutReads, 0);
			assert.deepEqual(looked, []);
		} finally {
			Element.prototype.getBoundingClientRect = origRect;
			Element.prototype.checkVisibility = origVisibility;
		}
	});

	it("marks a finished agent seen on focus, scroll into view, uncovered split, live state, current chat, and re-visit after blur", async () => {
		focused = false;
		await mountLooks([
			{ address: "t1", turn: 2 },
			{ address: "t2", turn: 2 },
			{ address: "t3", turn: 2 },
			{ address: "t4", turn: 2 },
			{ address: "t5", turn: 2 },
		]);
		container = document.createElement("div");
		container.innerHTML = `
			<div data-hc-terminal="t1" data-hc-terminal-state="live"><div data-hc-terminal-screen=""></div></div>
			<div class="scroller" style="overflow-y: auto"><div data-hc-terminal="t2" data-hc-terminal-state="live"></div></div>
			<div data-hc-covered=""><div data-hc-terminal="t3" data-hc-terminal-state="live"></div></div>
			<div data-hc-terminal="t4" data-hc-terminal-state="connecting"></div>
			<div data-hc-thread="t5"></div>`;
		document.body.append(container);
		const t2 = container.querySelector<HTMLElement>('[data-hc-terminal="t2"]')!;
		// In the window, but above the part of its scroll container that shows.
		const scroller = container.querySelector<HTMLElement>(".scroller")!;
		scroller.getBoundingClientRect = () => new DOMRect(0, 130, 100, 300);
		let t2Top = -20;
		t2.getBoundingClientRect = () => new DOMRect(0, t2Top, 100, 100);

		page!.render(<Looks />);
		await waitFor(() => assert.ok(page!.rendered("Looking").length > 0));
		await new Promise((resolve) => setTimeout(resolve, 30));
		assert.deepEqual(looked, []);

		// 1. Focus window -> visible live t1 is seen; clipped t2, covered t3, connecting t4 and unconfirmed chat t5 are not.
		focused = true;
		window.dispatchEvent(new Event("focus"));
		await waitFor(() => assert.deepEqual(looked, [{ address: "t1", turn: 2 }]));

		// 2. Scroll t2, first to a place still clipped, then into view -> only then t2 is seen.
		t2Top = 20;
		scroller.dispatchEvent(new Event("scroll"));
		await new Promise((resolve) => setTimeout(resolve, 50));
		assert.deepEqual(looked, [{ address: "t1", turn: 2 }]);
		t2Top = 50;
		scroller.dispatchEvent(new Event("scroll"));
		await waitFor(() => assert.ok(looked.some(({ address }) => address === "t2")));

		// 3. Uncover split holding t3 -> t3 is seen.
		container.querySelector("[data-hc-covered]")!.removeAttribute("data-hc-covered");
		await waitFor(() => assert.ok(looked.some(({ address }) => address === "t3")));

		// 4. Terminal t4 finishes connecting -> t4 is seen.
		container.querySelector('[data-hc-terminal="t4"]')!.setAttribute("data-hc-terminal-state", "live");
		await waitFor(() => assert.ok(looked.some(({ address }) => address === "t4")));

		// 5. Chat t5 confirms current rows -> t5 is seen.
		const current = document.createElement("div");
		current.setAttribute("data-hc-current", "");
		container.querySelector('[data-hc-thread="t5"]')!.append(current);
		await waitFor(() => assert.ok(looked.some(({ address }) => address === "t5")));

		// 6. Blur then focus again -> t1 counts as a fresh look (so "mark unread" in another window can be cleared).
		looked.length = 0;
		focused = false;
		window.dispatchEvent(new Event("blur"));
		focused = true;
		window.dispatchEvent(new Event("focus"));
		await waitFor(() => assert.ok(looked.some(({ address }) => address === "t1")));
		assert.deepEqual(page!.errors, []);
	});

	/** Mounts with t1 in sight and nothing unseen, then lets the first look at its turn fail. Timers are mocked. */
	async function failFirstLook() {
		await mountLooks([]);
		container = document.createElement("div");
		container.innerHTML = `<div data-hc-terminal="t1" data-hc-terminal-state="live"></div>`;
		document.body.append(container);
		page!.render(<Looks />);
		await waitFor(() => assert.ok(page!.rendered("Looking").length > 0));
		failNext = true;
		mock.timers.enable({ apis: ["setTimeout"] });
		unseen.set([{ address: "t1", turn: 2 }]);
		await settle();
		assert.ok(!failNext);
		assert.deepEqual(looked, []);
	}

	/** Lets calls, renders and frames finish while the timers are mocked. */
	async function settle() {
		for (let i = 0; i < 10; i++) {
			await new Promise((resolve) => setImmediate(resolve));
			mock.timers.tick(5);
		}
	}

	it("retries a failed look after 5 seconds without a polling loop", async () => {
		await failFirstLook();
		mock.timers.tick(5_050);
		await settle();
		assert.deepEqual(looked, [{ address: "t1", turn: 2 }]);
	});

	it("drops the retry of a failed look when the person leaves, so a later mark unread holds", async () => {
		await failFirstLook();
		focused = false;
		window.dispatchEvent(new Event("blur"));
		focused = true;
		window.dispatchEvent(new Event("focus"));
		await settle();
		assert.deepEqual(looked, [{ address: "t1", turn: 2 }]);
		// hc clears the mark, then the person sets it again in another window.
		unseen.set([]);
		await settle();
		unseen.set([{ address: "t1", turn: 2 }]);
		await settle();
		mock.timers.tick(5_050);
		await settle();
		assert.deepEqual(looked, [{ address: "t1", turn: 2 }]);
	});

	it("tries a failed look again when hc was away in between", async () => {
		await failFirstLook();
		unseen.set([]);
		await settle();
		unseen.set([{ address: "t1", turn: 2 }]);
		await settle();
		assert.deepEqual(looked, []);
		mock.timers.tick(5_050);
		await settle();
		assert.deepEqual(looked, [{ address: "t1", turn: 2 }]);
	});
});
