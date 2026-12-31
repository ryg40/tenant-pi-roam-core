// What the window writes into the shared layout, with a stand-in for its object.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context, type EpochMs } from "@earendil-works/pi-roam/v1";
import { DESKTOP, ids, PHONE } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, standInValue } from "@earendil-works/pi-roam/v1/testing/page";
import { useMe } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import { useState } from "react";
import { IS_FIRST_PAGE } from "../first-look.ts";
import { windowPath } from "../hold.ts";
import {
	type Arranged,
	type CoreState,
	HcCore,
	HcWindow,
	type Live,
	type Node,
	type Order,
	type Overview,
	type StartBy,
} from "../own.ts";
import web from "../web.tsx";
import { WindowView } from "../window-view.tsx";
import { CodingParts, home, terminal, terminals, typed } from "./stand-in-terminal.tsx";

const root: Node = { within: null, kind: "row", share: 1, address: "", closed: false, front: false };
const pane = (address: string, change: Partial<Node> = {}): Node => ({
	...root,
	within: 0,
	kind: "pane",
	address,
	...change,
});

/** One tab with a closed view, a stack whose second view is in front, and shares of its own. */
const layout: Live = {
	kind: "live",
	machines: [],
	spaces: [
		{
			id: "s1",
			kind: "space",
			name: "one",
			machine: "",
			tabs: [
				{
					id: "a",
					name: "A",
					nodes: [
						root,
						pane("t1", { share: 3 }),
						pane("t2", { closed: true }),
						{ ...root, within: 0, kind: "stack" },
						pane("t3", { within: 3 }),
						pane("t4", { within: 3, front: true }),
					],
				},
			],
		},
	],
	terminals: ["t1", "t2", "t3", "t4"].map((address) => terminal(address)),
	ended: [],
};

let goTo: (address: string) => void;

function Window() {
	const [address, go] = useState<string | undefined>("t2");
	goTo = go;
	return (
		<WindowView
			focus={null}
			path={[]}
			root={null}
			route={{ value: address, inner: [], go: (to) => go(to), replace: (to) => go(to) }}
		/>
	);
}

let page: PageStandIns;
let overview: ReturnType<typeof standInValue<Overview>>;
let core: ReturnType<typeof standInValue<CoreState>>;
/** Who asked for a start of hc. */
const starts: StartBy[] = [];
const orders: Order[] = [];
let answerOrder: (order: Order) => Promise<Arranged>;

beforeEach(async () => {
	for (const address of Object.keys(typed)) delete typed[address];
	orders.length = 0;
	starts.length = 0;
	core = standInValue<CoreState>({ kind: "unknown" });
	answerOrder = async () => ({ kind: "arranged" as const });
	overview = standInValue<Overview>(layout);
	page = await openPage({ person: ids.person("anna"), name: "Anna", owner: true });
	page.render(<Window />);
});

/** A page of the person `as`. */
const openPage = (as: { person: ReturnType<typeof ids.person>; name: string; owner: boolean }) =>
	pageStandIns(
		{
			as,
			viewport: PHONE,
			serve: [
				{
					serve: (host) => {
						host.serve(
							HcWindow,
							(_params, _who, _admitted, self) => ({
								overview: overview.watch(self),
								arrange: async (order: Order) => {
									orders.push(order);
									return await answerOrder(order);
								},
							}),
							{ admit: () => constant(allow({})) },
						);
						host.serve(
							HcCore,
							(_params, _who, _admitted, self) => ({
								core: core.watch(self),
								start: async ({ by }) => {
									starts.push(by);
									return null;
								},
							}),
							{ admit: () => constant(allow({})) },
						);
					},
				},
			],
			builtIns: ["things", "layout"],
			facets: [
				{ name: "pi.home", facet: home },
				{ name: "tenant.hc-window", facet: web },
				{ name: "tenant.hc-terminal", facet: terminals },
			],
		},
		context,
	);

afterEach(() => page.close(context));

const inUse = (address: string) =>
	waitFor(() => assert.ok(document.querySelector(`[data-hc-window="${address}"]`) !== null));

