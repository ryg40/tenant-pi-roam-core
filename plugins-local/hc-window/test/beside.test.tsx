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
import { HcWindowPages, NO_LISTS, type SavedPages } from "../page-lists.ts";
import { viewOfPage } from "../pane-view.tsx";
import { PromptsPanel } from "../rail-contracts.ts";
import { StartDialog } from "../start-dialog.ts";
import { SplitPage } from "../stored-page.ts";
import web from "../web.tsx";
import { WindowView } from "../window-view.tsx";
import { home, terminal, terminals, typed } from "./stand-in-terminal.tsx";

const MemoryApp = plugin("tenant.memory").app("memory");
const NotesApp = plugin("tenant.notes").app("notes");
const pageRoute: RouteShape<string> = {
	parse: ([first = "", ...rest]) => (rest.length === 0 ? { value: first, inner: [] } : undefined),
	format: (name) => (name === "" ? [] : [name]),
};
const notesRoute: RouteShape<readonly string[]> = {
	parse: (segments) => ({ value: segments, inner: [] }),
	format: (segments) => segments,
};

function StandInNotes({ route }: AppProps<readonly string[]>) {
	return (
		<div data-notes-piece={route.value.join("/")}>
			<button onClick={() => route.go(["~folder", "srv", "other"])} type="button">
				pick other
			</button>
			<button onClick={() => route.go(["~folder", "srv", "third"])} type="button">
				pick third
			</button>
			<button onClick={() => route.go(["~folder", "srv", "beta-new"])} type="button">
				pick beta
			</button>
			<button onClick={() => route.replace(["~folder", "srv", "beta-main"])} type="button">
				canonicalize
			</button>
		</div>
	);
}

const notesFacet = defineFacet((_host, self) => {
	appView(self, {
		id: NotesApp,
		title: messages.message("title"),
		icon: TerminalIcon,
		component: StandInNotes,
		route: notesRoute,
		listed: false,
	});
});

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

function StandInDialog({ ask, onStarted, onClose }: ComponentProps<typeof StartDialog>) {
	shellIs = (address) => {
		if (ask.kind !== "shell") onClose();
		onStarted(address);
	};
	const noted = useRef(false);
	useEffect(() => {
		// The test's page replays a mount.
		if (!noted.current) asked.push(ask);
		noted.current = true;
	}, [ask]);
	return null;
}

const dialogs = defineFacet((_host, self) => {
	self.contribute(Components, [
		componentOf(StartDialog, StandInDialog),
		componentOf(PromptsPanel, () => <input aria-label="find a prompt" />),
	]);
});

function StandInArtifact({ slug, onClose }: ComponentProps<typeof SplitPage>) {
	return (
		<div data-artifact={slug}>
			<input aria-label="note" />
			<button onClick={onClose} type="button">
				close it
			</button>
		</div>
	);
}

const artifacts = defineFacet((_host, self) => {
	self.contribute(Components, [componentOf(SplitPage, StandInArtifact)]);
});

/** Goes to a piece of the window's address, as a link does. */
let goTo: (piece: readonly string[], how?: "push" | "replace") => void;
/** Steps one entry back in the test window's address history. */
let goBack: () => void;
/** The window's piece of the address now. */
let at: readonly string[];

