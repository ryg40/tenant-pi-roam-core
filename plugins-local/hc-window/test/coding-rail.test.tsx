// A project's address, the page behind it and the one change a drag sends to hc.
import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context, defineFacet, epochNow } from "@earendil-works/pi-roam/v1";
import { ids, PHONE } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, standInValue } from "@earendil-works/pi-roam/v1/testing/page";
import { Components, componentOf, navigate } from "@earendil-works/pi-roam/v1/web";
import { useRoute } from "@earendil-works/pi-roam/v1/web/kit";
import { waitFor } from "@testing-library/dom";
import { CodingChat, Projects } from "../coding-chat.tsx";
import { ProjectChat, startPath, TerminalDrawer, ThreadStart } from "../coding-route.ts";
import { HcWindow, type Live, type Order, type Overview, type Space } from "../own.ts";
import { StartDialog } from "../start-dialog.ts";
import web from "../web.tsx";
import { home, terminal } from "./stand-in-terminal.tsx";

const space = (id: string, ...addresses: string[]): Space => ({
	id,
	name: id,
	kind: "space",
	machine: id.includes("/") ? "far" : "here",
	tabs: addresses.map((address) => ({
		id: address,
		name: address,
		nodes: [{ address, kind: "pane", within: null, share: 1, closed: false, front: false }],
	})),
});
const live: Live = {
	kind: "live",
	machines: [{ name: "far", state: "connected" }],
	ended: [],
	spaces: [space("garden", "t1"), space("Commandr", "t2"), space("shop", "t3"), space("far/shop", "far/t3", "far/t4")],
	terminals: ["t1", "t2", "t3", "far/t3", "far/t4"].map((address) =>
		terminal(address, { role: address === "far/t4" ? "worker" : "coordinator", program: "pi", created: 10 }),
	),
};

const retired = live.terminals.map((one) => (one.address === "t1" ? { ...one, role: "retired-coordinator" } : one));
const handedOver: Live = {
	...live,
	spaces: [space("garden", "t1", "t5"), ...live.spaces.slice(1)],
	terminals: [...retired, terminal("t5", { role: "coordinator", program: "pi", parent: "t1", created: 20 })],
};

let started: (address: string) => void;
const starts = defineFacet((_host, self) => {
	self.contribute(Components, [
		componentOf(StartDialog, ({ onStarted }) => {
			started = onStarted;
			return null;
		}),
		componentOf(ThreadStart, ({ resume, hasCoordinator, onStarted }) => {
			started = onStarted;
			return <input data-resume={resume?.session} data-new={hasCoordinator} />;
		}),
	]);
});
const drawers = defineFacet((_host, self) => {
	self.contribute(Components, [
		componentOf(TerminalDrawer, ({ shells }) => (
			<>
				{shells.map((shell) => (
					<input key={shell.address} data-shell={shell.address} />
				))}
			</>
		)),
	]);
});

const chats = defineFacet((_host, self) => {
	self.contribute(Components, [
		componentOf(ProjectChat, ({ address, current }) => <input data-agent={address} readOnly={!current} />),
	]);
});

function Coding() {
	const route = useRoute();
	return (
		<>
			<div data-coding-rail-scroll="">
				<Projects />
			</div>
			{route.kind === "home" && route.piece[0] === "~hc" && <CodingChat piece={route.piece} />}
		</>
	);
}

let page: PageStandIns;
let overview: ReturnType<typeof standInValue<Overview>>;
const orders: Order[] = [];
const order = () => [...document.querySelectorAll<HTMLElement>("[data-hc-space]")].map((el) => el.dataset.hcSpace);
const row = (id: string) => document.querySelector<HTMLElement>(`[data-hc-space="${id}"]`)!;
const agent = () => document.querySelector<HTMLInputElement>("[data-agent]");