it("writes nothing by itself on a small screen, and only the act of the person on a large one", async () => {
	await inUse("t2");
	for (const address of ["t3", "t1", "t2"]) {
		goTo(address);
		await inUse(address);
	}
	await page.user.keyboard("{Alt>}{ArrowDown}{/Alt}");
	await inUse("t3");
	overview.set({ ...layout, terminals: layout.terminals.map((one) => ({ ...one, title: `now ${one.address}` })) });
	await waitFor(() => assert.ok(page.screen.queryByText("now t3") !== null));
	page.behavior.setViewport(DESKTOP);
	await waitFor(() => assert.ok(document.querySelector("[data-pane-tab]") !== null));
	assert.deepEqual(orders, []);
	await page.user.click(document.querySelector('[data-hc-space="s1"] [data-hc-count]')!);
	await page.user.click(document.querySelector('[data-hc-row="t2"]')!);
	await waitFor(() => assert.deepEqual(orders, [{ kind: "tab", tab: "a", change: { kind: "open", views: ["t2"] } }]));
	assert.deepEqual(page.errors, []);
});

const threeSpaces: Live = {
	kind: "live",
	machines: [],
	spaces: [
		{
			id: "s1",
			kind: "space",
			name: "one",
			machine: "",
			tabs: [{ id: "a", name: "A", nodes: [root, pane("t1")] }],
		},
		{
			id: "s2",
			kind: "space",
			name: "two",
			machine: "",
			tabs: [{ id: "b", name: "B", nodes: [root, pane("t2")] }],
		},
		{
			id: "s3",
			kind: "space",
			name: "three",
			machine: "",
			tabs: [{ id: "c", name: "C", nodes: [root, pane("t3")] }],
		},
		{
			id: "loose",
			kind: "loose",
			name: "",
			machine: "",
			tabs: [{ id: "loose:t4", name: "t4", nodes: [root, pane("t4")] }],
		},
	],
	terminals: ["t1", "t2", "t3", "t4"].map((address) => terminal(address)),
	ended: [],
};

const spaceOrder = () =>
	[...document.querySelectorAll<HTMLElement>('[data-hc-machine-spaces=""] [data-hc-space]')].map(
		(el) => el.dataset.hcSpace,
	);

function setSpaceRects() {
	const scroller = document.querySelector<HTMLElement>("[data-hc-spaces-scroller]")!;
	scroller.getBoundingClientRect = () => new DOMRect(0, 0, 288, 600);
	for (const [index, el] of [
		...document.querySelectorAll<HTMLElement>('[data-hc-machine-spaces=""] [data-hc-space]'),
	].entries()) {
		el.getBoundingClientRect = () => new DOMRect(0, 100 + index * 30, 260, 28);
	}
}

async function openThreeSpaces() {
	await inUse("t2");
	overview.set(threeSpaces);
	page.behavior.setViewport(DESKTOP);
	goTo("t1");
	await inUse("t1");
	await waitFor(() => assert.ok(document.querySelector('[data-hc-space="s3"]') !== null));
}

it("a drag moves a space without opening it, and a refusal puts the old order back with a notice", async () => {
	await openThreeSpaces();
	assert.ok(document.querySelector('[data-hc-space-handle="s3"]') !== null);
	assert.ok(
		document.querySelector('[data-hc-space="loose"] [data-hc-space-handle]') === null,
		"no handle for the loose ones",
	);

	let finish: ((result: Arranged) => void) | undefined;
	answerOrder = () =>
		new Promise<Arranged>((resolve) => {
			finish = resolve;
		});
	try {
		setSpaceRects();
		const handle3 = document.querySelector<HTMLElement>('[data-hc-space-handle="s3"]')!;
		handle3.dispatchEvent(
			new PointerEvent("pointerdown", {
				bubbles: true,
				cancelable: true,
				pointerId: 1,
				pointerType: "mouse",
				button: 0,
				clientX: 240,
				clientY: 170,
			}),
		);
		window.dispatchEvent(
			new PointerEvent("pointermove", {
				bubbles: true,
				pointerId: 1,
				pointerType: "mouse",
				clientX: 240,
				clientY: 105,
			}),
		);
		await waitFor(() => {
			assert.ok(document.querySelector('[data-hc-space="s3"]')?.hasAttribute("data-dragged"));
			assert.ok(document.querySelector('[data-hc-space="s1"]')?.hasAttribute("data-landing"));
		});
		window.dispatchEvent(
			new PointerEvent("pointerup", {
				bubbles: true,
				pointerId: 1,
				pointerType: "mouse",
				clientX: 240,
				clientY: 105,
			}),
		);
		await waitFor(() => assert.deepEqual(orders, [{ kind: "space", machine: null, space: "s3", before: "s1" }]));
		assert.equal(document.querySelector("[data-hc-window]")?.getAttribute("data-hc-window"), "t1");
		assert.deepEqual(spaceOrder(), ["s3", "s1", "s2"]);

		// A refusal rolls back to hc's order and shows the notice.
		finish?.({ kind: "refused", why: "conflict", detail: "" });
		finish = undefined;
		await waitFor(() => assert.deepEqual(spaceOrder(), ["s1", "s2", "s3"]));
		assert.ok(document.querySelector('[data-hc-refused="conflict"]') !== null);

		// Keyboard ArrowUp on the handle moves the space without opening it.
		answerOrder = async () => ({ kind: "arranged" });
		handle3.focus();
		await page.user.keyboard("{ArrowUp}");
		await waitFor(() => assert.deepEqual(orders[1], { kind: "space", machine: null, space: "s3", before: "s2" }));
		assert.equal(document.querySelector("[data-hc-window]")?.getAttribute("data-hc-window"), "t1");
		assert.deepEqual(page.errors, []);
	} finally {
		finish?.({ kind: "arranged" });
	}
});

