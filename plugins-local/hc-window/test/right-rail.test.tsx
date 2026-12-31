// The two rails, with a stand-in for the page of `tenant.hc-terminal`: no key that is pressed in them reaches a terminal,
// also after what had the focus went away, and what a drag of a divider keeps.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import {
	allow,
	constant,
	BACKGROUND_CONTEXT as context,
	defineFacet,
	map,
	PluginInfo,
	type PluginInfoRow,
	type Preference,
	type Schema,
	unknown,
} from "@earendil-works/pi-roam/v1";
import type { StoredChanges } from "@earendil-works/pi-roam/v1/commands";
import { MyPreferences } from "@earendil-works/pi-roam/v1/preferences";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, standInValue } from "@earendil-works/pi-roam/v1/testing/page";
import { appView, NeurologyIcon, plugin, slotOf, useHostedRoute } from "@earendil-works/pi-roam/v1/web";
import { Theme } from "@earendil-works/pi-roam/v1/web/chrome";
import { KeyRules } from "@earendil-works/pi-roam/v1/web/kit";
import { waitFor } from "@testing-library/dom";
import { useState } from "react";
import { windowRoute } from "../hold.ts";
import { messages } from "../messages.ts";
import { HcWindow, type Node, type Overview, type Terminal } from "../own.ts";
import { HcWindowPages, NO_LISTS, type PageLists, type SavedPages } from "../page-lists.ts";
import web from "../web.tsx";
import { WindowView } from "../window-view.tsx";
import { home, terminal, terminals, typed } from "./stand-in-terminal.tsx";

const TerminalApp = plugin("tenant.hc-terminal").app("terminal");
const MemoryApp = plugin("tenant.memory").app("memory");
const PageCounts = plugin("tenant.hc-window").pageSlot<
	Readonly<Record<string, { readonly count: number; readonly label: string }>>
>("page-counts", { initial: {} });

const memory = defineFacet((_host, self) => {
	appView(self, {
		id: MemoryApp,
		title: messages.message("title"),
		icon: NeurologyIcon,
		component: () => null,
		listed: false,
	});
	// As from the commands plugin, which is not on this page: the person gave Tab to the command that hides the left rail.
	const person = new Map([["tenant.hc-window.toggle-rail", { add: ["tab"] }]]);
	self.contribute(KeyRules, { admin: new Map(), pi: new Map(), person });
});

const root: Node = { within: null, kind: "row", share: 1, address: "", closed: false, front: false };
/** One tab with these terminals. */
const overviewOf = (...inside: readonly Terminal[]): Overview => ({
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
					nodes: [root, ...inside.map(({ address }): Node => ({ ...root, within: 0, kind: "pane", address }))],
				},
			],
		},
	],
	terminals: [...inside],
	ended: [],
});
const worker = terminal("t1", { role: "worker" });
const coordinator = terminal("t2", { role: "coordinator" });

function Window() {
	const [piece, go] = useState<readonly string[]>(["t1"]);
	return <WindowView focus={null} path={[]} root={null} route={useHostedRoute(windowRoute, piece, go)} />;
}

let page: PageStandIns;
let overview: ReturnType<typeof standInValue<Overview>>;
let savedPages: ReturnType<typeof standInValue<SavedPages>>;
let savedCalls: PageLists[];
const element = (selector: string) => document.querySelector<HTMLElement>(selector)!;
const hasFocus = (address: string) =>
	waitFor(() => assert.equal(document.activeElement?.getAttribute("aria-label"), address));

