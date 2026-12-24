// The two rails: no key that is pressed in them reaches a terminal, also after what had the focus went away, with a stand-in for the page of `tenant.hc-terminal`.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, standInValue } from "@earendil-works/pi-roam/v1/testing/page";
import { useHostedRoute } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import { useState } from "react";
import { windowRoute } from "../hold.ts";
import { HcWindow, type Node, type Overview, type Terminal } from "../own.ts";
import web from "../web.tsx";
import { WindowView } from "../window-view.tsx";
import { terminal, terminals, typed } from "./stand-in-terminal.tsx";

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
const element = (selector: string) => document.querySelector<HTMLElement>(selector)!;
const hasFocus = (address: string) =>
	waitFor(() => assert.equal(document.activeElement?.getAttribute("aria-label"), address));

beforeEach(async () => {
	for (const address of Object.keys(typed)) delete typed[address];
	overview = standInValue<Overview>(overviewOf(worker, coordinator));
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
			],
			builtIns: ["things", "layout"],
			facets: [
				{ name: "tenant.hc-window", facet: web },
				{ name: "tenant.hc-terminal", facet: terminals },
			],
		},
		context,
	);
	page.render(<Window />);
	await hasFocus("t1");
	// The window gives the terminal in use the focus once more in the next frame.
	await new Promise(requestAnimationFrame);
	await new Promise(requestAnimationFrame);
});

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