it("Escape and a lost window end a drag, and nothing is sent", async () => {
	await openThreeSpaces();
	await waitFor(() => assert.equal(document.activeElement?.getAttribute("aria-label"), "t1"));
	await new Promise(requestAnimationFrame);
	await new Promise(requestAnimationFrame);
	// Focus on the pane itself (as after a text selection) so keyboard.ts capture listener would forward Escape.
	const pane1 = document.querySelector<HTMLElement>('[data-hc-pane="t1"]')!;
	pane1.focus();
	assert.ok(document.activeElement === pane1, "the focus is in the pane");
	setSpaceRects();
	const handle3 = document.querySelector<HTMLElement>('[data-hc-space-handle="s3"]')!;
	handle3.dispatchEvent(
		new PointerEvent("pointerdown", {
			bubbles: true,
			cancelable: true,
			pointerId: 1,
			pointerType: "mouse",
			button: 0,
			clientX: 240,
			clientY: 170,
		}),
	);
	window.dispatchEvent(
		new PointerEvent("pointermove", {
			bubbles: true,
			pointerId: 1,
			pointerType: "mouse",
			clientX: 240,
			clientY: 105,
		}),
	);
	await waitFor(() => {
		assert.ok(document.querySelector('[data-hc-space="s3"]')?.hasAttribute("data-dragged"));
		assert.ok(document.querySelector('[data-hc-space="s1"]')?.hasAttribute("data-landing"));
	});
	pane1.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
	await waitFor(() => {
		assert.ok(!document.querySelector('[data-hc-space="s3"]')?.hasAttribute("data-dragged"));
		assert.ok(!document.querySelector('[data-hc-space="s1"]')?.hasAttribute("data-landing"));
	});
	assert.deepEqual(orders, []);
	assert.deepEqual(typed, {});
	assert.equal(handle3.hasPointerCapture(1), false);
	assert.equal(document.querySelector("[data-hc-window]")?.getAttribute("data-hc-window"), "t1");

	// Losing window focus ends the drag cleanly and releases pointer capture.
	setSpaceRects();
	handle3.dispatchEvent(
		new PointerEvent("pointerdown", {
			bubbles: true,
			cancelable: true,
			pointerId: 2,
			pointerType: "mouse",
			button: 0,
			clientX: 240,
			clientY: 170,
		}),
	);
	window.dispatchEvent(
		new PointerEvent("pointermove", {
			bubbles: true,
			pointerId: 2,
			pointerType: "mouse",
			clientX: 240,
			clientY: 105,
		}),
	);
	await waitFor(() => assert.ok(document.querySelector('[data-hc-space="s3"]')?.hasAttribute("data-dragged")));
	window.dispatchEvent(new Event("blur"));
	await waitFor(() => {
		assert.ok(!document.querySelector('[data-hc-space="s3"]')?.hasAttribute("data-dragged"));
		assert.ok(!document.querySelector('[data-hc-space="s1"]')?.hasAttribute("data-landing"));
	});
	window.dispatchEvent(
		new PointerEvent("pointerup", {
			bubbles: true,
			pointerId: 2,
			pointerType: "mouse",
			clientX: 240,
			clientY: 105,
		}),
	);
	assert.deepEqual(orders, []);
	assert.equal(handle3.hasPointerCapture(2), false);
	assert.deepEqual(page.errors, []);
});