async function openCoding({ owner = true, chat = true, initial = live as Overview, address = startPath } = {}) {
	orders.length = 0;
	overview = standInValue<Overview>(initial);
	page = await pageStandIns(
		{
			as: { person: ids.person("anna"), name: "Anna", owner },
			viewport: PHONE,
			address,
			serve: [
				{
					serve: (host) =>
						host.serve(
							HcWindow,
							(_params, _who, _admitted, self) => ({
								overview: overview.watch(self),
								arrange: async (order) => {
									orders.push(order);
									return { kind: "refused" as const, why: "conflict" as const, detail: "" };
								},
							}),
							{ admit: () => constant(allow({})) },
						),
				},
			],
			builtIns: ["things", "layout"],
			facets: [
				{ name: "pi.home", facet: home },
				{ name: "tenant.hc-window", facet: web },
				{ name: "tenant.hc-terminal", facet: drawers },
				{ name: "tenant.hc-start", facet: starts },
				...(chat ? [{ name: "tenant.hc-chat", facet: chats }] : []),
			],
		},
		context,
	);
	page.render(<Coding />);
	if (owner && initial.kind === "live") await waitFor(() => assert.ok(row("shop")));
}

afterEach(async () => {
	await page.close(context);
	assert.deepEqual(page.errors, []);
});

it("keeps the order through a state change and sends just one move on a drag", async () => {
	await openCoding();
	const kept = ["Commandr", "garden", "shop", "far/shop"];
	assert.deepEqual(order(), kept);
	const scroller = document.querySelector<HTMLElement>("[data-coding-rail-scroll]")!;
	scroller.getBoundingClientRect = () => new DOMRect(0, 0, 288, 600);
	scroller.scrollBy = () => {};
	row("garden").getBoundingClientRect = () => new DOMRect(0, 100, 260, 30);
	row("shop").getBoundingClientRect = () => new DOMRect(0, 130, 260, 30);
	const handle = row("shop").querySelector<HTMLElement>("[data-hc-space-handle]")!;
	await page.user.pointer([
		{ keys: "[TouchA>]", target: handle, coords: { clientY: 145 } },
		{ pointerName: "TouchA", coords: { clientY: 105 } },
	]);
	await waitFor(() => assert.ok(row("garden").hasAttribute("data-landing")));
	overview.set({
		...live,
		terminals: live.terminals.map((one) => (one.address === "t3" ? { ...one, group: "needs-you" } : one)),
	});
	await waitFor(() => assert.ok(row("shop").querySelector('[data-hc-state="needs-you"]')));
	assert.deepEqual(order(), kept);
	assert.deepEqual(orders, []);
	assert.ok(row("shop").hasAttribute("data-dragged"));
	assert.ok(row("garden").hasAttribute("data-landing"));
	await page.user.pointer("[/TouchA]");
	await waitFor(() => assert.ok(document.querySelector("[data-error-line]")));
	assert.deepEqual(orders, [{ kind: "space", machine: null, space: "shop", before: "garden" }]);
	assert.deepEqual(order(), kept);
	assert.equal(page.history.url, startPath);
});

it("distinguishes the same space on another computer, its folded agent and one Back", async () => {
	await openCoding();
	navigate("/-/~hc/t/t3?app=pi.coding.app");
	await waitFor(() => assert.equal(agent()?.dataset.agent, "t3"));
	assert.equal(row("shop").querySelector("a")?.getAttribute("aria-current"), "page");
	const far = row("far/shop");
	navigate("/-/~hc/t/far/t4?app=pi.coding.app");
	await waitFor(() => assert.equal(agent()?.dataset.agent, "far/t4"));
	assert.equal(far.querySelector("a")?.getAttribute("aria-current"), "page");
	await page.user.click(far.querySelector("button[aria-expanded]")!);
	assert.equal(far.querySelector("a")?.getAttribute("aria-current"), null);
	assert.equal(far.querySelector("li a")?.getAttribute("aria-current"), "page");
	await page.user.click(far.querySelector("button[aria-expanded]")!);
	assert.equal(far.querySelector("a")?.getAttribute("aria-current"), "page");
	const project = far.querySelector("a")!.getAttribute("href")!;
	assert.equal(project, "/-/~hc/p/far/shop?app=pi.coding.app");
	navigate(project);
	await waitFor(() => assert.equal(agent()?.dataset.agent, "far/t3"));
	await page.user.click(far.querySelector("button[aria-expanded]")!);
	const worker = far.querySelector("li a")!.getAttribute("href")!;
	assert.equal(worker, "/-/~hc/t/far/t4?app=pi.coding.app");
	navigate(worker);
	await waitFor(() => assert.equal(agent()?.dataset.agent, "far/t4"));
	assert.equal(far.querySelector("a")?.getAttribute("aria-current"), null);
	assert.equal(far.querySelector("li a")?.getAttribute("aria-current"), "page");
	page.back();
	await waitFor(() => assert.equal(agent()?.dataset.agent, "far/t3"));
	const open = agent();
	overview.set({
		...live,
		machines: [],
		spaces: live.spaces.filter(({ machine }) => machine !== "far"),
		terminals: live.terminals.filter(({ address }) => !address.startsWith("far/")),
	});
	await waitFor(() => assert.ok(agent()?.readOnly));
	assert.ok(agent() === open);
	assert.ok(!row("far/shop"));
	assert.equal(page.history.url, project);
});

