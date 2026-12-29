// Where typed keys go in the team while its tiles move, with a stand-in for the page of `tenant.hc-terminal`.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, standInValue } from "@earendil-works/pi-roam/v1/testing/page";
import { waitFor } from "@testing-library/dom";
import { useState } from "react";
import { type TeamPlace, windowPath } from "../hold.ts";
import { HcWindow, type Live, type Overview } from "../own.ts";
import web from "../web.tsx";
import { TeamView } from "../window-view.tsx";
import { dropped, home, terminal, terminals, typed } from "./stand-in-terminal.tsx";

/** Gives events the clock of `performance.now()`, as a browser does. jsdom gives them the time since 1970. */
function browserEventTimes() {
	const { prototype } = window.Event;
	const since1970 = Object.getOwnPropertyDescriptor(prototype, "timeStamp")!.get!;
	Object.defineProperty(prototype, "timeStamp", {
		get(this: Event) {
			return since1970.call(this) - performance.timeOrigin;
		},
	});
}

/** Longer than a press is stopped after the tiles moved. */
const settled = () => new Promise((resolve) => setTimeout(resolve, 600));

/** Mounts the team anew, as Pi Roam does when a plugin changes. */
let mountAnew: () => void;

/** The team at an address of its own. */
function Team() {
	const [mount, setMount] = useState(0);
	mountAnew = () => setMount((now) => now + 1);
	const [place, go] = useState<TeamPlace | undefined>({ space: "s1", tab: "workers" });
	return (
		<TeamView
			focus={null}
			key={mount}
			path={[]}
			root={null}
			route={{ value: place, inner: [], go: (to) => go(to), replace: (to) => go(to) }}
		/>
	);
}

/** One space with these agents, each `[address, role]`, in the order in which they started. */
function liveWith(...agents: readonly (readonly [string, string])[]): Live {
	return {
		kind: "live",
		machines: [],
		spaces: [
			{
				id: "s1",
				kind: "space",
				name: "one",
				machine: "",
				tabs: agents.map(([address]) => ({
					id: `tab of ${address}`,
					name: address,
					nodes: [{ within: null, kind: "pane" as const, share: 1, address, closed: false, front: false }],
				})),
			},
		],
		terminals: agents.map(([address, role]) => terminal(address, { role, created: Number(address.slice(1)) + 1 })),
		ended: [],
	};
}

/** These tests change no layout. */
const arrange = () => assert.fail("a change of the layout");

let page: PageStandIns;
let overview: ReturnType<typeof standInValue<Overview>>;

const field = (address: string) => page.screen.getByRole("textbox", { name: address });
const tiles = (...addresses: readonly string[]) =>
	waitFor(() =>
		assert.deepEqual(
			[...document.querySelectorAll("[data-hc-pane]")].map((pane) => pane.getAttribute("data-hc-pane")),
			addresses,
		),
	);
const noKeyboard = () => document.querySelector("[data-hc-no-keyboard]") !== null;

