// The page beside the coordinator, with stand-ins for that page, for the page of `tenant.hc-terminal` and for the dialog
// of `tenant.hc-start`: where typed keys go, which terminal a link leads to, and that the page stays as it is.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context, defineFacet, type EpochMs } from "@earendil-works/pi-roam/v1";
import { DESKTOP, ids, PHONE } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, standInValue } from "@earendil-works/pi-roam/v1/testing/page";
import {
	type AppProps,
	appView,
	Components,
	componentOf,
	homePath,
	plugin,
	type RouteShape,
	TerminalIcon,
	useHostedRoute,
} from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import { type ComponentProps, useEffect, useRef, useState } from "react";
import { windowRoute } from "../hold.ts";
import { messages } from "../messages.ts";
import { HcWindow, type Live, type Overview, type Terminal } from "../own.ts";
import { viewOfPage } from "../pane-view.tsx";
import { StartDialog } from "../start-dialog.ts";
import { SplitPage } from "../stored-page.ts";
import web from "../web.tsx";
import { WindowView } from "../window-view.tsx";
import { terminal, terminals, typed } from "./stand-in-terminal.tsx";

const MemoryApp = plugin("tenant.memory").app("memory");
const pageRoute: RouteShape<string> = {
	parse: ([first = "", ...rest]) => (rest.length === 0 ? { value: first, inner: [] } : undefined),
	format: (name) => (name === "" ? [] : [name]),
};

/** How often the page beside the coordinator was mounted. */
let mounts = 0;
/** Takes its field and its button away, as a page does that shows something else. */
let dropField: () => void;

function StandInPage({ route }: AppProps<string>) {
	if (route.value === "broken") throw new Error("a broken page");
	const [hasField, setHasField] = useState(true);
	dropField = () => setHasField(false);
	useEffect(() => {
		mounts++;
	}, []);
	return (
		<div data-shown={route.value}>
			{hasField ? <input aria-label="words" /> : null}
			{hasField ? (
				<button onClick={dropField} type="button">
					send
				</button>
			) : null}
			<a href={homePath(["next"], MemoryApp)}>next</a>
		</div>
	);
}

const memory = defineFacet((_host, self) => {
	appView(self, {
		id: MemoryApp,
		title: messages.message("title"),
		icon: TerminalIcon,
		component: StandInPage,
		route: pageRoute,
		listed: false,
	});
});

const asked: ComponentProps<typeof StartDialog>["ask"][] = [];
let shellIs: (address: string) => void;

function StandInDialog({ ask, onStarted }: ComponentProps<typeof StartDialog>) {
	shellIs = onStarted;
	const noted = useRef(false);
	useEffect(() => {
		// The test's page replays a mount.
		if (!noted.current) asked.push(ask);
		noted.current = true;
	}, [ask]);
	return null;
}

const dialogs = defineFacet((_host, self) => {
	self.contribute(Components, [componentOf(StartDialog, StandInDialog)]);
});

function StandInArtifact({ slug, onClose }: ComponentProps<typeof SplitPage>) {
	return (
		<button data-artifact={slug} onClick={onClose} type="button">
			close it
		</button>
	);
}

const artifacts = defineFacet((_host, self) => {
	self.contribute(Components, [componentOf(SplitPage, StandInArtifact)]);
});

/** Goes to a piece of the window's address, as a link does. */
let goTo: (piece: readonly string[]) => void;
/** The window's piece of the address now. */
let at: readonly string[];

function Window() {
	const [piece, go] = useState<readonly string[]>(["t1"]);
	at = piece;
	goTo = go;
	return <WindowView focus={null} path={[]} root={null} route={useHostedRoute(windowRoute, piece, go)} />;
}

/** One space with these tabs. */
function liveWith(tabs: Readonly<Record<string, readonly Terminal[]>>): Live {
	const node = { within: null, share: 1, address: "", closed: false, front: false } as const;
	return {
		kind: "live",
		machines: [],
		spaces: [
			{
				id: "s1",
				kind: "space",
				name: "one",
				machine: "",
				tabs: Object.entries(tabs).map(([id, inside]) => ({
					id,
					name: id,
					nodes: [
						{ ...node, kind: "row" },
						...inside.map(({ address }) => ({ ...node, kind: "pane" as const, within: 0, address })),
					],
				})),
			},
		],
		terminals: Object.values(tabs).flat(),
		ended: [],
	};
}