it("keeps a shell viewer while its computer is absent and drops it on a current list without that shell", async () => {
	const remote: Live = {
		...live,
		spaces: [...live.spaces.slice(0, -1), space("far/shop", "far/t3", "far/t4", "far/t5")],
		terminals: [...live.terminals, terminal("far/t5", { group: null })],
	};
	await openCoding({ initial: remote, address: "/-/~hc/p/far/shop?app=pi.coding.app" });
	const shell = await waitFor(() => {
		const view = document.querySelector("[data-shell]");
		assert.ok(view);
		return view;
	});
	overview.set({ ...live, machines: [], spaces: live.spaces.slice(0, -1), terminals: live.terminals.slice(0, -2) });
	await waitFor(() => assert.ok(agent()?.readOnly));
	assert.ok(shell.isConnected);
	overview.set(remote);
	await waitFor(() => assert.equal(agent()?.readOnly, false));
	assert.ok(shell.isConnected);
	overview.set(live);
	await waitFor(() => assert.ok(!shell.isConnected));
});

it("ignores a late start after Back leaves New", async () => {
	await openCoding();
	navigate(row("garden").querySelector<HTMLAnchorElement>('a[href*="/n/"]')!.getAttribute("href")!);
	await waitFor(() => assert.ok(document.querySelector('[data-new="true"]')));
	page.back();
	await waitFor(() => assert.equal(page.history.url, startPath));
	started("t1");
	assert.equal(page.history.url, startPath);
});

it("follows a handoff after New without adding a Back step", async () => {
	await openCoding();
	await page.user.click(page.screen.getByRole("button", { name: "New" }));
	started("t1");
	await waitFor(() => assert.equal(agent()?.dataset.agent, "t1"));
	assert.equal(page.history.url, row("garden").querySelector("a")!.getAttribute("href"));
	overview.set(handedOver);
	await waitFor(() => assert.equal(agent()?.dataset.agent, "t5"));
	assert.equal(page.history.url, row("garden").querySelector("a")!.getAttribute("href"));
	page.back();
	await waitFor(() => assert.equal(page.history.url, startPath));
});

it("keeps the chat through a failed handoff and puts the project back in its place", async () => {
	await openCoding();
	const kept = order();
	const project = row("garden").querySelector("a")!.getAttribute("href")!;
	navigate(project);
	await waitFor(() => assert.equal(agent()?.dataset.agent, "t1"));
	const open = agent();
	overview.set(handedOver);
	await waitFor(() => assert.equal(agent()?.dataset.agent, "t5"));
	assert.ok(agent() === open);
	overview.set({
		...live,
		terminals: retired,
		ended: [
			{
				address: "t5",
				name: "",
				space: "garden",
				program: "pi",
				role: "coordinator",
				parent: "t1",
				created: 20,
				folder: "/work",
				project: "garden",
				resume: { program: "pi", session: "/next.jsonl" },
			},
		],
	});
	await waitFor(() => assert.ok(agent()?.readOnly));
	assert.ok(agent() === open);
	assert.ok(!row("garden"));
	assert.ok(document.querySelector("[data-resume]") === null, "no agent to resume");
	overview.set(live);
	await waitFor(() => assert.equal(agent()?.dataset.agent, "t1"));
	assert.ok(agent() === open && !open?.readOnly);
	assert.deepEqual(order(), kept);
	assert.equal(row("garden").querySelector("a")!.getAttribute("href"), project);
	assert.equal(page.history.url, project);
});

