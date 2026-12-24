// What the window writes into the shared layout, with a stand-in for its object.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { DESKTOP, ids, PHONE } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, standInValue } from "@earendil-works/pi-roam/v1/testing/page";
import { waitFor } from "@testing-library/dom";
import { useState } from "react";
import { HcWindow, type Live, type Node, type Order, type Overview } from "../own.ts";
import web from "../web.tsx";
import { WindowView } from "../window-view.tsx";
import { terminal, terminals } from "./stand-in-terminal.tsx";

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
const orders: Order[] = [];

beforeEach(async () => {
	orders.length = 0;
	overview = standInValue<Overview>(layout);
	const arrange = async (order: Order) => {
		orders.push(order);
		return { kind: "arranged" as const };
	};
	page = await pageStandIns(
		{
			as: { person: ids.person("anna"), name: "Anna", owner: true },
			viewport: PHONE,
			serve: [
				{
					serve: (host) =>
						host.serve(
							HcWindow,
							(_params, _who, _admitted, self) => ({ overview: overview.watch(self), arrange }),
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
});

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
	await waitFor(() => assert.deepEqual(orders, [{ tab: "a", change: { kind: "open", views: ["t2"] } }]));
	assert.deepEqual(page.errors, []);
});