const worker = terminal("t1", { role: "worker" });
const coordinator = terminal("t2", { role: "coordinator", created: 1 });

/** The changes of the shared layout that the page asked for: none in all these tests. */
let changes = 0;
let page: PageStandIns;
let overview: ReturnType<typeof standInValue<Overview>>;

const panel = () => document.querySelector<HTMLElement>("[data-hc-beside]");
const words = () => page.screen.getByLabelText<HTMLInputElement>("words");
const inUse = (address: string) =>
	waitFor(() => assert.ok(document.querySelector(`[data-hc-window="${address}"]`) !== null));
const hasFocus = (address: string) =>
	waitFor(() => assert.equal(document.activeElement?.getAttribute("aria-label"), address));

beforeEach(async () => {
	for (const address of Object.keys(typed)) delete typed[address];
	asked.length = 0;
	mounts = 0;
	changes = 0;
	overview = standInValue<Overview>(liveWith({ work: [worker], lead: [coordinator] }));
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
								arrange: () => {
									changes++;
									assert.fail("a change of the layout");
								},
							}),
							{ admit: () => constant(allow({})) },
						),
				},
			],
			builtIns: ["things", "layout"],
			facets: [
				{ name: "tenant.hc-window", facet: web },
				{ name: "tenant.hc-terminal", facet: terminals },
				{ name: "tenant.hc-start", facet: dialogs },
				{ name: "tenant.memory", facet: memory },
				{ name: "tenant.artifacts", facet: artifacts },
			],
		},
		context,
	);
	page.render(<Window />);
	await hasFocus("t1");
});

afterEach(() => page.close(context));

/** Presses the title bar's link to the page. */
async function openPage() {
	goTo(["~beside", MemoryApp]);
	await hasFocus("t2");
	await waitFor(() => assert.ok(words() !== null));
}

it("gives the text of a field of the panel to no terminal, and the keys of the window close and split none then", async () => {
	await openPage();
	await page.user.click(words());
	await page.user.keyboard("ab{Control>}{Shift>}x{/Shift}{/Control}{Control>}{Shift>}d{/Shift}{/Control}c");
	assert.equal(words().value, "abc");
	assert.deepEqual([asked, typed], [[], {}]);
	// The field goes away while the person types: the rest is for no terminal either.
	dropField();
	await waitFor(() => assert.ok(page.screen.queryByLabelText("words") === null));
	await page.user.keyboard("d{Enter}");
	assert.deepEqual(typed, {});
	assert.ok(document.querySelector("[data-hc-no-keyboard]") !== null);
	assert.deepEqual(page.errors, []);
});

it("gives no terminal the text after a press that left the focus in the panel's field, when the field goes then", async () => {
	await openPage();
	await page.user.type(words(), "a");
	const divider = document.querySelector("[data-hc-beside-divider]")!;
	divider.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, pointerId: 1 }));
	assert.ok(document.activeElement === words());
	await new Promise((resolve) => setTimeout(resolve));
	dropField();
	await waitFor(() => assert.ok(page.screen.queryByLabelText("words") === null));
	await page.user.keyboard("b{Enter}");
	assert.deepEqual(typed, {});
	assert.deepEqual(page.errors, []);
});

it("gives no terminal the text after a button of the panel that was reached with Tab went away", async () => {
	await openPage();
	await page.user.type(words(), "a");
	await page.user.tab();
	assert.equal(document.activeElement?.textContent, "send");
	await page.user.keyboard("{Enter}");
	await waitFor(() => assert.ok(page.screen.queryByLabelText("words") === null));
	await page.user.keyboard("yes{Enter}");
	assert.deepEqual(typed, {});
	assert.deepEqual(page.errors, []);
});

it("gives the text of a field of the panel to no new shell that is awaited", async () => {
	await openPage();
	await page.user.keyboard("{Control>}{Shift>}d{/Shift}{/Control}l");
	assert.deepEqual(asked, [{ kind: "shell", address: "t2", side: "right" }]);
	await page.user.click(words());
	await page.user.keyboard("ab");
	shellIs("t3");
	overview.set(liveWith({ work: [worker], lead: [coordinator, terminal("t3")] }));
	await waitFor(() => assert.ok(page.screen.queryByRole("textbox", { name: "t3" }) !== null));
	await new Promise(requestAnimationFrame);
	await page.user.keyboard("c");
	assert.equal(words().value, "abc");
	assert.deepEqual(typed, {});
	assert.deepEqual(page.errors, []);
});