it("opens the local Commandr by its project address, without adding a Back step", async () => {
	await openCoding();
	navigate("/-/~hc/commandr?app=pi.coding.app");
	await waitFor(() => assert.equal(agent()?.dataset.agent, "t2"));
	assert.equal(page.history.url, row("Commandr").querySelector("a")!.getAttribute("href"));
	page.back();
	await waitFor(() => assert.equal(page.history.url, startPath));
});

it("keeps a valid address with no agent, but replaces a malformed one without a Back step", async () => {
	await openCoding();
	const missing = "/-/~hc/p/away?app=pi.coding.app";
	navigate(missing);
	await waitFor(() => assert.ok(document.querySelector("output")));
	assert.equal(page.history.url, missing);
	navigate("/-/~hc/t/far/other/t1?app=pi.coding.app");
	await waitFor(() => assert.equal(page.history.url, startPath));
	page.back();
	await waitFor(() => assert.equal(page.history.url, missing));
});

it("resumes the last coordinator after its last tab closes, until hc forgets it", async () => {
	const ended: Live = {
		...live,
		spaces: live.spaces.slice(1),
		terminals: live.terminals.slice(1),
		ended: [
			{
				address: "t1",
				name: "",
				space: "garden",
				program: "pi",
				role: "coordinator",
				parent: "",
				created: 10,
				folder: "/work",
				project: "garden",
				resume: { program: "pi", session: "/last.jsonl" },
			},
		],
	};
	await openCoding({ address: "/-/~hc/p/garden?app=pi.coding.app" });
	await waitFor(() => assert.equal(agent()?.dataset.agent, "t1"));
	const open = agent();
	overview.set(ended);
	await waitFor(() =>
		assert.equal(document.querySelector<HTMLElement>("[data-resume]")?.dataset.resume, "/last.jsonl"),
	);
	// The person can be at work in the chat.
	assert.ok(agent() === open);
	assert.ok(row("garden"));
	overview.set({ ...ended, ended: [] });
	await waitFor(() => assert.ok(!row("garden")));
	assert.ok(document.querySelector("[data-resume]") === null, "no agent to resume");
});

it("opens the coordinator's terminal when the chat plugin is absent", async () => {
	await openCoding({ chat: false });
	navigate(row("shop").querySelector("a")!.getAttribute("href")!);
	await waitFor(() => assert.equal(page.history.url, "/-/t3?app=tenant.hc-terminal.terminal"));
});

it("shows neither projects nor a chat to someone who is not an owner", async () => {
	await openCoding({ owner: false });
	navigate("/-/~hc/p/shop?app=pi.coding.app");
	await waitFor(() => assert.ok(document.querySelector("[data-things-not-available]")));
	assert.deepEqual(order(), []);
	assert.ok(!agent());
});

it("keeps the last list marked old and locks its handles when the local link goes", async () => {
	await openCoding();
	navigate("/-/~hc/p/shop?app=pi.coding.app");
	await waitFor(() => assert.equal(agent()?.dataset.agent, "t3"));
	const kept = order();
	overview.set({ kind: "lost", why: "silent", since: epochNow() });
	await waitFor(() => assert.ok(agent()?.readOnly));
	assert.deepEqual(order(), kept);
	assert.ok(row("shop").hasAttribute("data-hc-old"));
	assert.ok(row("shop").querySelector<HTMLButtonElement>("[data-hc-space-handle]")?.disabled);
	assert.ok(document.querySelector("[data-coding-rail-scroll] output") === null, "no message in the rail");
});

it("waits for the first list before opening a project chat", async () => {
	await openCoding({ initial: { kind: "connecting" }, address: "/-/~hc/p/shop?app=pi.coding.app" });
	await waitFor(() => assert.ok(document.querySelector("output")));
	assert.ok(agent() === null, "no agent in the rail");
	overview.set(live);
	await waitFor(() => assert.equal(agent()?.dataset.agent, "t3"));
	assert.ok(document.querySelector("output") === null, "the message is gone");
});