/** Opens the window; `before`: what the test does to the page first. */
async function open(before?: () => void): Promise<void> {
	for (const address of Object.keys(typed)) delete typed[address];
	overview = standInValue<Overview>(overviewOf(worker, coordinator));
	savedPages = standInValue<SavedPages>({ lists: NO_LISTS, fixed: false, fault: null });
	savedCalls = [];
	page = await pageStandIns(
		{
			as: { person: ids.person("anna"), name: "Anna", owner: true },
			serve: [
				{
					serve: (host) =>
						host.serve(
							HcWindow,
							(_params, _who, _admitted, self) => ({
								overview: overview.watch(self),
								arrange: () => assert.fail("a change of the layout"),
							}),
							{ admit: () => constant(allow({})) },
						),
				},
				{
					serve: (host) =>
						host.serve(
							HcWindowPages,
							(_params, _who, _admitted, self) => ({
								saved: savedPages.watch(self),
								save: async (lists) => {
									savedCalls.push(lists);
									savedPages.set({ lists, fixed: false, fault: null });
									return { kind: "saved" as const };
								},
							}),
							{ admit: () => constant(allow({})) },
						),
				},
				{
					serve: (host) =>
						host.serve(
							PluginInfo,
							(_params, _who, _admitted, self) => ({
								info: standInValue<PluginInfoRow | null>(null).watch(self),
							}),
							{ admit: () => constant(allow({})) },
						),
				},
			],
			builtIns: ["things", "layout", "preferences"],
			facets: [
				{ name: "pi.home", facet: home },
				{ name: "tenant.hc-window", facet: web },
				{ name: "tenant.hc-terminal", facet: terminals },
				{ name: "tenant.memory", facet: memory },
			],
		},
		context,
	);
	before?.();
	page.render(<Window />);
	await hasFocus("t1");
	// The window gives the terminal in use the focus once more in the next frame.
	await new Promise(requestAnimationFrame);
	await new Promise(requestAnimationFrame);
}

beforeEach(() => open());

afterEach(() => page.close(context));

it("sends no key to a terminal when the rail or a section folds, and the text after a press on an agent to that one", async () => {
	for (const selector of ["[data-hc-right-section=team] [aria-expanded]", "[data-hc-right-rail-toggle]"]) {
		element(selector).focus();
		await page.user.keyboard("{Enter}a");
		await waitFor(() => assert.equal(element(selector).getAttribute("aria-expanded"), "false"));
		await page.user.keyboard("b{Enter}");
		assert.deepEqual(typed, {});
	}
	element("[data-hc-team-row=t2]").focus();
	await page.user.keyboard("{Enter}");
	await hasFocus("t2");
	await page.user.keyboard("c");
	assert.deepEqual(typed, { t2: ["c"] });
	assert.deepEqual(page.errors, []);
});

it("sends no key to a terminal after the left rail folded with its own button, and the next Enter brings the rail back", async () => {
	element("[data-hc-rail-fold]").focus();
	await page.user.keyboard("{Enter}");
	await waitFor(() => assert.ok(element("[data-hc-rail]") === null));
	await page.user.keyboard("{Enter}x");
	await waitFor(() => assert.ok(element("[data-hc-rail]") !== null));
	assert.deepEqual(typed, {});
	// The person chooses a tab, and types there at once.
	await page.user.click(element("[data-pane-tab=t2] button"));
	await hasFocus("t2");
	await page.user.keyboard("c");
	assert.deepEqual(typed, { t2: ["c"] });
	assert.deepEqual(page.errors, []);
});

it("sends no key to a terminal after the row with the focus went away with its agent, until the person chooses one", async () => {
	element("[data-hc-team-row=t2]").focus();
	overview.set(overviewOf(worker));
	await waitFor(() => assert.ok(element("[data-hc-team-row=t2]") === null));
	await page.user.keyboard("{Enter}x");
	assert.deepEqual(typed, {});
	assert.ok(element("[data-hc-no-keyboard]") !== null);
	await page.user.click(page.screen.getByRole("textbox", { name: "t1" }));
	await page.user.keyboard("a");
	assert.deepEqual(typed, { t1: ["a"] });
	assert.deepEqual(page.errors, []);
});