function Window() {
	const [stack, setStack] = useState<readonly (readonly string[])[]>([["t1"]]);
	const piece = stack.at(-1)!;
	const go = (next: readonly string[], how: "push" | "replace" = "push") =>
		setStack((now) => [...(how === "replace" ? now.slice(0, -1) : now), next]);
	at = piece;
	goTo = go;
	goBack = () => setStack((now) => (now.length > 1 ? now.slice(0, -1) : now));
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
	const saved = standInValue<SavedPages>({ lists: NO_LISTS, fault: null, fixed: false });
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
				{
					// Without it the right rail has no page.
					serve: (host) =>
						host.serve(
							HcWindowPages,
							(_params, _who, _admitted, self) => ({
								saved: saved.watch(self),
								save: async () => assert.fail("a save of the pages"),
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
				{ name: "tenant.hc-start", facet: dialogs },
				{ name: "tenant.memory", facet: memory },
				{ name: "tenant.notes", facet: notesFacet },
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
	const divider = document.querySelector("[data-hc-divider=beside]")!;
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
	assert.deepEqual(asked, [{ kind: "shell", address: "t2", created: 1, side: "right" }]);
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

it("folds an artifact for a way to a terminal that it covers, and a key or Back brings it back with its text", async () => {
	overview.set(liveWith({ lead: [coordinator, worker] }));
	await waitFor(() => assert.ok(page.screen.queryByRole("textbox", { name: "t2" }) !== null));
	goTo(["t2", "~artifact", "one"]);
	await inUse("t2");
	const note = () => page.screen.getByLabelText<HTMLInputElement>("note");
	await page.user.type(note(), "draft");
	await page.user.click(field("t2"));
	await page.user.keyboard("{Alt>}l{/Alt}");
	await hasFocus("t1");
	assert.deepEqual([at, panel()?.hidden], [["t1"], true]);
	await page.user.keyboard("{Alt>}{Shift>}f{/Shift}{/Alt}");
	await waitFor(() => assert.deepEqual(at, ["t1", "~artifact", "one"]));
	assert.deepEqual([panel()?.hidden, note().value], [false, "draft"]);
	// Folded, then a narrow window: Back leads to the artifact, which waits there for the wide window.
	await page.user.keyboard("{Alt>}{Shift>}f{/Shift}{/Alt}");
	await waitFor(() => assert.deepEqual([at, panel()?.hidden], [["t1"], true]));
	page.behavior.setViewport(PHONE);
	await waitFor(() => assert.ok(document.querySelector("[data-hc-tab]") === null));
	goBack();
	await waitFor(() => assert.deepEqual(at, ["t1", "~artifact", "one"]));
	page.behavior.setViewport(DESKTOP);
	await waitFor(() => assert.equal(panel()?.hidden, false));
	assert.equal(note().value, "draft");
	assert.deepEqual(page.errors, []);
});

/** Two views side by side in one tab, without a coordinator, and the keyboard in the second one. */
async function besideEachOther() {
	overview.set(liveWith({ work: [worker, terminal("t3")] }));
	await waitFor(() => assert.ok(page.screen.queryByRole("textbox", { name: "t3" }) !== null));
	await page.user.click(page.screen.getByRole("textbox", { name: "t3" }));
	await page.user.keyboard("a");
	await inUse("t3");
	assert.deepEqual(typed, { t3: ["a"] });
}
const field = (address: string) =>
	document.querySelector<HTMLTextAreaElement>(`[data-hc-terminal="${address}"] textarea`)!;
const isCovered = (address: string) =>
	field(address).closest("[data-hc-covered], [data-hc-window] main [hidden]") !== null;

it("gives a view under a page at half of the screen no key, and shows it again with its text and that of the page", async () => {
	await besideEachOther();
	const covered = field("t3");
	// The link of the right rail names the first column, and needs no coordinator.
	const link = document.querySelector<HTMLAnchorElement>(`[data-hc-page="${MemoryApp}"]`)!;
	assert.ok(link.getAttribute("href")!.startsWith(`/-/t1/~half/${MemoryApp}`));
	goTo(["t1", "~half", MemoryApp]);
	await inUse("t1");
	assert.deepEqual([isCovered("t1"), isCovered("t3"), panel()?.hidden], [false, true, false]);
	await page.user.keyboard("b{Enter}");
	assert.deepEqual(typed, { t3: ["a"] });
	await page.user.click(field("t1"));
	await page.user.keyboard("c");
	assert.deepEqual(typed, { t3: ["a"], t1: ["c"] });
	assert.ok(panel()?.hasAttribute("data-hc-beside-used") === false);
	await page.user.type(words(), "draft");
	assert.ok(panel()?.hasAttribute("data-hc-beside-used"));
	// A block of the left rail is no terminal, and not the page.
	await page.user.type(page.screen.getByLabelText("find a prompt"), "e");
	assert.ok(panel()?.hasAttribute("data-hc-beside-used") === false);
	assert.deepEqual([words().value, typed], ["draft", { t3: ["a"], t1: ["c"] }]);
	// The link in the title bar, in a space without a coordinator.
	goTo(["~beside", MemoryApp]);
	await waitFor(() => assert.deepEqual(at, ["t1", "~half", MemoryApp]));
	assert.deepEqual([panel()?.hidden, words().value], [false, "draft"]);
	await page.user.click(document.querySelector("[data-hc-beside-close]")!);
	await waitFor(() => assert.deepEqual(at, ["t1"]));
	assert.ok(panel()?.hasAttribute("data-hc-beside-used") === false);
	assert.deepEqual([isCovered("t3"), field("t3") === covered, covered.value], [false, true, "a"]);
	assert.equal(panel()?.hidden, true);
	await page.user.keyboard("d");
	assert.deepEqual(typed, { t3: ["a"], t1: ["c", "d"] });
	goTo(["t1", "~half", MemoryApp]);
	await waitFor(() => assert.equal(panel()?.hidden, false));
	assert.equal(words().value, "draft");
	assert.equal(changes, 0);
	assert.deepEqual(page.errors, []);
});

it("folds a page at half of the screen for a split to the right and for a way to a covered terminal, and a key brings it back with its text", async () => {
	await besideEachOther();
	goTo(["t1", "~half", MemoryApp]);
	await inUse("t1");
	await page.user.type(words(), "draft");
	await page.user.click(field("t1"));
	await page.user.keyboard("{Control>}b{/Control}vls");
	assert.deepEqual(asked, [{ kind: "shell", address: "t1", created: 0, side: "right" }]);
	shellIs("t4");
	overview.set(liveWith({ work: [worker, terminal("t4"), terminal("t3")] }));
	await hasFocus("t4");
	await waitFor(() => assert.deepEqual(typed.t4, ["l", "s"]));
	assert.deepEqual([isCovered("t1"), isCovered("t4"), panel()?.hidden], [false, false, true]);
	await page.user.keyboard("{Alt>}{Shift>}f{/Shift}{/Alt}");
	await waitFor(() => assert.deepEqual(at, ["t4", "~half", MemoryApp]));
	assert.deepEqual([isCovered("t1"), panel()?.hidden, words().value], [true, false, "draft"]);
	await hasFocus("t4");
	await page.user.keyboard("{Alt>}h{/Alt}");
	await hasFocus("t1");
	assert.deepEqual([isCovered("t1"), isCovered("t4"), panel()?.hidden], [false, false, true]);
	await page.user.keyboard("c");
	assert.deepEqual(typed, { t3: ["a"], t4: ["l", "s"], t1: ["c"] });
	assert.deepEqual(page.errors, []);
});

it("leaves a page at half of the screen open for a move inside the column that shows", async () => {
	const live = liveWith({ work: [worker, coordinator, terminal("t3")] });
	const [space] = live.spaces;
	const [tab] = space!.tabs;
	const [root, ...panes] = tab!.nodes;
	const nodes = [root!, { ...root!, kind: "column" as const, within: 0 }, ...panes].map((node) =>
		node.address === "t1" || node.address === "t2" ? { ...node, within: 1 } : node,
	);
	overview.set({ ...live, spaces: [{ ...space!, tabs: [{ ...tab!, nodes }] }] });
	await waitFor(() => assert.ok(page.screen.queryByRole("textbox", { name: "t3" }) !== null));
	goTo(["t1", "~half", MemoryApp]);
	await waitFor(() => assert.ok(isCovered("t3")));
	await page.user.click(field("t1"));
	await page.user.keyboard("{Alt>}j{/Alt}");
	await hasFocus("t2");
	assert.deepEqual([isCovered("t1"), isCovered("t3"), panel()?.hidden], [false, true, false]);
	assert.deepEqual(page.errors, []);
});

it("gives no terminal a key while a page is over all of them, and folds it for the terminal that the person chooses", async () => {
	await besideEachOther();
	goTo(["t3", "~full", MemoryApp]);
	await waitFor(() => assert.ok(isCovered("t1") && isCovered("t3")));
	await page.user.keyboard("b{Enter}");
	await page.user.click(words());
	await page.user.keyboard("{Alt>}l{/Alt}{Control>}{Shift>}x{/Shift}{/Control}");
	assert.deepEqual([asked, typed], [[], { t3: ["a"] }]);
	// The one that the address names already: the page goes all the same.
	await page.user.click(document.querySelector('[data-hc-space="s1"] [data-hc-count]')!);
	await page.user.click(document.querySelector('[data-hc-row="t3"]')!);
	await waitFor(() => assert.equal(panel()?.hidden, true));
	await hasFocus("t3");
	await page.user.keyboard("c");
	assert.deepEqual(typed, { t3: ["a", "c"] });
	assert.deepEqual(page.errors, []);
});

it("gives Notes the space's address on open and space change, keeps it when a terminal ends, uses ~remote and ~choose, and keeps only a picked note until the space changes", async () => {
	const node = { within: null, share: 1, address: "", closed: false, front: false } as const;
	const makeLive = (betaFolder: string, withBeta = true): Live => {
		const a1 = terminal("t1", { folder: "/srv/alpha" });
		const b1 = terminal("t2", { folder: betaFolder });
		const b2 = terminal("t3", { folder: betaFolder });
		const r1 = terminal("laptop/t4", { folder: "/srv/remote" });
		const f1 = terminal("t5", { folder: "" });
		return {
			kind: "live",
			machines: [{ name: "laptop", state: "connected" }],
			spaces: [
				{
					id: "s1",
					kind: "space",
					name: "alpha",
					machine: "here",
					tabs: [
						{
							id: "tab-a1",
							name: "A",
							nodes: [
								{ ...node, kind: "row" },
								{ ...node, kind: "pane", within: 0, address: "t1" },
							],
						},
					],
				},
				...(withBeta
					? [
							{
								id: "s2",
								kind: "space" as const,
								name: "beta",
								machine: "here",
								tabs: [
									{
										id: "tab-b1",
										name: "B1",
										nodes: [
											{ ...node, kind: "row" as const },
											{ ...node, kind: "pane" as const, within: 0, address: "t2" },
										],
									},
									{
										id: "tab-b2",
										name: "B2",
										nodes: [
											{ ...node, kind: "row" as const },
											{ ...node, kind: "pane" as const, within: 0, address: "t3" },
										],
									},
								],
							},
						]
					: []),
				{
					id: "laptop/s3",
					kind: "space",
					name: "remote",
					machine: "laptop",
					tabs: [
						{
							id: "tab-r1",
							name: "R",
							nodes: [
								{ ...node, kind: "row" },
								{ ...node, kind: "pane", within: 0, address: "laptop/t4" },
							],
						},
					],
				},
				{
					id: "s4",
					kind: "space",
					name: "empty",
					machine: "here",
					tabs: [
						{
							id: "tab-f1",
							name: "F",
							nodes: [
								{ ...node, kind: "row" },
								{ ...node, kind: "pane", within: 0, address: "t5" },
							],
						},
					],
				},
			],
			terminals: [a1, ...(withBeta ? [b1, b2] : []), r1, f1],
			ended: [],
		};
	};
	const notesPieceNow = () => document.querySelector("[data-notes-piece]")?.getAttribute("data-notes-piece");
	const notesHref = () =>
		document.querySelector<HTMLAnchorElement>(`[data-hc-page="${NotesApp}"]`)?.getAttribute("href");

	overview.set(makeLive("/srv/beta"));
	await waitFor(() => assert.ok(document.querySelector('[data-hc-space="s4"]') !== null));

	// Right rail link for Notes points at s1's project folder; local terminal menu offers Notes.
	assert.equal(notesHref(), `/-/t1/~half/${NotesApp}/~folder/srv/alpha?app=tenant.hc-window.window`);
	await page.user.click(document.querySelector('[data-hc-menu="in-use"]')!);
	await waitFor(() => assert.ok(document.querySelector('[data-hc-act="notes"]') !== null));
	await page.user.keyboard("{Escape}");

	// Open Notes beside s1, then switch to s2: address moves to s2's folder.
	goTo(["t1", "~half", NotesApp, "~folder", "srv", "alpha"]);
	await waitFor(() => assert.equal(notesPieceNow(), "~folder/srv/alpha"));
	await page.user.click(document.querySelector('[data-hc-space="s2"] > button')!);
	await waitFor(() => assert.equal(notesPieceNow(), "~folder/srv/beta"));
	assert.deepEqual(at, ["t2", "~half", NotesApp, "~folder", "srv", "beta"]);

	// An automatic open (even after Notes canonicalizes with replace) stays across same-space tabs, but is not a pick:
	// after folding and a folder change, pressing Notes opens the space's current folder.
	await page.user.click(page.screen.getByText("canonicalize"));
	await waitFor(() => assert.equal(notesPieceNow(), "~folder/srv/beta-main"));
	await page.user.click(document.querySelector('[data-hc-tab="tab-b2"]')!);
	await inUse("t3");
	assert.deepEqual(at, ["t3", "~half", NotesApp, "~folder", "srv", "beta-main"]);
	await page.user.click(document.querySelector("[data-hc-beside-close]")!);
	await waitFor(() => assert.deepEqual(at, ["t3"]));
	overview.set(makeLive("/srv/beta-new"));
	await waitFor(() =>
		assert.equal(notesHref(), `/-/t3/~half/${NotesApp}/~folder/srv/beta-new?app=tenant.hc-window.window`),
	);

	// A space change while narrow (< 48rem) still moves Notes to the new space's project.
	goTo(["t2", "~half", NotesApp, "~folder", "srv", "beta-new"]);
	await waitFor(() => assert.equal(notesPieceNow(), "~folder/srv/beta-new"));
	page.behavior.setViewport(PHONE);
	await waitFor(() => assert.equal(panel()?.hidden, true));
	await page.user.keyboard("{Alt>}1{/Alt}");
	await inUse("t1");
	page.behavior.setViewport(DESKTOP);
	await waitFor(() => assert.equal(panel()?.hidden, false));
	assert.equal(notesPieceNow(), "~folder/srv/alpha");
	assert.deepEqual(at, ["t1", "~half", NotesApp, "~folder", "srv", "alpha"]);
	await page.user.click(document.querySelector('[data-hc-space="s2"] > button')!);
	await waitFor(() => assert.equal(notesPieceNow(), "~folder/srv/beta-new"));

	// A note picked inside Notes stays across tab switches, Back between two picks, and fold/reopen until the space
	// changes; Back to the automatic note or re-entering a space drops the pick (also when it matches another space).
	await page.user.click(page.screen.getByText("pick other"));
	await waitFor(() => assert.equal(notesPieceNow(), "~folder/srv/other"));
	await page.user.click(document.querySelector('[data-hc-tab="tab-b2"]')!);
	await inUse("t3");
	assert.deepEqual(at, ["t3", "~half", NotesApp, "~folder", "srv", "other"]);
	await page.user.click(page.screen.getByText("pick third"));
	await waitFor(() => assert.equal(notesPieceNow(), "~folder/srv/third"));
	goBack();
	await waitFor(() => assert.equal(notesPieceNow(), "~folder/srv/other"));
	await page.user.click(document.querySelector("[data-hc-beside-close]")!);
	await waitFor(() => assert.deepEqual(at, ["t3"]));
	assert.equal(notesHref(), `/-/t3/~half/${NotesApp}/~folder/srv/other?app=tenant.hc-window.window`);
	goTo(["t3", "~half", NotesApp, "~folder", "srv", "other"]);
	await waitFor(() => assert.equal(notesPieceNow(), "~folder/srv/other"));

	await page.user.click(document.querySelector('[data-hc-space="s1"] > button')!);
	await waitFor(() => assert.equal(notesPieceNow(), "~folder/srv/alpha"));
	await page.user.click(page.screen.getByText("pick beta"));
	await waitFor(() => assert.equal(notesPieceNow(), "~folder/srv/beta-new"));
	await page.user.click(document.querySelector('[data-hc-space="s2"] > button')!);
	await inUse("t3");
	await page.user.click(document.querySelector('[data-hc-space="s1"] > button')!);
	await inUse("t1");
	assert.equal(notesPieceNow(), "~folder/srv/alpha");
	assert.deepEqual(at, ["t1", "~half", NotesApp, "~folder", "srv", "alpha"]);
	await page.user.click(page.screen.getByText("pick other"));
	await waitFor(() => assert.equal(notesPieceNow(), "~folder/srv/other"));
	goBack();
	await waitFor(() => assert.equal(notesPieceNow(), "~folder/srv/alpha"));
	await page.user.click(document.querySelector("[data-hc-beside-close]")!);
	await waitFor(() => assert.deepEqual(at, ["t1"]));
	assert.equal(notesHref(), `/-/t1/~half/${NotesApp}/~folder/srv/alpha?app=tenant.hc-window.window`);

	// Switching to another machine uses ~remote; a local space without a usable folder uses ~choose; returning to s2
	// drops the earlier pick and uses s2's current folder.
	goTo(["t1", "~half", NotesApp, "~folder", "srv", "alpha"]);
	await waitFor(() => assert.equal(notesPieceNow(), "~folder/srv/alpha"));
	await page.user.click(document.querySelector('[data-hc-space="laptop/s3"] > button')!);
	await waitFor(() => assert.equal(notesPieceNow(), "~remote/laptop/srv/remote"));
	assert.deepEqual(at, ["laptop", "t4", "~half", NotesApp, "~remote", "laptop", "srv", "remote"]);

	await page.user.click(document.querySelector('[data-hc-space="s4"] > button')!);
	await waitFor(() => assert.equal(notesPieceNow(), "~choose"));
	assert.deepEqual(at, ["t5", "~half", NotesApp, "~choose"]);

	await page.user.click(document.querySelector('[data-hc-space="s2"] > button')!);
	await waitFor(() => assert.equal(notesPieceNow(), "~folder/srv/beta-new"));
	assert.deepEqual(at, ["t3", "~half", NotesApp, "~folder", "srv", "beta-new"]);

	// Back to an address with a note of its own keeps that note.
	goTo(["t1", "~half", NotesApp, "~folder", "srv", "beta-new"]);
	await hasFocus("t1");
	assert.equal(notesPieceNow(), "~folder/srv/beta-new");
	assert.deepEqual(at, ["t1", "~half", NotesApp, "~folder", "srv", "beta-new"]);

	// When the last terminal of the space ends, Notes keeps its address (and entering the fallback terminal changes
	// nothing), while a pick belongs to the space that shows and pressing that space (also after Back) or starting a
	// new tab before it arrives moves Notes to it.
	await page.user.click(document.querySelector('[data-hc-space="s2"] > button')!);
	await inUse("t3");
	assert.deepEqual(at, ["t3", "~half", NotesApp, "~folder", "srv", "beta-new"]);
	overview.set(makeLive("/srv/beta-new", false));
	await inUse("t1");
	await waitFor(() => assert.ok(document.querySelector("[data-hc-no-keyboard]") !== null));
	assert.equal(notesPieceNow(), "~folder/srv/beta-new");
	assert.deepEqual(at.slice(at.indexOf("~half")), ["~half", NotesApp, "~folder", "srv", "beta-new"]);
	await page.user.click(page.screen.getByRole("textbox", { name: "t1" }));
	await hasFocus("t1");
	await waitFor(() => assert.equal(at[0], "t1"));
	assert.equal(notesPieceNow(), "~folder/srv/beta-new");
	assert.deepEqual(at, ["t1", "~half", NotesApp, "~folder", "srv", "beta-new"]);
	await page.user.click(page.screen.getByText("pick third"));
	await waitFor(() => assert.equal(notesPieceNow(), "~folder/srv/third"));
	await page.user.click(document.querySelector("[data-hc-beside-close]")!);
	await waitFor(() => assert.deepEqual(at, ["t1"]));
	assert.equal(notesHref(), `/-/t1/~half/${NotesApp}/~folder/srv/third?app=tenant.hc-window.window`);
	goBack();
	await waitFor(() => assert.equal(notesPieceNow(), "~folder/srv/third"));
	goBack();
	await waitFor(() => assert.equal(notesPieceNow(), "~folder/srv/beta-new"));
	await page.user.click(document.querySelector('[data-hc-space="s1"] > button')!);
	await waitFor(() => assert.equal(notesPieceNow(), "~folder/srv/alpha"));
	assert.deepEqual(at, ["t1", "~half", NotesApp, "~folder", "srv", "alpha"]);
	goBack();
	await waitFor(() => assert.equal(notesPieceNow(), "~folder/srv/beta-new"));
	await page.user.click(document.querySelector('[data-hc-space="s1"] > button')!);
	await waitFor(() => assert.equal(notesPieceNow(), "~folder/srv/alpha"));
	assert.deepEqual(at, ["t1", "~half", NotesApp, "~folder", "srv", "alpha"]);
	goBack();
	await waitFor(() => assert.equal(notesPieceNow(), "~folder/srv/beta-new"));
	await page.user.click(document.querySelector("[data-hc-new-tab]")!);
	await waitFor(() => assert.equal(asked.at(-1)?.kind, "new-tab"));
	shellIs("t6");
	await waitFor(() => assert.equal(notesPieceNow(), "~folder/srv/alpha"));
	assert.deepEqual(at, ["t6", "~half", NotesApp, "~folder", "srv", "alpha"]);
	assert.deepEqual(page.errors, []);
});
