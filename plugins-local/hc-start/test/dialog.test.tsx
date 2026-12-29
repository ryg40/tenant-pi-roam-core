// The starts of the "+" of `tenant.hc-window`, through the component that it draws: a shell whose answer is lost, and the
// sheet for a space with an agent.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, standInValue } from "@earendil-works/pi-roam/v1/testing/page";
import { useComponent } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import { useState } from "react";
import { type Ask, StartDialog } from "../dialog.tsx";
import { type Board, HcStart, HcStartActions, type Started, type StartOrder } from "../own.ts";
import web from "../web.tsx";

const BOARD: Extract<Board, { readonly kind: "live" }> = {
	kind: "live",
	here: "desk",
	machines: [{ name: "far", connected: true }],
	spaces: [
		{ id: "sp1", name: "shop", machine: null, folder: "/work/shop", tabs: [] },
		{ id: "far/sp1", name: "api", machine: "far", folder: "/srv/api", tabs: [] },
		{ id: "far/sp2", name: "site", machine: "far", folder: "/srv/site", tabs: [] },
	],
	terminals: [],
};

const PROGRAMS = [
	{ id: "one", name: "Agent one", models: [], levels: [] },
	{ id: "two", name: "Agent two", models: ["large"], levels: ["high"] },
];

const none = async () => assert.fail("no test asks for it");

const STARTED: Started = { kind: "started", address: "far/t1" };

/** The orders that arrived, and the answer to each. */
const orders: StartOrder[] = [];
let answer: Started;
let board: ReturnType<typeof standInValue<Board>>;
const started: string[] = [];
/** Asks in the page of the test that runs; unset until it is drawn. */
let ask: ((what: Ask) => void) | undefined;
let page: PageStandIns;

function Asking() {
	const Dialog = useComponent(StartDialog);
	const [asked, setAsked] = useState<{ readonly nth: number; readonly what: Ask }>();
	ask = (what) => setAsked((last) => ({ nth: (last?.nth ?? 0) + 1, what }));
	if (Dialog === undefined || asked === undefined) return null;
	const end = () => setAsked((now) => (now === asked ? undefined : now));
	return (
		<Dialog
			ask={asked.what}
			key={asked.nth}
			onClose={end}
			onEnded={none}
			onRefused={none}
			onStarted={(address) => {
				started.push(address);
				end();
			}}
		/>
	);
}

beforeEach(async () => {
	orders.length = 0;
	answer = STARTED;
	started.length = 0;
	ask = undefined;
	board = standInValue<Board>(BOARD);
	const start = async (order: StartOrder) => {
		orders.push(order);
		return answer;
	};
	const admit = { admit: () => constant(allow({})) };
	page = await pageStandIns(
		{
			as: { person: ids.person("anna"), name: "Anna", owner: true },
			serve: [
				{
					serve: (host) => {
						const others = { programs: none, startShell: none, openFirst: none, closeShell: none };
						host.serve(HcStartActions, () => ({ start, ...others }), admit);
						host.serve(
							HcStart,
							(_params, _who, _admitted, self) => ({
								board: board.watch(self),
								programs: async () => ({ kind: "read" as const, programs: PROGRAMS, left: [] }),
								start,
								startShell: none,
								rename: none,
								pin: none,
								markSeen: none,
								move: none,
								close: none,
								closeShell: none,
								renameTab: none,
								closeTab: none,
							}),
							admit,
						);
					},
				},
			],
			builtIns: ["things", "layout"],
			facets: [{ name: "tenant.hc-start", facet: web }],
		},
		context,
	);
	page.render(<Asking />);
	await waitFor(() => assert.ok(ask !== undefined));
});

afterEach(() => page.close(context));

const shows = (selector: string) =>
	waitFor(() => {
		const element = document.querySelector<HTMLElement>(selector);
		assert.ok(element !== null);
		return element;
	});

const press = async (selector: string) => page.user.click(await shows(selector));

it("sends a shell whose answer was lost again as the same start, also after another press on the entry", async () => {
	answer = { kind: "refused", why: "unknown", detail: "" };
	ask?.({ kind: "new-shell", machine: "far" });
	const again = await shows("[data-hc-start-again]");
	ask?.({ kind: "new-shell", machine: null });
	await waitFor(() => assert.ok(!again.isConnected));
	answer = STARTED;
	await press("[data-hc-start-again]");
	await waitFor(() => assert.deepEqual(started, ["far/t1"]));
	assert.deepEqual(orders, [orders[0], orders[0]]);
	assert.deepEqual(page.errors, []);
});

it("starts in the folder that the sheet showed, also when its space ended meanwhile", async () => {
	ask?.({ kind: "new-agent", machine: "far" });
	await shows("[data-hc-start-submit]:not([disabled])");
	// The sheet names the machine that is not connected: with it, the new list shows.
	board.set({
		...BOARD,
		machines: [...BOARD.machines, { name: "near", connected: false }],
		spaces: BOARD.spaces.filter(({ id }) => id !== "far/sp1"),
	});
	await waitFor(() => assert.match(document.querySelector("[data-hc-start-agent]")?.textContent ?? "", /near/));
	await press("[data-hc-start-submit]");
	await waitFor(() =>
		assert.deepEqual(
			orders.map(({ folder }) => folder),
			["/srv/api"],
		),
	);
	assert.deepEqual(page.errors, []);
});

it("starts nothing while the machine is not connected", async () => {
	ask?.({ kind: "new-agent", machine: "far" });
	await shows("[data-hc-start-submit]:not([disabled])");
	board.set({ ...BOARD, machines: [{ name: "far", connected: false }] });
	await press("[data-hc-start-submit][disabled]");
	assert.deepEqual(orders, []);
	board.set(BOARD);
	await press("[data-hc-start-submit]:not([disabled])");
	await waitFor(() =>
		assert.deepEqual(
			orders.map(({ machine }) => machine),
			["far"],
		),
	);
	assert.deepEqual(page.errors, []);
});

it("starts the chosen agent in the chosen folder of the machine, in a new space", async () => {
	ask?.({ kind: "new-agent", machine: "far" });
	await press("[data-hc-start-folder]");
	await press('[data-pick-option="/srv/site"]');
	await press("[data-hc-start-program]");
	await press('[data-pick-option="two"]');
	await press("[data-hc-start-level]");
	await press('[data-pick-option="high"]');
	await press("[data-hc-start-submit]");
	await waitFor(() => assert.deepEqual(started, ["far/t1"]));
	assert.deepEqual(
		orders.map(({ id: _id, ...order }) => order),
		[
			{
				machine: "far",
				space: null,
				tab: null,
				split: "auto",
				beside: null,
				folder: "/srv/site",
				program: "two",
				model: null,
				level: "high",
				name: "",
			},
		],
	);
	assert.deepEqual(page.errors, []);
});