/** Gives an element a width: the page of a test has no layout. */
const setWidth = (selector: string, width: number) => {
	element(selector).getBoundingClientRect = () => new DOMRect(0, 0, width, 800);
};

/** Drags the divider of the left rail to the right by `by` px, and ends with `end`. */
async function dragRail(by: number, end: "pointerup" | "pointercancel") {
	const divider = element("[data-hc-divider=rail]");
	const send = (type: string, clientX: number) =>
		divider.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, clientX }));
	send("pointerdown", 288);
	send("pointermove", 288 + by);
	await waitFor(() => assert.ok(divider.hasAttribute("data-moved")));
	send(end, 288 + by);
	send("lostpointercapture", 288 + by);
	await waitFor(() => assert.ok(!divider.hasAttribute("data-moved")));
}

it("keeps the width of a rail when the browser takes the drag away, and a wide rail hides nothing in a narrow window", async () => {
	const width = () => element("aside:has([data-hc-rail])").style.getPropertyValue("--side-width");
	setWidth("aside:has([data-hc-rail])", 288);
	setWidth("[data-hc-window] main", 732);
	await dragRail(100, "pointerup");
	assert.equal(width(), "388px");
	await dragRail(50, "pointercancel");
	assert.equal(width(), "388px");
	// The rail gives way to its first width here, and at this limit a key does not change what a wide window shows again.
	page.behavior.setViewport({ width: 900, height: 900, phone: false });
	setWidth("[data-hc-window] main", 320);
	element("[data-hc-divider=rail]").focus();
	await page.user.keyboard("{ArrowRight}");
	assert.equal(width(), "388px");
	// Nor does a drag, when what is left for the rail has a part of a px.
	setWidth("aside:has([data-hc-rail])", 344.19);
	await dragRail(60, "pointerup");
	assert.equal(width(), "388px");
	assert.equal(element("[data-hc-right-rail]").dataset.hcRightRail, "open");
	await page.user.dblClick(element("[data-hc-divider=rail]"));
	assert.equal(width(), "");
	assert.deepEqual(typed, {});
	assert.deepEqual(page.errors, []);
});

it("saves a page dragged from one section to another in Edit Pages", async () => {
	await waitFor(() => assert.ok(element(`[data-hc-right-section=servr] [data-hc-page="${MemoryApp}"]`) !== null));
	assert.ok(element("[data-hc-right-section=other]") === null, "no section for other pages");
	await page.user.click(element("[data-hc-pages-start]"));
	await waitFor(() => assert.ok(element("[data-hc-pages-edit]") !== null));
	// Empty parts still render in Edit Pages so they can take a drop.
	for (const part of ["roam", "servr", "other", "inactive"])
		assert.ok(element(`[data-hc-pages-part=${part}]`) !== null);
	const edit = element("[data-hc-pages-edit]");
	edit.parentElement!.getBoundingClientRect = () => new DOMRect(0, 0, 260, 800);
	element("[data-hc-pages-part=roam]").getBoundingClientRect = () => new DOMRect(0, 0, 260, 80);
	element("[data-hc-pages-part=servr]").getBoundingClientRect = () => new DOMRect(0, 100, 260, 80);
	element("[data-hc-pages-part=other]").getBoundingClientRect = () => new DOMRect(0, 200, 260, 80);
	element("[data-hc-pages-part=inactive]").getBoundingClientRect = () => new DOMRect(0, 300, 260, 80);
	const terminalRow = element(`[data-hc-page-row="${TerminalApp}"]`);
	const memoryRow = element(`[data-hc-page-row="${MemoryApp}"]`);
	terminalRow.getBoundingClientRect = () => new DOMRect(0, 24, 260, 24);
	memoryRow.getBoundingClientRect = () => new DOMRect(0, 124, 260, 24);
	element(`[data-hc-page-handle="${MemoryApp}"]`).focus();
	memoryRow.dispatchEvent(
		new PointerEvent("pointerdown", {
			bubbles: true,
			cancelable: true,
			button: 0,
			pointerId: 1,
			clientX: 40,
			clientY: 136,
		}),
	);
	window.dispatchEvent(
		new PointerEvent("pointermove", { bubbles: true, cancelable: true, pointerId: 1, clientX: 40, clientY: 230 }),
	);
	await waitFor(() => assert.ok(element("[data-hc-pages-part=other] [data-end]") !== null));
	window.dispatchEvent(
		new PointerEvent("pointerup", { bubbles: true, cancelable: true, pointerId: 1, clientX: 40, clientY: 230 }),
	);
	await waitFor(() => assert.ok(element(`[data-hc-pages-part=other] [data-hc-page-row="${MemoryApp}"]`) !== null));
	assert.ok(document.activeElement === element(`[data-hc-page-handle="${MemoryApp}"]`), "the focus is on the handle");
	await page.user.click(element("[data-hc-pages-save]"));
	await waitFor(() => assert.ok(element("[data-hc-pages-edit]") === null, "the editor is closed"));
	assert.deepEqual(savedCalls, [{ roam: [TerminalApp], servr: [], other: [MemoryApp], inactive: [] }]);
	assert.ok(element(`[data-hc-right-section=other] [data-hc-page="${MemoryApp}"]`) !== null);
	assert.ok(element("[data-hc-right-section=servr]") === null, "no section for servr");
	assert.deepEqual(page.errors, []);
});