it("a mouse drag on the whole space row opens on an unsteady click without moving, and reorders on a clear vertical move", async () => {
	await openThreeSpaces();
	setSpaceRects();
	const row3 = document.querySelector<HTMLElement>('[data-hc-space="s3"] > button')!;
	row3.getBoundingClientRect = () => new DOMRect(0, 160, 260, 28);

	// 30 px sideways and 10 px vertical stays below half the 28 px row height: opens s3 and moves nothing.
	row3.dispatchEvent(
		new PointerEvent("pointerdown", {
			bubbles: true,
			cancelable: true,
			pointerId: 1,
			pointerType: "mouse",
			button: 0,
			clientX: 80,
			clientY: 174,
		}),
	);
	window.dispatchEvent(
		new PointerEvent("pointermove", {
			bubbles: true,
			pointerId: 1,
			pointerType: "mouse",
			clientX: 110,
			clientY: 164,
		}),
	);
	// Let any accidental drag state update commit before asserting no drag started.
	await new Promise(requestAnimationFrame);
	await new Promise((resolve) => setTimeout(resolve, 0));
	assert.ok(!document.querySelector('[data-hc-space="s3"]')?.hasAttribute("data-dragged"));
	window.dispatchEvent(
		new PointerEvent("pointerup", {
			bubbles: true,
			pointerId: 1,
			pointerType: "mouse",
			clientX: 110,
			clientY: 164,
		}),
	);
	await inUse("t3");
	assert.deepEqual(orders, []);
	assert.deepEqual(spaceOrder(), ["s1", "s2", "s3"]);

	// A clear vertical move on the row reorders s3 before s1.
	let finish: ((result: Arranged) => void) | undefined;
	answerOrder = () =>
		new Promise<Arranged>((resolve) => {
			finish = resolve;
		});
	try {
		setSpaceRects();
		row3.getBoundingClientRect = () => new DOMRect(0, 160, 260, 28);
		row3.dispatchEvent(
			new PointerEvent("pointerdown", {
				bubbles: true,
				cancelable: true,
				pointerId: 2,
				pointerType: "mouse",
				button: 0,
				clientX: 80,
				clientY: 174,
			}),
		);
		window.dispatchEvent(
			new PointerEvent("pointermove", {
				bubbles: true,
				pointerId: 2,
				pointerType: "mouse",
				clientX: 80,
				clientY: 105,
			}),
		);
		await waitFor(() => {
			assert.ok(document.querySelector('[data-hc-space="s3"]')?.hasAttribute("data-dragged"));
			assert.ok(document.querySelector('[data-hc-space="s1"]')?.hasAttribute("data-landing"));
		});
		window.dispatchEvent(
			new PointerEvent("pointerup", {
				bubbles: true,
				pointerId: 2,
				pointerType: "mouse",
				clientX: 80,
				clientY: 105,
			}),
		);
		await waitFor(() => assert.deepEqual(orders, [{ kind: "space", machine: null, space: "s3", before: "s1" }]));
		assert.deepEqual(spaceOrder(), ["s3", "s1", "s2"]);

		const [s1, s2, s3, loose] = threeSpaces.spaces;
		overview.set({ ...threeSpaces, spaces: [s3!, s1!, s2!, loose!] });
		finish?.({ kind: "arranged" });
		finish = undefined;
		await new Promise(requestAnimationFrame);
		await new Promise((resolve) => setTimeout(resolve, 0));
		assert.deepEqual(spaceOrder(), ["s3", "s1", "s2"]);
		assert.deepEqual(page.errors, []);
	} finally {
		finish?.({ kind: "arranged" });
	}
});

/** `threeSpaces` on this computer, with a space of Commandr at the place `at` among its spaces, or on another machine. */
function withCommandr(machine: "" | "laptop", at: number): Live {
	const before = machine === "" ? "" : `${machine}/`;
	const own: Live["spaces"][number] = {
		id: `${before}s9`,
		kind: "space",
		name: "\u{1F6F0}\uFE0F Commandr ",
		machine,
		tabs: [{ id: `${before}z`, name: "Z", nodes: [root, pane(`${before}t9`)] }],
	};
	return {
		...threeSpaces,
		machines: [{ name: "laptop", state: "connected" }],
		spaces: threeSpaces.spaces.toSpliced(at, 0, own),
		terminals: [...threeSpaces.terminals, terminal(`${before}t9`)],
	};
}