it("leads a link without a terminal to the coordinator of the space, and shows no panel beside a worker", async () => {
	await openPage();
	await waitFor(() => assert.deepEqual(at, ["t2", "~beside", MemoryApp]));
	assert.equal(panel()?.hidden, false);
	await page.user.keyboard("a");
	assert.deepEqual(typed, { t2: ["a"] });
	await page.user.keyboard("{Alt>}{ArrowUp}{/Alt}");
	await inUse("t1");
	assert.deepEqual(at, ["t1", "~beside", MemoryApp]);
	assert.equal(panel()?.hidden, true);
	assert.deepEqual(page.errors, []);
});

it("keeps a link of the page in the panel", async () => {
	await openPage();
	await page.user.click(page.screen.getByText("next"));
	await waitFor(() => assert.ok(document.querySelector('[data-shown="next"]') !== null));
	assert.deepEqual(at, ["t2", "~beside", MemoryApp, "next"]);
	assert.deepEqual(page.errors, []);
});

it("takes the list of all chats for a page, and no terminal", () => {
	const app = plugin("tenant.hc-chat").app("chat");
	assert.equal(viewOfPage({ app, piece: ["~list"] }), undefined);
	assert.deepEqual(viewOfPage({ app, piece: ["laptop", "t7"] }), { address: "laptop/t7", view: "chat" });
});

it("does not mount the page anew when a new coordinator takes over in the tab", async () => {
	await openPage();
	await page.user.type(words(), "draft");
	const before = mounts;
	const next = terminal("t3", { role: "coordinator", created: 2 });
	const retired = terminal("t2", { role: "retired-coordinator", created: 1 });
	overview.set(liveWith({ work: [worker], lead: [retired, next] }));
	await waitFor(() => assert.ok(page.screen.queryByRole("textbox", { name: "t3" }) !== null));
	overview.set(liveWith({ work: [worker], lead: [next] }));
	await inUse("t3");
	assert.equal(panel()?.hidden, false);
	assert.equal(words().value, "draft");
	assert.equal(mounts, before);
	assert.ok(document.activeElement === words());
	assert.deepEqual(page.errors, []);
});

it("keeps the page and its text while the window is narrow", async () => {
	await openPage();
	await page.user.type(words(), "draft");
	const before = mounts;
	const narrowAndBack = async () => {
		page.behavior.setViewport(PHONE);
		await waitFor(() => assert.equal(panel()?.hidden, true));
		page.behavior.setViewport(DESKTOP);
		await waitFor(() => assert.equal(panel()?.hidden, false));
	};
	await narrowAndBack();
	// Without the link to hc the address keeps naming no terminal.
	overview.set({ kind: "lost", why: "silent", since: 0 as EpochMs });
	await waitFor(() => assert.ok(document.querySelector("[data-hc-old]") !== null));
	goTo(["~beside", MemoryApp]);
	await waitFor(() => assert.deepEqual(at, ["~beside", MemoryApp]));
	await narrowAndBack();
	assert.deepEqual(at, ["~beside", MemoryApp]);
	// The list comes back without the coordinator, then without any terminal.
	overview.set(liveWith({ work: [worker] }));
	await inUse("t1");
	overview.set(liveWith({}));
	await waitFor(() => assert.ok(document.querySelector("[data-hc-old]") !== null));
	overview.set(liveWith({ work: [worker], lead: [coordinator] }));
	goTo(["~beside", MemoryApp]);
	await waitFor(() => assert.equal(panel()?.hidden, false));
	assert.equal(words().value, "draft");
	assert.equal(mounts, before);
	assert.deepEqual(page.errors, []);
});