it("keeps a missing page's place when a page is dropped at its own place or its target goes away in Edit Pages", async () => {
	const initial: PageLists = {
		roam: [TerminalApp, "tenant.todos.todos", MemoryApp, "tenant.notes.notes"],
		servr: [],
		other: [],
		inactive: [],
	};
	savedPages.set({ lists: initial, fixed: false, fault: null });
	await waitFor(() => assert.ok(element(`[data-hc-right-section=roam] [data-hc-page="${MemoryApp}"]`) !== null));
	const rowOf = (id: string) => element(`[data-hc-page-row="${id}"]`);
	const live = () => element("[data-hc-pages-edit] [aria-live]")?.textContent ?? "";
	const openEdit = async () => {
		await page.user.click(element("[data-hc-pages-start]"));
		await waitFor(() => assert.ok(element("[data-hc-pages-edit]") !== null));
		element("[data-hc-pages-edit]").parentElement!.getBoundingClientRect = () => new DOMRect(0, 0, 260, 800);
		element("[data-hc-pages-part=roam]").getBoundingClientRect = () => new DOMRect(0, 100, 260, 100);
		element("[data-hc-pages-part=servr]").getBoundingClientRect = () => new DOMRect(0, 200, 260, 80);
		element("[data-hc-pages-part=other]").getBoundingClientRect = () => new DOMRect(0, 280, 260, 80);
		element("[data-hc-pages-part=inactive]").getBoundingClientRect = () => new DOMRect(0, 360, 260, 80);
		rowOf(TerminalApp).getBoundingClientRect = () => new DOMRect(0, 124, 260, 24);
		rowOf(MemoryApp).getBoundingClientRect = () => new DOMRect(0, 148, 260, 24);
	};
	await openEdit();
	const saidBefore = live();
	let sawLanding = false;
	const dropInPlace = async (id: string, y: number, pointerId: number) => {
		rowOf(id).dispatchEvent(
			new PointerEvent("pointerdown", {
				bubbles: true,
				cancelable: true,
				button: 0,
				pointerId,
				clientX: 40,
				clientY: y,
			}),
		);
		window.dispatchEvent(
			new PointerEvent("pointermove", { bubbles: true, cancelable: true, pointerId, clientX: 52, clientY: y }),
		);
		await waitFor(() => assert.ok(rowOf(id).hasAttribute("data-dragged")));
		if (element("[data-hc-pages-edit]").querySelector("[data-landing], [data-end]") !== null) sawLanding = true;
		window.dispatchEvent(
			new PointerEvent("pointerup", { bubbles: true, cancelable: true, pointerId, clientX: 52, clientY: y }),
		);
		await waitFor(() => assert.ok(!rowOf(id).hasAttribute("data-dragged")));
	};
	// Missing page between two visible neighbors, and missing page behind the last visible row.
	await dropInPlace(TerminalApp, 136, 1);
	await dropInPlace(MemoryApp, 160, 2);
	const saidAfterInPlace = live();
	await page.user.click(element("[data-hc-pages-save]"));
	await waitFor(() => assert.ok(element("[data-hc-pages-edit]") === null, "the editor is closed"));
	assert.deepEqual(savedCalls, [initial]);
	assert.equal(sawLanding, false);
	assert.equal(saidAfterInPlace, saidBefore);

	// The target row goes away during the drag: releasing before it changes nothing.
	await openEdit();
	rowOf(MemoryApp).dispatchEvent(
		new PointerEvent("pointerdown", {
			bubbles: true,
			cancelable: true,
			button: 0,
			pointerId: 3,
			clientX: 40,
			clientY: 160,
		}),
	);
	window.dispatchEvent(
		new PointerEvent("pointermove", { bubbles: true, cancelable: true, pointerId: 3, clientX: 40, clientY: 128 }),
	);
	await waitFor(() =>
		assert.ok(rowOf(MemoryApp).hasAttribute("data-dragged") && rowOf(TerminalApp).hasAttribute("data-landing")),
	);
	element(`[data-hc-page-put="${TerminalApp}"]`).focus();
	await page.user.keyboard("{Enter}");
	await waitFor(() =>
		assert.ok(element(`[data-hc-pages-part=inactive] [data-hc-page-row="${TerminalApp}"]`) !== null),
	);
	assert.ok(element("[data-hc-pages-edit]").querySelector("[data-landing], [data-end]") === null, "no mark of a drag");
	const saidAfterHide = live();
	const focusAfterHide = document.activeElement;
	window.dispatchEvent(
		new PointerEvent("pointerup", { bubbles: true, cancelable: true, pointerId: 3, clientX: 40, clientY: 128 }),
	);
	await waitFor(() => assert.ok(!rowOf(MemoryApp).hasAttribute("data-dragged")));
	const saidAfterDrop = live();
	const focusAfterDrop = document.activeElement;
	await page.user.click(element("[data-hc-pages-save]"));
	await waitFor(() => assert.ok(element("[data-hc-pages-edit]") === null, "the editor is closed"));
	assert.deepEqual(savedCalls, [
		initial,
		{ roam: ["tenant.todos.todos", MemoryApp, "tenant.notes.notes"], servr: [], other: [], inactive: [TerminalApp] },
	]);
	assert.equal(saidAfterDrop, saidAfterHide);
	assert.ok(focusAfterDrop === focusAfterHide, "the focus is the same after a drop");
	assert.deepEqual(page.errors, []);
});