const railOrder = () =>
	[...document.querySelectorAll<HTMLElement>("[data-hc-rail] [data-hc-space]")].map((el) => el.dataset.hcSpace);

it("Commandr of another machine stands first in the rail, shows once, and is the first space of the keys", async () => {
	await openThreeSpaces();
	assert.ok(document.querySelector("[data-hc-commandr] > :is(a, p)") !== null, "a row stays without its space");
	// As hc gives it: after the spaces of this computer.
	overview.set(withCommandr("laptop", 3));
	await waitFor(() => assert.deepEqual(railOrder(), ["laptop/s9", "s1", "s2", "s3", "loose"]));
	const machines = [...document.querySelectorAll("[data-hc-rail] [data-hc-machine]")];
	assert.ok(
		machines.some((one) => one.textContent?.includes("laptop")),
		"its machine still shows",
	);
	await page.user.keyboard("{Alt>}1{/Alt}");
	await inUse("laptop/t9");
	await page.user.keyboard("{Alt>}2{/Alt}");
	await inUse("t1");
	assert.deepEqual(orders, [], "nothing is written to hc");
	assert.deepEqual(page.errors, []);
});

it("a space moves past Commandr, which stands between the others in the layout of hc and has no handle", async () => {
	await openThreeSpaces();
	overview.set(withCommandr("", 1));
	await waitFor(() => assert.deepEqual(railOrder(), ["s9", "s1", "s2", "s3", "loose"]));
	assert.ok(document.querySelector('[data-hc-space="s9"] [data-hc-space-handle]') === null, "no handle for s9");
	let finish = () => {};
	answerOrder = () =>
		new Promise<Arranged>((resolve) => {
			finish = () => resolve({ kind: "arranged" });
		});
	document.querySelector<HTMLElement>('[data-hc-space-handle="s2"]')!.focus();
	await page.user.keyboard("{ArrowUp}");
	await waitFor(() => assert.deepEqual(orders, [{ kind: "space", machine: null, space: "s2", before: "s1" }]));
	assert.deepEqual(railOrder(), ["s9", "s2", "s1", "s3", "loose"]);
	finish();
	assert.deepEqual(page.errors, []);
});

it("keeps the views when hc stops, and only a press starts it again", async () => {
	await inUse("t2");
	const view = page.screen.getByRole("textbox", { name: "t2" });
	core.set({ kind: "stopped", opens: true });
	overview.set({ kind: "lost", why: "no-core", since: Date.now() as EpochMs });
	const button = await waitFor(() => document.querySelector("[data-hc-window-start]") ?? assert.fail("no start"));
	assert.deepEqual(starts, []);
	await page.user.click(button);
	await waitFor(() => assert.deepEqual(starts, ["person"]));
	overview.set(layout);
	await waitFor(() => assert.ok(document.querySelector("[data-hc-window-start]") === null));
	assert.ok(page.screen.getByRole("textbox", { name: "t2" }) === view, "the same view");
	assert.deepEqual(page.errors, []);
});

it("sends Coding on Home to the window only for an owner of Core", async () => {
	await inUse("t2");
	const told: (string | null)[] = [];
	const tell = (path: string | null) => void told.push(path);
	page.render(
		<>
			<CodingParts onPath={tell} />
			<Known />
		</>,
	);
	await waitFor(() => assert.ok(document.querySelector("[data-known]") !== null));
	if (IS_FIRST_PAGE) await waitFor(() => assert.equal(told.at(-1), windowPath()));
	else assert.deepEqual(told, []);
	await page.close(context);

	told.length = 0;
	page = await openPage({ person: ids.person("leo"), name: "Leo", owner: false });
	page.render(
		<>
			<CodingParts onPath={tell} />
			<Known />
		</>,
	);
	await waitFor(() => assert.ok(document.querySelector("[data-known]") !== null));
	assert.deepEqual(new Set(told), new Set(IS_FIRST_PAGE ? [null] : []));
});

/** Shows once the page knows its person. */
function Known() {
	return useMe() === undefined ? null : <i data-known="" />;
}
