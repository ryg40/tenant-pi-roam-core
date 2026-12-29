// The starts of the "+" of `tenant.hc-window`, through the component that it draws: a shell whose answer is lost, and the
// sheet for a space with an agent.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { ids, PHONE } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, standInValue } from "@earendil-works/pi-roam/v1/testing/page";
import { useComponent } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import { useState } from "react";
import { type Ask, StartDialog } from "../dialog.tsx";
import { type Board, HcStart, HcStartActions, type Started, type StartOrder } from "../own.ts";
import { type ThreadProps, ThreadStart } from "../thread-start.tsx";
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
	{ id: "two", name: "Agent two", models: ["large"], levels: ["high"], thread: true },
	{ id: "three", name: "Agent three", models: ["small"], levels: [], thread: true },
];

const none = async () => assert.fail("no test asks for it");

const STARTED: Started = { kind: "started", address: "far/t1" };

/** The orders that arrived, and the answer to each. */
const orders: StartOrder[] = [];
let answer: Started | Promise<Started>;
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
	await openPage();
});

async function openPage(storage: Record<string, string> = {}) {
	const start = async (order: StartOrder) => {
		orders.push(order);
		return answer;
	};
	const admit = { admit: () => constant(allow({})) };
	page = await pageStandIns(
		{
			storage,
			as: { person: ids.person("anna"), name: "Anna", owner: true },
			serve: [
				{
					serve: (host) => {
						const programs = async () => ({ kind: "read" as const, programs: PROGRAMS, left: [] });
						const others = { programs, startShell: none, openFirst: none, closeShell: none };
						host.serve(HcStartActions, () => ({ start, ...others }), admit);
						host.serve(
							HcStart,
							(_params, _who, _admitted, self) => ({
								board: board.watch(self),
								programs,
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
}

afterEach(() => page.close(context));

const shows = (selector: string) =>
	waitFor(() => {
		const element = document.querySelector<HTMLElement>(selector);
		assert.ok(element !== null);
		return element;
	});

const press = async (selector: string) => page.user.click(await shows(selector));

function Thread(props: Partial<ThreadProps>) {
	const Start = useComponent(ThreadStart);
	return Start === undefined ? null : (
		<Start
			folder="/work/shop"
			hasCoordinator={false}
			machine={null}
			name="shop"
			onStarted={(address) => started.push(address)}
			space="sp1"
			{...props}
		/>
	);
}

const terminal = {
	address: "far/t1",
	created: 1,
	machine: "far",
	space: "far/sp1",
	tab: "far/tb1",
	title: "agent",
	name: "",
	shares: false,
	program: "pi",
	folder: "/srv/api",
	state: "working",
	plainShell: false,
	turn: 0,
	unseen: false,
	pinned: false,
	helpers: [],
};

const blocked = { ...BOARD, terminals: [{ ...terminal, state: "blocked" }] };

/** The call already gives us the address. Only the list gives us the creation time. */
async function listed() {
	await page.screen.findByText(/far\/t1/);
	await waitFor(() => {
		const waits = Object.keys(window.localStorage).filter((key) => key.includes(":tenant.hc-start.first-message:"));
		assert.ok(waits.some((key) => JSON.parse(window.localStorage.getItem(key)!).value.created === terminal.created));
	});
}

async function atQuestion(props: Partial<ThreadProps> = {}) {
	board.set(blocked);
	page.render(<Thread {...props} />);
	const field = await page.screen.findByRole<HTMLTextAreaElement>("textbox");
	await page.user.type(field, "first message{Enter}");
	await listed();
	assert.equal(field.readOnly, true);
	return field;
}

it("does not open an old agent that worked after the person left its question", async () => {
	const field = await atQuestion();
	page.render(null);
	await waitFor(() => assert.ok(!field.isConnected));
	board.set({ ...BOARD, terminals: [{ ...terminal, state: "done", turn: 5 }] });
	page.render(<Thread hasCoordinator />);
	const next = await page.screen.findByRole<HTMLTextAreaElement>("textbox");
	await waitFor(() => assert.equal(next.readOnly, false));
	assert.equal(next.value, "");
	assert.deepEqual(started, []);
	assert.deepEqual(page.errors, []);
});

it("keeps the text after five continuous seconds idle before the first turn", async ({ mock }) => {
	const field = await atQuestion();
	const report = async (state: string) => {
		page.rendered("ThreadForm");
		board.set({ ...BOARD, terminals: [{ ...terminal, state }] });
		await waitFor(() => assert.ok(page.rendered("ThreadForm").length));
	};
	mock.timers.enable({ apis: ["setTimeout"] });
	await report("idle");
	mock.timers.tick(4_000);
	await report("blocked");
	await report("idle");
	mock.timers.tick(4_999);
	await new Promise((resolve) => setImmediate(resolve));
	assert.equal(field.readOnly, true);
	mock.timers.tick(1);
	mock.timers.reset();
	await waitFor(() => assert.equal(field.readOnly, false));
	assert.equal(field.value, "first message");
	await page.screen.findByText(/far\/t1 still runs/);
	page.render(null);
	await waitFor(() => assert.ok(!field.isConnected));
	page.render(<Thread />);
	await page.screen.findByText(/far\/t1 still runs/);
	assert.deepEqual(started, []);
	assert.deepEqual(page.errors, []);
});

it("restores the stored wait when the project no longer asks to resume", async () => {
	await atQuestion({ resume: { program: "two", session: "old" } });
	const storage = Object.fromEntries(Object.entries(window.localStorage));
	await page.close(context);
	await openPage(storage);
	page.render(<Thread hasCoordinator />);
	const field = await page.screen.findByRole<HTMLTextAreaElement>("textbox");
	assert.equal(field.readOnly, true);
	assert.equal(field.value, "first message");
	await page.user.type(field, "{Enter}");
	assert.equal(orders.length, 1);
	assert.deepEqual(started, []);
	assert.deepEqual(page.errors, []);
});

it("opens exactly once when the first list already shows the new agent working", async () => {
	board.set({ ...BOARD, terminals: [terminal] });
	page.render(<Thread />);
	const field = await page.screen.findByRole<HTMLTextAreaElement>("textbox");
	await page.user.type(field, "go{Enter}");
	await waitFor(() => assert.deepEqual(started, ["far/t1"]));
	assert.equal(field.value, "");
	assert.deepEqual(page.errors, []);
});

it("adds a line with Enter on a touch screen, and starts with the button only", async () => {
	page.behavior.setViewport(PHONE);
	page.render(<Thread />);
	const field = await page.screen.findByRole<HTMLTextAreaElement>("textbox");
	await page.user.type(field, "one{Enter}two");
	assert.equal(field.value, "one\ntwo");
	assert.equal(orders.length, 0);
	await press("[data-hc-start-submit]:not([disabled])");
	await waitFor(() => assert.equal(orders[0]?.thread?.message, "one\ntwo"));
	assert.deepEqual(page.errors, []);
});

it("sends just one order for two presses of Enter before the answer", async () => {
	const held = Promise.withResolvers<Started>();
	answer = held.promise;
	page.render(<Thread />);
	const field = await page.screen.findByRole<HTMLTextAreaElement>("textbox");
	await page.user.type(field, "go{Enter}{Enter}");
	await waitFor(() => assert.equal(orders.length, 1));
	held.resolve(STARTED);
	board.set({ ...BOARD, terminals: [terminal] });
	await waitFor(() => assert.deepEqual(started, ["far/t1"]));
	assert.equal(orders.length, 1);
	assert.equal(field.value, "");
	assert.deepEqual(page.errors, []);
});

const shell = { ...BOARD, terminals: [{ ...terminal, state: "", plainShell: true, program: "bash" }] };

it("keeps the first message when the new terminal returns to a shell instead of reporting an agent", async () => {
	page.render(<Thread />);
	const field = await page.screen.findByRole<HTMLTextAreaElement>("textbox");
	await page.user.type(field, "keep this{Enter}");
	await waitFor(() => assert.equal(orders.length, 1));
	board.set(shell);
	await page.screen.findByText(/far\/t1/);
	await waitFor(() => assert.equal(field.readOnly, false));
	assert.equal(field.value, "keep this");
	assert.deepEqual(started, []);
	assert.deepEqual(page.errors, []);
});

for (const { state, end } of [
	{ state: "blocked", end: shell },
	{ state: "", end: BOARD },
]) {
	it(`keeps the message when ${state ? "a blocked agent exits to its shell" : "the terminal disappears"}`, async () => {
		board.set({ ...BOARD, terminals: [{ ...terminal, state }] });
		page.render(<Thread />);
		const field = await page.screen.findByRole<HTMLTextAreaElement>("textbox");
		await page.user.type(field, "keep this{Enter}");
		await listed();
		assert.equal(field.readOnly, true);
		assert.equal(field.value, "keep this");
		assert.deepEqual(started, []);
		board.set(end);
		await waitFor(() => assert.equal(field.readOnly, false));
		assert.equal(field.value, "keep this");
		assert.deepEqual(started, []);
		assert.deepEqual(page.errors, []);
	});
}

it("keeps a refused first message and retries an unanswered start with its original id", async () => {
	answer = { kind: "refused", why: "folder", detail: "/missing" };
	page.render(<Thread />);
	const field = await page.screen.findByRole<HTMLTextAreaElement>("textbox");
	await page.user.type(field, "one{Shift>}{Enter}{/Shift}two{Enter}");
	await page.screen.findByText(/\/missing/);
	assert.equal(field.value, "one\ntwo");
	assert.deepEqual(orders[0]?.thread, { message: field.value, coordinatorOf: "shop", session: null });
	assert.deepEqual(started, []);
	answer = { kind: "refused", why: "unknown", detail: "" };
	await page.user.type(field, "{Enter}");
	await shows("[data-hc-start-again]");
	assert.equal(field.value, "one\ntwo");
	answer = STARTED;
	await press("[data-hc-start-again]");
	board.set({ ...BOARD, terminals: [terminal] });
	await waitFor(() => assert.deepEqual(started, ["far/t1"]));
	assert.notEqual(orders[0]?.id, orders[1]?.id);
	assert.deepEqual(orders[1], orders[2]);
	assert.equal(field.value, "");
	assert.deepEqual(page.errors, []);
});

it("keeps each project's choice and fixes the program when resuming a coordinator", async () => {
	page.render(<Thread hasCoordinator />);
	await press("[data-hc-start-program]");
	await press('[data-pick-option="three"]');
	await press("[data-hc-start-model]");
	await press('[data-pick-option="small"]');
	const send = async (message: string) => {
		const before = started.length;
		await page.user.type(await page.screen.findByRole("textbox"), message);
		await press("[data-hc-start-submit]:not([disabled])");
		board.set({ ...BOARD, terminals: [terminal] });
		await waitFor(() => assert.equal(started.length, before + 1));
	};
	await send("again");
	assert.equal(orders[0]?.thread?.coordinatorOf, null);
	assert.equal(orders[0]?.tab, null);
	const switchTo = async (props: Partial<ThreadProps>) => {
		const before = page.screen.getByRole("textbox");
		page.render(<Thread {...props} />);
		await waitFor(() => assert.ok(!before.isConnected));
	};
	await switchTo({ space: "sp2" });
	await send("elsewhere");
	assert.equal(orders[1]?.program, "two");
	await switchTo({});
	await send("continue");
	assert.equal(orders[2]?.program, "three");
	assert.equal(orders[2]?.model, "small");
	page.render(<Thread resume={{ program: "two", session: "old" }} />);
	await page.screen.findByRole("button", { name: "Resume" });
	await send("resume");
	assert.equal(orders[3]?.program, "two");
	assert.deepEqual(orders[3]?.thread, { message: "resume", coordinatorOf: "shop", session: "old" });
	assert.deepEqual(page.errors, []);
});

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