it("drags a divider without re-rendering the rail or reading layout on move, and clears on lostpointercapture alone", async () => {
	const rail = element("aside:has([data-hc-rail])");
	const main = element("[data-hc-window] main");
	const divider = element("[data-hc-divider=rail]");
	let rectReads = 0;
	rail.getBoundingClientRect = () => {
		rectReads++;
		return new DOMRect(0, 0, 288, 800);
	};
	main.getBoundingClientRect = () => {
		rectReads++;
		return new DOMRect(0, 0, 732, 800);
	};
	const send = (type: string, clientX: number) =>
		divider.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, clientX }));

	/** How far the handle stands to the right of its place (px). */
	const offset = () => Number(/translate(?:X|3d)?\((-?[\d.]+)px/.exec(divider.style.transform)?.[1] ?? 0);

	page.rendered("LeftRail");
	page.rendered("Divider");
	send("pointerdown", 288);
	rectReads = 0;
	for (let step = 1; step <= 10; step++) send("pointermove", 288 + step * 5);
	// A render that a move asked for would come after this turn.
	await new Promise(requestAnimationFrame);
	await new Promise((resolve) => setTimeout(resolve, 0));
	assert.equal(rectReads, 0);
	assert.deepEqual(page.rendered("LeftRail"), []);
	assert.deepEqual(page.rendered("Divider"), []);
	assert.ok(divider.hasAttribute("data-moved"));
	assert.equal(offset(), 50);
	send("pointerup", 338);
	await waitFor(() => assert.equal(rail.style.getPropertyValue("--side-width"), "338px"));
	assert.ok(!divider.hasAttribute("data-moved"));
	assert.equal(offset(), 0);

	// A drag cut off by lostpointercapture alone clears the handle and leaves the saved width intact.
	send("pointerdown", 338);
	send("pointermove", 398);
	assert.ok(divider.hasAttribute("data-moved"));
	send("lostpointercapture", 398);
	assert.ok(!divider.hasAttribute("data-moved"));
	assert.equal(offset(), 0);
	assert.equal(rail.style.getPropertyValue("--side-width"), "338px");
	assert.deepEqual(page.errors, []);
});

