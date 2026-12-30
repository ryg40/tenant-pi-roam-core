// Which view a terminal starts with on a phone, with stand-ins for the pages of `tenant.hc-terminal` and `tenant.hc-chat`.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context, defineFacet } from "@earendil-works/pi-roam/v1";
import { DESKTOP, ids, PHONE } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, standInValue } from "@earendil-works/pi-roam/v1/testing/page";
import { type AppProps, appView, plugin, slotOf, TerminalIcon } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import { Chats, NoChats, windowRoute } from "../hold.ts";
import { messages } from "../messages.ts";
import { HcWindow, type Live, type Overview, type Terminal } from "../own.ts";
import web from "../web.tsx";
import { WindowView } from "../window-view.tsx";
import { home, terminal, terminals, typed } from "./stand-in-terminal.tsx";

const chats = defineFacet((_host, self) => {
	appView(self, {
		id: plugin("tenant.hc-chat").app("chat"),
		title: messages.message("title"),
		icon: TerminalIcon,
		component: ({ route }: AppProps<string | undefined>) => (
			<textarea aria-label={`message to ${route.value}`} data-hc-message="" />
		),
		route: windowRoute,
		listed: false,
	});
});

/** One space with a tab for each of `agents`. */
const liveWith = (...agents: Terminal[]): Live => ({
	kind: "live",
	machines: [],
	spaces: [
		{
			id: "s1",
			kind: "space",
			name: "one",
			machine: "",
			tabs: agents.map(({ address }) => ({
				id: `tab of ${address}`,
				name: address,
				nodes: [{ within: null, kind: "pane" as const, share: 1, address, closed: false, front: false }],
			})),
		},
	],
	terminals: agents,
	ended: [],
});

const coordinator = terminal("t1", { role: "coordinator", program: "pi" });
const secondCoordinator = terminal("t6", { role: "coordinator", program: "pi" });
const worker = terminal("t2", { role: "worker", program: "pi" });
/** Its program has no chat. */
const unread = terminal("t3", { role: "coordinator", program: "other" });
const retired = terminal("t4", { role: "retired-coordinator", program: "pi" });

let page: PageStandIns;
let overview: ReturnType<typeof standInValue<Overview>>;

const goTo = (value: string | undefined) =>
	page.render(<WindowView focus={null} path={[]} root={null} route={{ value, inner: [], go: goTo, replace: goTo }} />);

/** Starts a page with what an earlier one stored. */
async function start(viewport = PHONE, storage: Readonly<Record<string, string>> = {}) {
	page = await pageStandIns(
		{
			as: { person: ids.person("anna"), name: "Anna", owner: true },
			viewport,
			storage,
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
				{ name: "pi.home", facet: home },
				{ name: "tenant.hc-window", facet: web },
				{ name: "tenant.hc-terminal", facet: terminals },
				{ name: "tenant.hc-chat", facet: chats },
			],
		},
		context,
	);
}

beforeEach(async () => {
	overview = standInValue<Overview>(liveWith(coordinator, secondCoordinator, worker, unread, retired));
	await start();
	goTo("t1");
});

afterEach(async () => {
	assert.deepEqual(page.errors, []);
	await page.close(context);
});

const shown = () =>
	[...document.querySelectorAll("[data-hc-pane]")]
		.map((pane) => `${pane.getAttribute("data-hc-pane")} ${pane.getAttribute("data-hc-view")}`)
		.join();

const shows = (address: string, view: "chat" | "terminal") =>
	waitFor(() => assert.equal(shown(), `${address} ${view}`));

async function openAgain(viewport = PHONE) {
	const before = { ...localStorage };
	await page.close(context);
	await start(viewport, before);
	goTo("t1");
}

/** Changes the width, and waits for the layout of it: only a wide page has the tabs of the space. */
async function resize(viewport: typeof PHONE) {
	page.behavior.setViewport(viewport);
	await waitFor(() => assert.equal(document.querySelector("[data-hc-tab]") !== null, viewport === DESKTOP));
}

it("starts a coordinator as a chat on a phone, and each other terminal and one without a chat as a terminal", async () => {
	await shows("t1", "chat");
	for (const { address } of [worker, unread, retired]) {
		goTo(address);
		await shows(address, "terminal");
	}
});

it("keeps the view that a coordinator opened with when the page gets wide or narrow", async () => {
	await shows("t1", "chat");
	await resize(DESKTOP);
	await shows("t1", "chat");
	await openAgain(DESKTOP);
	await shows("t1", "terminal");
	await resize(PHONE);
	await shows("t1", "terminal");
});

it("keeps the view that the person chose for a coordinator, on the next page too", async () => {
	await shows("t1", "chat");
	await page.user.click(page.screen.getByRole("button", { name: "Show the terminal" }));
	await shows("t1", "terminal");
	await openAgain();
	await shows("t1", "terminal");
	await page.user.click(page.screen.getByRole("button", { name: "Show the chat" }));
	await shows("t1", "chat");
	await openAgain(DESKTOP);
	await shows("t1", "chat");
});

it("leaves both lists of the choices as they were when a coordinator opens as a chat by itself", async () => {
	goTo("t2");
	await page.user.click(await page.screen.findByRole("button", { name: "Show the chat" }));
	await shows("t2", "chat");
	const [chats, noChats] = [slotOf(page.host, Chats), slotOf(page.host, NoChats)];
	const [chatsBefore, noChatsBefore] = [chats.read(), noChats.read()];
	goTo("t6");
	await shows("t6", "chat");
	assert.equal(chats.read(), chatsBefore);
	assert.equal(noChats.read(), noChatsBefore);
});

it("keeps the chat and its text when a handoff ends the agent while the person types, and gives no terminal a key", async () => {
	const next = { ...coordinator, address: "t5" };
	const message = await page.screen.findByRole<HTMLTextAreaElement>("textbox", { name: "message to t1" });
	await page.user.type(message, "mes");
	overview.set(liveWith({ ...retired, address: "t1", group: null, program: "sh", title: "a shell" }, next));
	await page.screen.findByText("a shell");
	await page.user.keyboard("sage{Enter}");
	await shows("t1", "chat");
	assert.deepEqual([message.isConnected, message.value, typed], [true, "message\n", {}]);
	goTo("t5");
	await shows("t5", "chat");
	goTo("t1");
	await shows("t1", "chat");
});