it("gives the text after a file that was dropped on another terminal to that one, also after the use of the panel", async () => {
	// The link stays at the terminal in use, beside the coordinator in its tab.
	overview.set(liveWith({ lead: [coordinator, worker] }));
	await waitFor(() => assert.ok(page.screen.queryByRole("textbox", { name: "t2" }) !== null));
	goTo(["~beside", MemoryApp]);
	await waitFor(() => assert.deepEqual(at, ["t1", "~beside", MemoryApp]));
	await hasFocus("t1");
	const dropOn = (address: string) => {
		const field = page.screen.getByRole("textbox", { name: address });
		const drop = new Event("drop", { bubbles: true, cancelable: true });
		field.dispatchEvent(Object.assign(drop, { dataTransfer: { types: ["Files"] } }));
		// As the page of a terminal does after it took the file.
		field.focus();
	};
	dropOn("t2");
	await page.user.keyboard("a");
	assert.deepEqual(typed, { t2: ["a"] });
	await page.user.type(words(), "b");
	dropOn("t1");
	await page.user.keyboard("c");
	assert.deepEqual(typed, { t2: ["a"], t1: ["c"] });
	// One that is cut off takes no file, and the text after it goes to no other terminal.
	document.querySelector('[data-hc-terminal="t2"]')!.setAttribute("data-hc-terminal-cut-off", "");
	dropOn("t2");
	await page.user.keyboard("d");
	assert.deepEqual(typed, { t2: ["a"], t1: ["c"] });
	assert.ok(document.querySelector("[data-hc-no-keyboard]") !== null);
	assert.deepEqual(page.errors, []);
});

it("gives a typed key to no terminal after the last one ended, also after a press on one", async () => {
	overview.set(liveWith({ lead: [coordinator, worker] }));
	await waitFor(() => assert.ok(page.screen.queryByRole("textbox", { name: "t2" }) !== null));
	goTo(["~beside", MemoryApp]);
	await waitFor(() => assert.deepEqual(at, ["t1", "~beside", MemoryApp]));
	overview.set(liveWith({}));
	await waitFor(() => assert.ok(document.querySelector("[data-hc-old]") !== null));
	await page.user.keyboard("a");
	// The one that the address names, then the other one, which takes the address along.
	for (const address of ["t1", "t2"]) {
		await page.user.click(page.screen.getByRole("textbox", { name: address }));
		await inUse(address);
		await page.user.keyboard("b");
		assert.deepEqual(typed, {});
		assert.ok(document.querySelector("[data-hc-no-keyboard]") !== null);
	}
	assert.deepEqual(page.errors, []);
});

it("keeps the terminals and the close button when the page throws", async () => {
	await openPage();
	await waitFor(() => assert.deepEqual(at, ["t2", "~beside", MemoryApp]));
	goTo(["t2", "~beside", MemoryApp, "broken"]);
	await waitFor(() => assert.ok(document.querySelector('[data-hc-beside-instead="failed"]') !== null));
	assert.ok(page.screen.queryByRole("textbox", { name: "t2" }) !== null);
	assert.ok(document.querySelector("[data-hc-beside-close]") !== null);
});

it("keeps the text of the views that an artifact covers, and writes no layout", async () => {
	const third = terminal("t3");
	const live = liveWith({ lead: [worker, coordinator, third] });
	const [space] = live.spaces;
	const [tab] = space!.tabs;
	// The worker is in front of the coordinator in one stack, and a third view is beside them.
	const [root, ...panes] = tab!.nodes;
	const nodes = [root!, { ...root!, kind: "stack" as const, within: 0 }, ...panes].map((node) =>
		node.address === "t1" || node.address === "t2" ? { ...node, within: 1 } : node,
	);
	overview.set({ ...live, spaces: [{ ...space!, tabs: [{ ...tab!, nodes }] }] });
	const field = (address: string) => page.screen.queryByLabelText<HTMLTextAreaElement>(address);
	await waitFor(() => assert.ok(field("t3") !== null));
	await page.user.type(field("t3")!, "beside");
	await page.user.type(field("t1")!, "draft");
	const before = { ...typed };
	goTo(["t1", "~artifact", "one"]);
	await waitFor(() => assert.ok(document.querySelector('[data-artifact="one"]') !== null));
	goTo(["~artifact", "two"]);
	await inUse("t2");
	assert.deepEqual([field("t1")?.value, field("t3")?.value], ["draft", "beside"]);
	await page.user.keyboard("x");
	await page.user.click(page.screen.getByText("close it"));
	await inUse("t1");
	assert.deepEqual([field("t1")?.value, field("t3")?.value], ["draft", "beside"]);
	await page.user.keyboard("y");
	assert.deepEqual(typed, before);
	assert.deepEqual(at, ["t1"]);
	assert.equal(changes, 0);
	assert.deepEqual(page.errors, []);
});