it("shows page counts from the slot on the row, folded section and folded rail button, ignores inactive pages, and hides at 0", async () => {
	savedPages.set({
		lists: { roam: [], servr: [MemoryApp, TerminalApp], other: [], inactive: [] },
		fixed: false,
		fault: null,
	});
	await waitFor(() => assert.ok(element(`[data-hc-right-section=servr] [data-hc-page="${TerminalApp}"]`) !== null));
	const counts = slotOf(page.host, PageCounts);
	const rowPill = (id: string) => element(`[data-hc-page="${id}"] [data-hc-page-count]`);
	const sectionPill = () => element("[data-hc-right-section=servr] [aria-expanded] [data-hc-page-count]");
	const togglePill = () => element("[data-hc-right-rail-toggle] [data-hc-page-count]");

	page.rendered("RightRail");
	page.rendered("PagesSection");
	counts.set({
		[MemoryApp]: { count: 3, label: "3 waiting" },
		[TerminalApp]: { count: 2, label: "2 unopened" },
	});
	await waitFor(() => assert.equal(rowPill(MemoryApp)?.textContent, "3"));
	assert.equal(rowPill(MemoryApp).getAttribute("aria-label"), "3 waiting");
	assert.equal(rowPill(TerminalApp)?.textContent, "2");
	assert.equal(rowPill(TerminalApp).getAttribute("aria-label"), "2 unopened");
	assert.ok(sectionPill() === null);
	assert.ok(togglePill() === null);
	assert.deepEqual(page.rendered("RightRail"), []);
	assert.deepEqual(page.rendered("PagesSection"), []);

	// Above 99 caps at "99+" while keeping the full spoken label; changing one count does not redraw parent sections.
	counts.set((now) => ({ ...now, [MemoryApp]: { count: 105, label: "105 waiting" } }));
	await waitFor(() => assert.equal(rowPill(MemoryApp)?.textContent, "99+"));
	assert.equal(rowPill(MemoryApp).getAttribute("aria-label"), "105 waiting");
	assert.deepEqual(page.rendered("RightRail"), []);
	assert.deepEqual(page.rendered("PagesSection"), []);

	// Folding the section shows the sum on its heading.
	await page.user.click(element("[data-hc-right-section=servr] [aria-expanded]"));
	await waitFor(() => assert.equal(sectionPill()?.textContent, "99+"));
	assert.equal(sectionPill().getAttribute("data-hc-page-count"), "107");

	// An inactive page counts nowhere: neither in the folded section nor on the folded rail button.
	counts.set((now) => ({ ...now, [MemoryApp]: { count: 3, label: "3 waiting" } }));
	savedPages.set({
		lists: { roam: [], servr: [MemoryApp], other: [], inactive: [TerminalApp] },
		fixed: false,
		fault: null,
	});
	await waitFor(() => assert.equal(sectionPill()?.textContent, "3"));

	await page.user.click(element("[data-hc-right-rail-toggle]"));
	await waitFor(() => assert.equal(togglePill()?.textContent, "3"));

	// At 0 (or removed), the pill goes away everywhere.
	counts.set({
		[MemoryApp]: { count: 0, label: "0 waiting" },
		[TerminalApp]: { count: 2, label: "2 unopened" },
	});
	await waitFor(() => assert.ok(togglePill() === null));
	await page.user.click(element("[data-hc-right-rail-toggle]"));
	await waitFor(() => assert.ok(element("[data-hc-right-section=servr]") !== null));
	assert.ok(sectionPill() === null);
	await page.user.click(element("[data-hc-right-section=servr] [aria-expanded]"));
	await waitFor(() => assert.ok(element(`[data-hc-page="${MemoryApp}"]`) !== null));
	assert.ok(rowPill(MemoryApp) === null);
	assert.deepEqual(page.errors, []);
});