beforeEach(async () => {
	for (const address of Object.keys(typed)) delete typed[address];
	dropped.length = 0;
	overview = standInValue<Overview>(liveWith(["t1", "worker"], ["t2", "worker"], ["t3", "reviewer"]));
	page = await pageStandIns(
		{
			as: { person: ids.person("anna"), name: "Anna", owner: true },
			serve: [
				{
					serve: (host) =>
						host.serve(
							HcWindow,
							(_params, _who, _admitted, self) => ({ overview: overview.watch(self), arrange }),
							{
								admit: () => constant(allow({})),
							},
						),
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
	browserEventTimes();
	page.render(<Team />);
	await tiles("t1", "t2");
	await settled();
	await page.user.keyboard("x{Enter}");
	assert.deepEqual(typed, {}, "no terminal has the keyboard before the person chose one");
	await page.user.click(field("t1"));
	await page.user.keyboard("a");
	assert.deepEqual(typed, { t1: ["a"] });
});

afterEach(() => page.close(context));

it("leaves the keys with their terminal while agents start and end around it, and with none when it ends", async () => {
	overview.set(liveWith(["t0", "worker"], ["t1", "worker"], ["t2", "worker"], ["t4", "worker"]));
	await tiles("t0", "t1", "t2", "t4");
	await page.user.keyboard("b");
	overview.set(liveWith(["t1", "worker"], ["t4", "worker"]));
	await tiles("t1", "t4");
	await page.user.keyboard("c");
	assert.deepEqual(typed, { t1: ["a", "b", "c"] });
	// A replacement at the same address releases the keyboard until the person chooses it.
	const replaced = liveWith(["t1", "worker"], ["t4", "worker"]);
	overview.set({
		...replaced,
		terminals: replaced.terminals.map((one) => (one.address === "t1" ? { ...one, created: 999 } : one)),
	});
	await waitFor(() =>
		assert.equal(document.querySelector('[data-hc-pane="t1"]')?.getAttribute("data-hc-created"), "999"),
	);
	await new Promise(requestAnimationFrame);
	await page.user.keyboard("xyz{Enter}");
	assert.deepEqual(typed, { t1: ["a", "b", "c"] });
	assert.ok(noKeyboard());
	await settled();
	await page.user.click(field("t1"));
	overview.set(liveWith(["t4", "worker"]));
	await tiles("t4");
	await page.user.keyboard("d{Enter}{Tab}e");
	assert.deepEqual(typed, { t1: ["a", "b", "c"] });
	assert.ok(noKeyboard());
	await settled();
	await page.user.click(field("t4"));
	await page.user.keyboard("f");
	assert.deepEqual(typed, { t1: ["a", "b", "c"], t4: ["f"] });
	assert.deepEqual(page.errors, []);
});

it("gives the keys to no terminal after a press that comes just after the tiles moved", async () => {
	const early = new window.PointerEvent("pointerdown", { bubbles: true, cancelable: true });
	overview.set(liveWith(["t0", "worker"], ["t1", "worker"], ["t2", "worker"]));
	await tiles("t0", "t1", "t2");
	await page.user.click(field("t0"));
	await page.user.keyboard("b{Enter}");
	assert.deepEqual(typed, { t1: ["a"] });
	assert.ok(noKeyboard());
	await settled();
	assert.ok(!field("t0").dispatchEvent(early), "stopped, also when the page handles it late");
	await page.user.click(field("t0"));
	await page.user.keyboard("c");
	assert.deepEqual(typed, { t1: ["a"], t0: ["c"] });
	assert.deepEqual(page.errors, []);
});

it("lets a file that is dropped just after the tiles moved go nowhere, and the browser does not open it", async () => {
	const drop = () => new window.Event("drop", { bubbles: true, cancelable: true });
	overview.set(liveWith(["t0", "worker"], ["t1", "worker"], ["t2", "worker"]));
	await tiles("t0", "t1", "t2");
	assert.ok(!field("t0").dispatchEvent(drop()), "the browser does nothing with it");
	assert.deepEqual(dropped, []);
	await settled();
	assert.ok(noKeyboard());
	field("t0").dispatchEvent(drop());
	assert.deepEqual(dropped, ["t0"]);
	assert.deepEqual(page.errors, []);
});

it("gives the keys to no terminal after a press that comes just after another coordinator became the active one", async () => {
	const now = liveWith(["t1", "coordinator"], ["t5", "coordinator"]);
	const starting = {
		...now,
		terminals: now.terminals.map((one) => (one.address === "t5" ? { ...one, group: null } : one)),
	};
	overview.set(starting);
	await page.user.click(document.querySelector('[data-hc-team-tab="coordinator"]')!);
	await tiles("t1");
	await settled();
	overview.set(now);
	await tiles("t5");
	await page.user.click(field("t5"));
	await page.user.keyboard("b{Enter}");
	assert.deepEqual(typed, { t1: ["a"] });
	assert.ok(noKeyboard());
	assert.deepEqual(page.errors, []);
});

it("goes to the window with the address of the terminal in use, also after it ended", async () => {
	const toWindow = () => document.querySelector("[data-hc-to-window]")?.getAttribute("href");
	assert.equal(toWindow(), windowPath("t1"));
	overview.set(liveWith(["t2", "worker"]));
	await tiles("t2");
	assert.equal(toWindow(), windowPath("t1"));
	assert.deepEqual(page.errors, []);
});

it("gives the keys to no terminal after a change of the tab, of the role of the terminal, or of a plugin", async () => {
	await page.user.click(document.querySelector('[data-hc-team-tab="reviewers"]')!);
	await tiles("t3");
	await page.user.keyboard("b{Enter}");
	await page.user.click(document.querySelector('[data-hc-team-tab="workers"]')!);
	await tiles("t1", "t2");
	await page.user.keyboard("c{Enter}");
	assert.deepEqual(typed, { t1: ["a"] });
	await page.user.click(field("t1"));
	overview.set(liveWith(["t1", "reviewer"], ["t2", "worker"], ["t3", "reviewer"]));
	await tiles("t2");
	await page.user.keyboard("d{Enter}");
	assert.deepEqual(typed, { t1: ["a"] });
	await settled();
	await page.user.click(field("t2"));
	await page.user.keyboard("e");
	const old = document.querySelector("[data-hc-team]");
	mountAnew();
	await waitFor(() => assert.ok(document.querySelector("[data-hc-team]") !== old));
	await tiles("t2");
	await page.user.keyboard("f{Enter}");
	assert.deepEqual(typed, { t1: ["a"], t2: ["e"] });
	assert.ok(noKeyboard());
	assert.deepEqual(page.errors, []);
});

it("leaves the keys with the old coordinator when a new one starts and takes the most room", async () => {
	overview.set(liveWith(["t1", "coordinator"], ["t2", "worker"]));
	await page.user.click(document.querySelector('[data-hc-team-tab="coordinator"]')!);
	await tiles("t1");
	await page.user.click(field("t1"));
	await page.user.keyboard("b");
	overview.set(liveWith(["t1", "coordinator"], ["t2", "worker"], ["t5", "coordinator"]));
	await tiles("t1", "t5");
	await page.user.keyboard("c");
	assert.deepEqual(typed, { t1: ["a", "b", "c"] });
	assert.deepEqual(page.errors, []);
});

it("names the other machines in the menu of the spaces, also when Commandr of one of them stands first", async () => {
	const { spaces, terminals: here } = liveWith(["t1", "worker"]);
	const [one] = spaces;
	const on = (machine: string, name: string) => ({
		...one!,
		id: `${machine}/${name}`,
		name,
		machine,
		tabs: [
			{
				id: `${machine}/tab of ${name}`,
				name,
				nodes: [{ ...one!.tabs[0]!.nodes[0]!, address: `${machine}/${name}` }],
			},
		],
	});
	overview.set({
		kind: "live",
		machines: [{ name: "laptop", state: "connected" }],
		spaces: [{ ...one!, machine: "pi" }, on("laptop", "other"), on("laptop", "commandr")],
		terminals: [...here, terminal("laptop/other"), terminal("laptop/commandr")],
		ended: [],
	});
	await tiles("t1");
	await settled();
	await page.user.click(document.querySelector("[data-hc-team-space]")!);
	const items = () => [...document.querySelectorAll<HTMLElement>("[data-hc-to-space]")];
	await waitFor(() =>
		assert.deepEqual(
			items().map((item) => item.dataset.hcToSpace),
			["laptop/commandr", "s1", "laptop/other"],
		),
	);
	const [commandr, local, other] = items().map((item) => item.textContent ?? "");
	assert.match(commandr!, /laptop/);
	assert.doesNotMatch(local!, /\bpi\b/);
	assert.match(other!, /laptop/);
	assert.deepEqual(page.errors, []);
});