it("shows the Theme that counts on the picker, also before Pi answers, sets it, and gives a terminal no key of it", async () => {
	await page.close(context);
	await open(() => {
		localStorage.setItem("pi.chrome.remembered-theme", "dark");
		page.frames.gate(Theme.name);
	});
	const shown = () => element("[data-hc-theme]").dataset.hcTheme;
	const choice = (value: string) => element(`[data-hc-to-theme=${value}]`);
	assert.ok(page.frames.held().length > 0);
	assert.equal(shown(), "dark");
	element("[data-hc-theme]").focus();
	await page.user.keyboard("{Enter}");
	await waitFor(() => assert.equal(choice("dark").getAttribute("aria-checked"), "true"));
	assert.equal(choice("light").getAttribute("aria-disabled"), "true");

	// Pi answers, with System.
	page.frames.release();
	await waitFor(() => assert.equal(shown(), "system"));
	await page.user.click(choice("light"));
	await waitFor(() => assert.equal(shown(), "light"));
	assert.deepEqual(
		page.log.calls.flatMap(({ contract, params, method, args }) =>
			contract === MyPreferences.name && params.key === Theme.name && method === "set" ? [args] : [],
		),
		[{ version: Theme.version, value: "light" }],
	);
	await waitFor(() => assert.ok(document.activeElement === element("[data-hc-theme]")));
	await page.user.keyboard("x");
	assert.deepEqual(typed, {});
	assert.deepEqual(page.errors, []);
});

/** The person's own keys, as Pi Roam keeps them. */
const Keys: Preference<StoredChanges> = {
	name: "pi.commands.keys",
	version: 1,
	schema: map(unknown()) as Schema<StoredChanges>,
	default: {},
};
const savedKeys = () =>
	page.log.calls.flatMap(({ contract, params, method, args }) =>
		contract === MyPreferences.name && params.key === Keys.name && method === "set" ? [args] : [],
	);

/** Opens the hotkeys and their edit, for a person with these keys of their own. */
async function editHotkeys(own: StoredChanges) {
	page.behavior.setPreference(Keys, own);
	await page.user.click(element("[data-hc-hotkeys-open]"));
	await waitFor(() => assert.ok(element("[data-hc-hotkey]") !== null));
	await page.user.click(element("[data-hc-hotkeys-edit]"));
	await waitFor(() => assert.ok(element("[data-hc-hotkeys=edit]") !== null));
}
const hotkey = (command: string, part: string) => `[data-hc-hotkey="tenant.hc-window.${command}"] ${part}`;

const press = (init: KeyboardEventInit) =>
	document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }));

it("saves a recorded hotkey without running it, and keeps the keys of other commands that changed meanwhile", async () => {
	await editHotkeys({ "acme.garden.water": { add: ["alt+w"] }, "tenant.hc-window.zoom": { add: ["alt+z"] } });
	// A recording that the person drops changes nothing.
	await page.user.click(element(hotkey("go-right", "[data-hc-hotkey-add]")));
	await page.user.keyboard("{Alt>}{ArrowDown>}{/Alt}{Escape}{Alt>}");
	// Alt+Down is still held. Its repeat brings the next agent when no recording had the key.
	press({ key: "ArrowDown", code: "ArrowDown", altKey: true, repeat: true });
	await page.user.keyboard("{/ArrowDown}{/Alt}");
	await page.user.click(element(hotkey("go-left", '[data-hc-hotkey-remove="alt+h"]')));
	await page.user.click(element(hotkey("go-left", "[data-hc-hotkey-add]")));
	// The key of a command that hides the left rail.
	await page.user.keyboard("{Control>}{Shift>}b{/Shift}{/Control}");
	assert.ok(element("[data-hc-rail]") !== null);
	// A press of an input method, as Safari reports the first one, is no second step.
	press({ key: "a", code: "KeyA", keyCode: 229 });
	// Tab is a key of that command too. While no terminal has the keyboard, the window (keyboard.ts) can take a Tab that
	// comes within a second of another key.
	const tab = new KeyboardEvent("keydown", { key: "Tab", code: "Tab", bubbles: true, cancelable: true });
	Object.defineProperty(tab, "timeStamp", { value: performance.now() + 1000 });
	document.activeElement!.dispatchEvent(tab);
	await page.user.keyboard("{Enter}");
	await waitFor(() => assert.ok(element(hotkey("go-left", '[data-hc-hotkey-remove="mod+shift+b"]')) !== null));
	assert.ok(element("[data-hc-rail]") !== null);
	assert.deepEqual(savedKeys(), []);

	// Another tab changes the keys of other commands.
	page.behavior.setPreference(Keys, {
		"acme.garden.water": { add: ["alt+q"] },
		"acme.garden.plant": { add: ["alt+p"] },
		"tenant.hc-window.go-right": { add: ["alt+x"] },
	});
	await waitFor(() => assert.ok(element(hotkey("zoom", "[data-hc-hotkey-reset]")) === null));
	await page.user.click(element("[data-hc-hotkeys-save]"));
	await waitFor(() => assert.ok(element("[data-hc-hotkeys=view]") !== null));
	assert.deepEqual(savedKeys(), [
		{
			version: 1,
			value: {
				"acme.garden.water": { add: ["alt+q"] },
				"acme.garden.plant": { add: ["alt+p"] },
				"tenant.hc-window.go-right": { add: ["alt+x"] },
				"tenant.hc-window.go-left": { add: ["mod+shift+b"], remove: ["alt+h"] },
			},
		},
	]);
	assert.equal(element("[data-hc-team-row=t1]").getAttribute("aria-current"), "true");
	assert.deepEqual(typed, {});
	assert.deepEqual(page.errors, []);
});

it("writes nothing when the person discards the changes of the hotkeys", async () => {
	await editHotkeys({ "tenant.hc-window.zoom": { add: ["alt+z"] } });
	await page.user.click(element(hotkey("zoom", "[data-hc-hotkey-reset]")));
	await waitFor(() => assert.ok(element(hotkey("zoom", '[data-hc-hotkey-remove="alt+z"]')) === null));
	await page.user.click(element("[data-hc-hotkeys-discard]"));
	await waitFor(() => assert.ok(element("[data-hc-hotkeys=view]") !== null));
	await page.user.click(element("[data-hc-hotkeys-edit]"));
	await waitFor(() => assert.ok(element(hotkey("zoom", '[data-hc-hotkey-remove="alt+z"]')) !== null));
	assert.deepEqual(savedKeys(), []);
	assert.deepEqual(page.errors, []);
});
