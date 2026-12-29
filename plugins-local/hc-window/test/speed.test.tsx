// Speed, render bounds, press-to-switch, storage discipline, and load waves for `tenant.hc-window`.
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context, defineFacet, deny } from "@earendil-works/pi-roam/v1";
import { DESKTOP, ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, standInValue } from "@earendil-works/pi-roam/v1/testing/page";
import {
	type AppProps,
	appView,
	Components,
	componentOf,
	pageHold,
	plugin,
	type RouteShape,
	TerminalIcon,
	useHeld,
	useHostedRoute,
} from "@earendil-works/pi-roam/v1/web";
import { fireEvent, waitFor } from "@testing-library/dom";
import { type ComponentProps, memo, useEffect, useRef, useState } from "react";
import { Chats, Recent, ShownBlocks, windowRoute } from "../hold.ts";
import { messages } from "../messages.ts";
import { HcWindow, HcWindowGit, type Live, type Node, type Overview, type SpaceGit, type Terminal } from "../own.ts";
import { HcWindowPages, NO_LISTS, type SavedPages } from "../page-lists.ts";
import { usePress } from "../press.ts";
import {
	AgentsPanel,
	HostsPanel,
	PromptsPanel,
	QuotaPanel,
	RolesPanel,
	RolesStart,
	RolesTokens,
} from "../rail-contracts.ts";
import { StartDialog } from "../start-dialog.ts";
import web from "../web.tsx";
import { WindowView } from "../window-view.tsx";
import { home, terminal, terminals, typed } from "./stand-in-terminal.tsx";

/** Minimal React fiber shape read through the installed DevTools hook during tests. */
type TestFiber = {
	readonly type: unknown;
	readonly flags: number;
	readonly child: TestFiber | null;
	readonly sibling: TestFiber | null;
	readonly alternate: TestFiber | null;
};

type DevToolsHook = {
	onCommitFiberRoot: (id: number, root: { readonly current: TestFiber }) => void;
};

const PERFORMED_WORK = 1;

function countDrawn(next: TestFiber, prev: TestFiber | null, counts: Map<string, number>): number {
	let total = 0;
	if (typeof next.type === "function" && (prev === null || (next.flags & PERFORMED_WORK) === PERFORMED_WORK)) {
		const named = next.type as { readonly displayName?: string; readonly name: string };
		const name = named.displayName ?? named.name ?? "(anonymous)";
		counts.set(name, (counts.get(name) ?? 0) + 1);
		total += 1;
	}
	if (prev !== null && next.child === prev.child) return total;
	for (let child = next.child; child !== null; child = child.sibling) {
		total += countDrawn(child, child.alternate, counts);
	}
	return total;
}

function trackCommits() {
	const hook = (globalThis as { readonly __REACT_DEVTOOLS_GLOBAL_HOOK__?: DevToolsHook })
		.__REACT_DEVTOOLS_GLOBAL_HOOK__;
	assert.ok(hook !== undefined, "DevTools render hook must be installed");
	const original = hook.onCommitFiberRoot;
	let commits = 0;
	let totalDrawn = 0;
	const byName = new Map<string, number>();
	hook.onCommitFiberRoot = (id, root) => {
		original(id, root);
		commits += 1;
		totalDrawn += countDrawn(root.current, root.current.alternate, byName);
	};
	return {
		reset() {
			commits = 0;
			totalDrawn = 0;
			byName.clear();
		},
		read() {
			return { commits, totalDrawn, byName: new Map(byName) };
		},
		stop() {
			hook.onCommitFiberRoot = original;
		},
	};
}

const ChatApp = plugin("tenant.hc-chat").app("chat");
const MemoryApp = plugin("tenant.memory").app("memory");

const chatRoute: RouteShape<string | undefined> = {
	parse: (segments) => ({ value: segments.length === 0 ? undefined : segments.join("/"), inner: [] }),
	format: (address) => address?.split("/") ?? [],
};

const memoryRoute: RouteShape<string> = {
	parse: ([first = "", ...rest]) => (rest.length === 0 ? { value: first, inner: [] } : undefined),
	format: (name) => (name === "" ? [] : [name]),
};

/** Memoized stand-in chat so a broken prop in `Drawn` shows up as a re-render. */
const StandInChat = memo(function StandInChat({ route }: AppProps<string | undefined>) {
	return <div data-hc-chat-standin={route.value ?? ""}>chat {route.value}</div>;
});

/** Memoized stand-in terminal so a broken prop in `Drawn` shows up as a re-render. */
const MemoStandInTerminal = memo(function MemoStandInTerminal({ route }: AppProps<string | undefined>) {
	const address = route.value ?? "";
	return (
		<div data-hc-terminal={address} data-hc-terminal-state="live">
			<textarea aria-label={address} />
		</div>
	);
});

const StandInMemory = memo(function StandInMemory({ route }: AppProps<string>) {
	return <div data-hc-memory-standin={route.value}>memory</div>;
});

const rootNode: Node = { within: null, kind: "row", share: 1, address: "", closed: false, front: false };
const paneNode = (address: string, extra: Partial<Node> = {}): Node => ({
	...rootNode,
	within: 0,
	kind: "pane",
	address,
	...extra,
});

/** Builds a multi-space live snapshot with 6 spaces, splits, closed views, and agents. */
function multiSpaceLive(overrides: Readonly<Record<string, Partial<Terminal>>> = {}, closedT4 = true): Live {
	const make = (address: string, defaults: Partial<Terminal> = {}): Terminal =>
		terminal(address, { ...defaults, ...overrides[address] });
	const t1 = make("t1", { role: "coordinator", group: "working", title: "coord-1" });
	const t2 = make("t2", { role: "worker", group: "idle", title: "chat-2" });
	const t3 = make("t3", { role: "worker", group: "working", title: "tab2-3" });
	const t4 = make("t4", { role: "reviewer", group: "done", title: "closed-4" });
	const t5 = make("t5", { role: "worker", group: "idle", title: "tab3-5" });
	const otherSpaces = ["s2", "s3", "s4", "s5", "s6"].map((id) => {
		const a = `${id}-t1`;
		const b = `${id}-t2`;
		return {
			space: {
				id,
				kind: "space" as const,
				name: `space-${id}`,
				machine: "",
				tabs: [
					{
						id: `${id}-tab1`,
						name: "main",
						nodes: [rootNode, paneNode(a), paneNode(b)],
					},
				],
			},
			terminals: [
				make(a, { role: "coordinator", group: "working", title: `lead-${id}` }),
				make(b, { role: "worker", group: "idle", title: `work-${id}` }),
			],
		};
	});
	return {
		kind: "live",
		machines: [],
		spaces: [
			{
				id: "s1",
				kind: "space",
				name: "space-s1",
				machine: "",
				tabs: [
					{
						id: "s1-tab1",
						name: "Tab One",
						nodes: [rootNode, paneNode("t1"), paneNode("t2"), paneNode("t4", { closed: closedT4 })],
					},
					{
						id: "s1-tab2",
						name: "Tab Two",
						nodes: [rootNode, paneNode("t3")],
					},
					{
						id: "s1-tab3",
						name: "Tab Three",
						nodes: [rootNode, paneNode("t5")],
					},
				],
			},
			...otherSpaces.map((one) => one.space),
		],
		terminals: [t1, t2, t3, t4, t5, ...otherSpaces.flatMap((one) => one.terminals)],
		ended: [],
	};
}

let activePage: PageStandIns | undefined;

const recentKey = (person: string) => `pi.page-slot:${person}:${Recent.name}:`;

/** What the browser storage holds of the terminals used last. */
function savedRecent(person: string): unknown {
	const record = JSON.parse(window.localStorage.getItem(recentKey(person)) ?? "null") as { value: unknown } | null;
	return record?.value;
}

/** The person goes to another tab of the browser and comes back. */
function hidePage(): void {
	for (const visibilityState of ["hidden", "visible"]) {
		Object.defineProperty(document, "visibilityState", { value: visibilityState, configurable: true });
		document.dispatchEvent(new Event("visibilitychange"));
	}
}

afterEach(async () => {
	if (activePage !== undefined) {
		await activePage.close(context);
		activePage = undefined;
	}
});

describe("window 1 & 2 & 5: render bounds, single commit, no storage write in switch frame, and fresh state", () => {
	it("draws under 40 components on a switch and on an agent change, with 0 in terminals, chats, beside, and other spaces", async (testCtx) => {
		const overview = standInValue<Overview>(multiSpaceLive());
		const git = standInValue<SpaceGit[]>([
			{ space: "s1", repo: "app", branch: "feat-1", ahead: 1, behind: 0 },
			{ space: "s2", repo: "api", branch: "main", ahead: 0, behind: 0 },
		]);
		const saved = standInValue<SavedPages>({ lists: NO_LISTS, fault: null, fixed: false });
		let goTo: (piece: readonly string[]) => void = () => {};

		function Window() {
			const [piece, go] = useState<readonly string[]>(["t1"]);
			goTo = go;
			return <WindowView focus={null} path={[]} root={null} route={useHostedRoute(windowRoute, piece, go)} />;
		}

		const memoTerminalFacet = defineFacet((_host, self) => {
			appView(self, {
				id: plugin("tenant.hc-terminal").app("terminal"),
				title: messages.message("title"),
				icon: TerminalIcon,
				component: MemoStandInTerminal,
				route: windowRoute,
				listed: false,
			});
		});
		const chatFacet = defineFacet((_host, self) => {
			appView(self, {
				id: ChatApp,
				title: messages.message("title"),
				icon: TerminalIcon,
				component: StandInChat,
				route: chatRoute,
				listed: false,
			});
		});
		const memoryFacet = defineFacet((_host, self) => {
			appView(self, {
				id: MemoryApp,
				title: messages.message("title"),
				icon: TerminalIcon,
				component: StandInMemory,
				route: memoryRoute,
				listed: false,
			});
		});

		const anna = ids.person("anna");
		activePage = await pageStandIns(
			{
				as: { person: anna, name: "Anna", owner: true },
				viewport: DESKTOP,
				storage: {
					[`pi.page-slot:${anna}:${Chats.name}:`]: JSON.stringify({
						version: 1,
						lastUse: Date.now(),
						value: ["t2"],
					}),
				},
				serve: [
					{
						serve: (host) =>
							host.serve(
								HcWindow,
								(_params, _who, _admitted, self) => ({
									overview: overview.watch(self),
									arrange: async () => ({ kind: "arranged" as const }),
								}),
								{ admit: () => constant(allow({})) },
							),
					},
					{
						serve: (host) =>
							host.serve(HcWindowGit, (_params, _who, _admitted, self) => ({ git: git.watch(self) }), {
								admit: () => constant(allow({})),
							}),
					},
					{
						serve: (host) =>
							host.serve(
								HcWindowPages,
								(_params, _who, _admitted, self) => ({
									saved: saved.watch(self),
									save: async () => ({ kind: "saved" as const }),
								}),
								{ admit: () => constant(allow({})) },
							),
					},
				],
				builtIns: ["things", "layout"],
				facets: [
					{ name: "pi.home", facet: home },
					{ name: "tenant.hc-window", facet: web },
					{ name: "tenant.hc-terminal", facet: memoTerminalFacet },
					{ name: "tenant.hc-chat", facet: chatFacet },
					{ name: "tenant.memory", facet: memoryFacet },
				],
			},
			context,
		);
		activePage.render(<Window />);
		await waitFor(() => {
			assert.ok(document.querySelector('[data-hc-terminal="t1"]') !== null);
			assert.ok(document.querySelector('[data-hc-chat-standin="t2"]') !== null);
		});
		// Open and fold a beside page so a hidden BesidePanel stays mounted.
		goTo(["t1", "~beside", MemoryApp]);
		await waitFor(() => assert.ok(document.querySelector('[data-hc-memory-standin=""]') !== null));
		goTo(["t1"]);
		await waitFor(() => assert.equal(document.querySelector<HTMLElement>("[data-hc-beside]")?.hidden, true));
		// Expand s1 and s2 in the left rail so rows exist for both spaces.
		await activePage.user.click(document.querySelector('[data-hc-space="s1"] [data-hc-count]')!);
		await activePage.user.click(document.querySelector('[data-hc-space="s2"] [data-hc-count]')!);
		await waitFor(() => {
			assert.ok(document.querySelector('[data-hc-row="t1"]') !== null);
			assert.ok(document.querySelector('[data-hc-row="s2-t1"]') !== null);
		});
		// Let initial effects settle.
		await new Promise(requestAnimationFrame);
		await new Promise(requestAnimationFrame);

		const storageProto = Object.getPrototypeOf(window.localStorage) as Storage;
		const origSetItem = storageProto.setItem;
		let storageWrites = 0;
		storageProto.setItem = function (key: string, value: string) {
			storageWrites += 1;
			return origSetItem.call(this, key, value);
		};
		const origScrollIntoView = Element.prototype.scrollIntoView;
		let scrollCalls = 0;
		Element.prototype.scrollIntoView = function (arg?: boolean | ScrollIntoViewOptions) {
			scrollCalls += 1;
			return origScrollIntoView.call(this, arg);
		};
		const tracker = trackCommits();
		try {
			// Clear accumulated render records.
			for (const name of [
				"Desk",
				"SpaceShown",
				"Row",
				"PaneView",
				"Drawn",
				"MemoStandInTerminal",
				"StandInChat",
				"StandInMemory",
				"BesidePanel",
				"TabStrip",
				"RightRail",
				"PagesSection",
			]) {
				activePage.rendered(name);
			}

			// 1. Agent change in another space (s2) with a full fresh deserialized Live clone (as over WebSocket).
			tracker.reset();
			storageWrites = 0;
			overview.set(structuredClone(multiSpaceLive({ "s2-t1": { group: "done", title: "lead-s2-done" } })));
			await waitFor(() =>
				assert.equal(
					document.querySelector('[data-hc-row="s2-t1"] [data-hc-state]')?.getAttribute("data-hc-state"),
					"done",
				),
			);
			const onAgent = tracker.read();
			const spacesOnAgent = activePage.rendered("SpaceShown");
			const termOnAgent = activePage.rendered("MemoStandInTerminal");
			const chatOnAgent = activePage.rendered("StandInChat");
			const besideOnAgent = activePage.rendered("StandInMemory");

			// 2. Git badge update in s2 only: s2 updates, other spaces do not render.
			activePage.rendered("SpaceShown");
			git.set([
				{ space: "s1", repo: "app", branch: "feat-1", ahead: 1, behind: 0 },
				{ space: "s2", repo: "api", branch: "fix-2", ahead: 3, behind: 1 },
			]);
			await waitFor(() => {
				const parts = document.querySelectorAll('[data-hc-space="s2"] > button:first-of-type > span');
				const shown = [...parts].map((part) => part.textContent);
				for (const part of ["api · fix-2", "↑3", "↓1"]) assert.ok(shown.includes(part), `${part} in ${shown}`);
			});
			const spacesOnGit = activePage.rendered("SpaceShown");

			// 3. Closed style updates immediately when t4 opens in s1.
			assert.ok(document.querySelector('[data-hc-row="t4"]')?.hasAttribute("data-hc-closed"));
			overview.set(structuredClone(multiSpaceLive({ "s2-t1": { group: "done", title: "lead-s2-done" } }, false)));
			await waitFor(() => assert.ok(!document.querySelector('[data-hc-row="t4"]')?.hasAttribute("data-hc-closed")));

			// 4. Split switch within s1-tab1 (t1 -> t2).
			// What the steps before this one used is written now, and not during the count.
			hidePage();
			await new Promise(requestAnimationFrame);
			for (const name of [
				"Desk",
				"SpaceShown",
				"PaneView",
				"MemoStandInTerminal",
				"StandInChat",
				"StandInMemory",
				"TabStrip",
			]) {
				activePage.rendered(name);
			}
			tracker.reset();
			storageWrites = 0;
			scrollCalls = 0;
			await activePage.user.click(document.querySelector('[data-hc-row="t2"]')!);
			await waitFor(() =>
				assert.equal(document.querySelector("[data-hc-window]")?.getAttribute("data-hc-window"), "t2"),
			);
			await new Promise(requestAnimationFrame);
			const onSplit = tracker.read();
			const deskCommitsOnSplit = activePage.rendered("Desk").length;
			const storageOnSplit = storageWrites;
			const scrollOnSplit = scrollCalls;
			const termOnSplit = activePage.rendered("MemoStandInTerminal");
			const chatOnSplit = activePage.rendered("StandInChat");
			const besideOnSplit = activePage.rendered("StandInMemory");
			const spacesOnSplit = activePage.rendered("SpaceShown");

			// 5. Tab switch within s1 (s1-tab1 -> s1-tab2).
			// What the steps before this one used is written now, and not during the count.
			hidePage();
			await new Promise(requestAnimationFrame);
			for (const name of ["Desk", "SpaceShown", "StandInMemory"]) activePage.rendered(name);
			tracker.reset();
			storageWrites = 0;
			scrollCalls = 0;
			await activePage.user.click(document.querySelector('[data-hc-tab="s1-tab2"]')!);
			await waitFor(() =>
				assert.equal(document.querySelector("[data-hc-window]")?.getAttribute("data-hc-window"), "t3"),
			);
			await new Promise(requestAnimationFrame);
			const onTab = tracker.read();
			const deskCommitsOnTab = activePage.rendered("Desk").length;
			const storageOnTab = storageWrites;
			const scrollOnTab = scrollCalls;
			const spacesOnTab = activePage.rendered("SpaceShown");
			const besideOnTab = activePage.rendered("StandInMemory");

			// 6. The order of use is saved when the page hides.
			hidePage();
			assert.deepEqual(savedRecent(anna), ["t3", "t2", "t1"]);

			// 7. scrollIntoView DOES run when the newly active tab overflows its scroller.
			const tab3 = document.querySelector<HTMLElement>('[data-hc-tab="s1-tab3"]')!;
			const scroller = tab3.parentElement!;
			Object.defineProperty(scroller, "scrollWidth", { value: 600, configurable: true });
			Object.defineProperty(scroller, "clientWidth", { value: 200, configurable: true });
			scroller.getBoundingClientRect = () => new DOMRect(0, 0, 200, 32);
			tab3.getBoundingClientRect = () => new DOMRect(250, 0, 100, 32);
			scrollCalls = 0;
			await activePage.user.click(tab3);
			await waitFor(() =>
				assert.equal(document.querySelector("[data-hc-window]")?.getAttribute("data-hc-window"), "t5"),
			);
			await new Promise(requestAnimationFrame);
			const scrollOnOverflow = scrollCalls;

			const WINDOW_COMPONENTS = new Set([
				"WindowView",
				"ForOwner",
				"OverviewShown",
				"Desk",
				"LeftRail",
				"Rail",
				"RailHead",
				"OverviewButton",
				"RailSwitches",
				"SpacesHead",
				"StartMenu",
				"MachineGroups",
				"MachineGroup",
				"SpaceShown",
				"Tile",
				"Row",
				"StateMark",
				"SpaceStart",
				"SpaceTokens",
				"Hosts",
				"Agents",
				"RoleModels",
				"Prompts",
				"Quota",
				"TabStrip",
				"TabItem",
				"GroupEnd",
				"ViewSwitcher",
				"ActionsButton",
				"TabActions",
				"PaneView",
				"Drawn",
				"BesidePanel",
				"Hosted",
				"RightRail",
				"RightDrawer",
				"SpaceName",
				"Sections",
				"TeamSection",
				"Section",
				"AgentRow",
				"PagesSection",
				"PagesNote",
				"PagesEditBar",
				"HasPages",
				"Divider",
			]);
			const ownDrawn = (snap: { readonly byName: ReadonlyMap<string, number> }) => {
				let total = 0;
				for (const [name, count] of snap.byName) if (WINDOW_COMPONENTS.has(name)) total += count;
				return total;
			};
			const agentOwn = ownDrawn(onAgent);
			const splitOwn = ownDrawn(onSplit);
			const tabOwn = ownDrawn(onTab);

			const summary =
				`agent=${onAgent.totalDrawn} (own=${agentOwn}, spaces=${spacesOnAgent.length}, term=${termOnAgent.length}, chat=${chatOnAgent.length}, beside=${besideOnAgent.length}) ` +
				`split=${onSplit.totalDrawn} (own=${splitOwn}, desk=${deskCommitsOnSplit}, storage=${storageOnSplit}, scroll=${scrollOnSplit}, spaces=${spacesOnSplit.length}, term=${termOnSplit.length}, chat=${chatOnSplit.length}, beside=${besideOnSplit.length}) ` +
				`tab=${onTab.totalDrawn} (own=${tabOwn}, desk=${deskCommitsOnTab}, storage=${storageOnTab}, scroll=${scrollOnTab}, spaces=${spacesOnTab.length}, beside=${besideOnTab.length}) ` +
				`gitSpaces=${spacesOnGit.length} overflowScroll=${scrollOnOverflow}`;
			testCtx.diagnostic(`SPEED_METRICS: ${summary}`);
			testCtx.diagnostic(`AGENT_BY_NAME: ${JSON.stringify([...onAgent.byName])}`);
			testCtx.diagnostic(`SPLIT_BY_NAME: ${JSON.stringify([...onSplit.byName])}`);
			testCtx.diagnostic(`TAB_BY_NAME: ${JSON.stringify([...onTab.byName])}`);
			assert.ok(onAgent.totalDrawn < 40, `agent >= 40 | ${summary} | ${JSON.stringify([...onAgent.byName])}`);
			assert.deepEqual(spacesOnAgent, ["s2"], `spaces on agent | ${summary}`);
			assert.deepEqual(termOnAgent, [], `term on agent | ${summary}`);
			assert.deepEqual(chatOnAgent, [], `chat on agent | ${summary}`);
			assert.deepEqual(besideOnAgent, [], `beside on agent | ${summary}`);
			assert.equal(
				document.querySelector('[data-hc-space="s2"] [data-hc-state]')?.getAttribute("data-hc-state"),
				"done",
				`space dot stale | ${summary}`,
			);
			assert.deepEqual(spacesOnGit, ["s2"], `spaces on git | ${summary}`);
			assert.equal(deskCommitsOnSplit, 1, `split Desk commits | ${summary}`);
			assert.equal(storageOnSplit, 0, `split storage writes | ${summary}`);
			assert.equal(scrollOnSplit, 0, `split scrollIntoView | ${summary}`);
			// `hc-window`'s own components stay well under 40; upstream `PaneLayout` (`apps/roam/plugins/layout`,
			// unowned) re-renders its internal group/menu fibers when `focused` changes across a 3-pane split.
			assert.ok(splitOwn < 40, `split own >= 40 | ${summary} | ${JSON.stringify([...onSplit.byName])}`);
			assert.deepEqual(termOnSplit, [], `term on split | ${summary}`);
			assert.deepEqual(chatOnSplit, [], `chat on split | ${summary}`);
			assert.deepEqual(besideOnSplit, [], `beside on split | ${summary}`);
			assert.deepEqual(spacesOnSplit, ["s1"], `spaces on split | ${summary}`);
			assert.equal(deskCommitsOnTab, 1, `tab Desk commits | ${summary}`);
			assert.equal(storageOnTab, 0, `tab storage writes | ${summary}`);
			assert.equal(scrollOnTab, 0, `tab scrollIntoView | ${summary}`);
			// `hc-window`'s own components stay well under 40 even with `<PaneLayout key={tab.id}>` kept (Danger Rule 1).
			assert.ok(tabOwn < 40, `tab own >= 40 | ${summary} | ${JSON.stringify([...onTab.byName])}`);
			assert.deepEqual(spacesOnTab, ["s1"], `spaces on tab | ${summary}`);
			assert.deepEqual(besideOnTab, [], `beside on tab | ${summary}`);
			assert.ok(scrollOnOverflow > 0, `scrollIntoView did not run on overflow | ${summary}`);
			assert.deepEqual(activePage.errors, []);
		} finally {
			tracker.stop();
			storageProto.setItem = origSetItem;
			Element.prototype.scrollIntoView = origScrollIntoView;
		}
	});
});

describe("feel 4 & danger rule 2: press in place of release for tabs, rail rows, and agents rows", () => {
	it("switches on primary mouse press, survives focus + click, delivers the next key, and keeps touch/keyboard on click", async () => {
		for (const address of Object.keys(typed)) delete typed[address];
		const live: Live = {
			kind: "live",
			machines: [],
			spaces: [
				{
					id: "s1",
					kind: "space",
					name: "one",
					machine: "",
					tabs: [
						{ id: "tab1", name: "Tab 1", nodes: [rootNode, paneNode("t1")] },
						{ id: "tab2", name: "Tab 2", nodes: [rootNode, paneNode("t2")] },
					],
				},
				{
					id: "s2",
					kind: "space",
					name: "two",
					machine: "",
					tabs: [{ id: "tab3", name: "Tab 3", nodes: [rootNode, paneNode("t3")] }],
				},
				{
					id: "s3",
					kind: "space",
					name: "three",
					machine: "",
					tabs: [{ id: "tab4", name: "Tab 4", nodes: [rootNode, paneNode("t4")] }],
				},
			],
			terminals: [
				terminal("t1", { role: "coordinator" }),
				terminal("t2", { role: "worker" }),
				terminal("t3", { role: "worker" }),
				terminal("t4", { role: "worker" }),
			],
			ended: [],
		};
		const overview = standInValue<Overview>(live);
		const asked: ComponentProps<typeof StartDialog>["ask"][] = [];

		function StandInDialog({ ask }: ComponentProps<typeof StartDialog>) {
			const noted = useRef(false);
			useEffect(() => {
				if (!noted.current) asked.push(ask);
				noted.current = true;
			}, [ask]);
			return null;
		}

		/** The block of `tenant.hc-agents`, whose own test has its real rows. */
		function StandInAgents({ onUse }: { readonly onUse: (address: string) => void }) {
			const press = usePress(() => onUse("t4"));
			return (
				<button data-hc-agents-rail-row="t4" {...press} type="button">
					agent t4
				</button>
			);
		}

		const extraFacet = defineFacet((_host, self) => {
			self.contribute(Components, [
				componentOf(StartDialog, StandInDialog),
				componentOf(AgentsPanel, StandInAgents),
			]);
		});

		function Window() {
			const [piece, go] = useState<readonly string[]>(["t1"]);
			return <WindowView focus={null} path={[]} root={null} route={useHostedRoute(windowRoute, piece, go)} />;
		}

		const anna = ids.person("anna");
		activePage = await pageStandIns(
			{
				as: { person: anna, name: "Anna", owner: true },
				viewport: DESKTOP,
				storage: {
					[`pi.page-slot:${anna}:${ShownBlocks.name}:`]: JSON.stringify({
						version: 1,
						lastUse: Date.now(),
						value: ["agents"],
					}),
				},
				serve: [
					{
						serve: (host) =>
							host.serve(
								HcWindow,
								(_params, _who, _admitted, self) => ({
									overview: overview.watch(self),
									arrange: async () => ({ kind: "arranged" as const }),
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
					{ name: "tenant.hc-agents", facet: extraFacet },
				],
			},
			context,
		);
		activePage.render(<Window />);
		await waitFor(() => assert.equal(document.activeElement?.getAttribute("aria-label"), "t1"));
		await activePage.user.click(document.querySelector('[data-hc-space="s2"] [data-hc-count]')!);
		await waitFor(() => assert.ok(document.querySelector('[data-hc-row="t3"]') !== null));

		/** Primary mouse press, explicit focus event, release, click, then type one key. */
		async function pressFocusClickAndType(selector: string, target: string, key: string) {
			const button = document.querySelector<HTMLElement>(selector)!;
			const down = new PointerEvent("pointerdown", {
				bubbles: true,
				cancelable: true,
				pointerType: "mouse",
				button: 0,
			});
			button.dispatchEvent(down);
			assert.equal(down.defaultPrevented, true, `${selector}: primary mouse pointerdown must preventDefault`);
			// Switch happens on press, BEFORE click!
			await waitFor(() =>
				assert.equal(document.querySelector("[data-hc-window]")?.getAttribute("data-hc-window"), target),
			);
			// Explicit focus event (Danger Rule 2): button focus must not steal or break key delivery!
			button.focus();
			window.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerType: "mouse", button: 0 }));
			fireEvent.click(button);
			const beforeKeys = [...(typed[target] ?? [])];
			await activePage!.user.keyboard(key);
			assert.deepEqual(typed[target], [...beforeKeys, key], `${selector}: key must reach ${target}`);
		}

		// 1. Space tab (t1 -> t2)
		await pressFocusClickAndType('[data-hc-tab="tab2"]', "t2", "a");
		// 2. Left rail terminal row (t2 -> t3)
		await pressFocusClickAndType('[data-hc-row="t3"]', "t3", "b");
		// 3. Agents rail block row (t3 -> t4)
		await pressFocusClickAndType('[data-hc-agents-rail-row="t4"]', "t4", "c");
		// 4. Left rail space row (t4 -> s1, returns to most recent t2)
		await pressFocusClickAndType('[data-hc-space="s1"] button', "t2", "d");
		// 5. Right rail team row (t2 -> t1)
		await pressFocusClickAndType('[data-hc-team-row="t1"]', "t1", "e");

		// Touch pointerdown does NOT switch before click; click switches.
		const tab2 = document.querySelector<HTMLElement>('[data-hc-tab="tab2"]')!;
		const touchDown = new PointerEvent("pointerdown", {
			bubbles: true,
			cancelable: true,
			pointerType: "touch",
			button: 0,
		});
		tab2.dispatchEvent(touchDown);
		assert.equal(touchDown.defaultPrevented, false, "touch pointerdown must not preventDefault");
		await new Promise(requestAnimationFrame);
		assert.equal(document.querySelector("[data-hc-window]")?.getAttribute("data-hc-window"), "t1");
		fireEvent.click(tab2);
		await waitFor(() =>
			assert.equal(document.querySelector("[data-hc-window]")?.getAttribute("data-hc-window"), "t2"),
		);

		// Secondary button and modifier mouse pointerdown do NOT switch.
		const tab1 = document.querySelector<HTMLElement>('[data-hc-tab="tab1"]')!;
		tab1.dispatchEvent(
			new PointerEvent("pointerdown", { bubbles: true, cancelable: true, pointerType: "mouse", button: 2 }),
		);
		tab1.dispatchEvent(
			new PointerEvent("pointerdown", {
				bubbles: true,
				cancelable: true,
				pointerType: "mouse",
				button: 0,
				ctrlKey: true,
			}),
		);
		await new Promise(requestAnimationFrame);
		assert.equal(document.querySelector("[data-hc-window]")?.getAttribute("data-hc-window"), "t2");

		// Double-click on a tab still opens rename-tab.
		fireEvent.dblClick(tab2);
		await waitFor(() => assert.ok(asked.some((one) => one.kind === "rename-tab" && one.tab === "tab2")));
		assert.deepEqual(activePage.errors, []);
	});
});

describe("load 2 & 8 & danger rule 4: HcWindow without Me wait, non-owner refusal, and deferred rail holds", () => {
	it("holds HcWindow in Wave 1 before Me answers, and waits for Me on bare / so Recent wins without flash-switch", async () => {
		const anna = ids.person("anna");
		const overview = standInValue<Overview>({
			kind: "live",
			machines: [],
			spaces: [
				{
					id: "s1",
					kind: "space",
					name: "one",
					machine: "",
					tabs: [
						{ id: "a", name: "A", nodes: [rootNode, paneNode("t1")] },
						{ id: "b", name: "B", nodes: [rootNode, paneNode("t2")] },
					],
				},
			],
			terminals: [terminal("t1"), terminal("t2")],
			ended: [],
		});
		const mounted: string[] = [];
		const probeTerminals = defineFacet((_host, self) => {
			appView(self, {
				id: plugin("tenant.hc-terminal").app("terminal"),
				title: messages.message("title"),
				icon: TerminalIcon,
				component: ({ route }: AppProps<string | undefined>) => {
					const address = route.value ?? "";
					useEffect(() => {
						if (address !== "") mounted.push(address);
					}, [address]);
					return <div data-hc-terminal={address} data-hc-terminal-state="live" />;
				},
				route: windowRoute,
				listed: false,
			});
		});

		function BareWindow() {
			const [piece, go] = useState<readonly string[]>([]);
			return <WindowView focus={null} path={[]} root={null} route={useHostedRoute(windowRoute, piece, go)} />;
		}

		activePage = await pageStandIns(
			{
				as: { person: anna, name: "Anna", owner: true },
				viewport: DESKTOP,
				storage: {
					[recentKey(anna)]: JSON.stringify({
						version: 1,
						lastUse: Date.now(),
						value: ["t2"],
					}),
				},
				serve: [
					{
						serve: (host) =>
							host.serve(
								HcWindow,
								(_params, _who, _admitted, self) => ({
									overview: overview.watch(self),
									arrange: async () => ({ kind: "arranged" as const }),
								}),
								{ admit: () => constant(allow({})) },
							),
					},
				],
				builtIns: ["things", "layout"],
				facets: [
					{ name: "pi.home", facet: home },
					{ name: "tenant.hc-window", facet: web },
					{ name: "tenant.hc-terminal", facet: probeTerminals },
				],
			},
			context,
		);
		activePage.frames.gate("");
		try {
			activePage.render(<BareWindow />);
			await waitFor(() =>
				assert.ok(
					activePage!.frames.held().some((frame) => frame.kind === "hold" && frame.contract === "pi.things.me"),
				),
			);
			await new Promise(requestAnimationFrame);
			assert.ok(
				activePage.frames.held().some((frame) => frame.kind === "hold" && frame.contract === HcWindow.name),
				`HcWindow must be held in Wave 1 before Me answers (held: ${activePage.frames
					.held()
					.map((f) => (f.kind === "hold" ? f.contract : f.kind))
					.join(", ")})`,
			);
		} finally {
			activePage.frames.release();
		}
		await waitFor(() =>
			assert.equal(document.querySelector("[data-hc-window]")?.getAttribute("data-hc-window"), "t2"),
		);
		assert.deepEqual(
			mounted.filter((one) => one === "t1"),
			[],
			"bare / must not flash-switch to t1 before Recent loads",
		);
		assert.deepEqual(activePage.errors, []);
	});

	/** Mounts the window only after `HcWindow` answered another reader of the page, and while `Me` has no answer. */
	async function renderBeforeMe(
		piece: readonly string[],
		person: { readonly person: ReturnType<typeof ids.person>; readonly name: string; readonly owner: boolean },
		answer: "live" | "denied" | "failed",
		recent: readonly string[] = [],
	): Promise<PageStandIns> {
		const node = (address: string) => ({ id: address, name: address, nodes: [paneNode(address, { within: null })] });
		const overview = standInValue<Overview>({
			kind: "live",
			machines: [],
			spaces: [{ id: "s1", kind: "space", name: "one", machine: "", tabs: ["t1", "t2", "t3"].map(node) }],
			terminals: ["t1", "t2", "t3"].map((address) => terminal(address)),
			ended: [],
		});
		let answered = "loading";
		const reader = defineFacet((_host, self) => {
			pageHold(self, () => {
				const { kind } = useHeld(HcWindow, {}, ["overview"]);
				useEffect(() => {
					answered = kind;
				}, [kind]);
				return null;
			});
		});
		const page = await pageStandIns(
			{
				as: person,
				viewport: DESKTOP,
				storage: { [recentKey(person.person)]: JSON.stringify({ version: 1, lastUse: Date.now(), value: recent }) },
				serve: [
					{
						serve: (host) =>
							host.serve(
								HcWindow,
								(_params, _who, _admitted, self) => ({
									overview: overview.watch(self),
									arrange: async () => ({ kind: "arranged" as const }),
								}),
								{ admit: () => constant(answer === "denied" ? deny("owners only") : allow({})) },
							),
					},
				],
				builtIns: ["things", "layout"],
				facets: [
					// Before the window: its link asks for `Me`, and the gate holds back all that comes after that.
					{ name: "tenant.hc-reader", facet: reader },
					{ name: "pi.home", facet: home },
					{ name: "tenant.hc-window", facet: web },
					{ name: "tenant.hc-terminal", facet: terminals },
				],
			},
			context,
		);
		activePage = page;
		if (answer === "failed") page.behavior.failHolds(HcWindow, "no core");
		let isMounted = false;
		function Window() {
			const [at, go] = useState(piece);
			// After the effects of the window.
			useEffect(() => {
				isMounted = true;
			}, []);
			return <WindowView focus={null} path={[]} root={null} route={useHostedRoute(windowRoute, at, go)} />;
		}
		page.frames.gate("pi.things.me");
		page.render(null);
		await waitFor(() => assert.equal(answered, { live: "ready", denied: "unavailable", failed: "failed" }[answer]));
		assert.ok(page.frames.held().length > 0);
		page.render(<Window />);
		await waitFor(() => assert.ok(isMounted));
		return page;
	}

	it("keeps the terminals used before when HcWindow answers before Me", async () => {
		const anna = ids.person("anna");
		const page = await renderBeforeMe(["t1"], { person: anna, name: "Anna", owner: true }, "live", ["t3", "t2"]);
		hidePage();
		page.frames.release();
		await waitFor(() => assert.ok(document.querySelector('[data-hc-window="t1"]') !== null));
		const saved = await waitFor(() => {
			hidePage();
			const now = savedRecent(anna);
			assert.ok(Array.isArray(now) && now[0] === "t1");
			return now;
		});
		assert.deepEqual(saved, ["t1", "t3", "t2"]);
		assert.deepEqual(page.errors, []);
	});

	for (const answer of ["denied", "failed"] as const)
		for (const piece of [[], ["~beside", MemoryApp]])
			it(`refuses a person who is no owner and leads nowhere else when HcWindow ${answer} before Me, at /${piece.join("/")}`, async () => {
				const start = location.href;
				const page = await renderBeforeMe(piece, { person: ids.person("leo"), name: "Leo", owner: false }, answer);
				assert.equal(location.href, start);
				page.frames.release();
				await waitFor(() => assert.ok(document.querySelector("[data-things-not-available]") !== null));
				assert.equal(location.href, start);
				assert.ok(document.querySelector("[data-hc-window]") === null);
			});

	it("defers secondary rail holds and blocks until the first terminal is live", async () => {
		const anna = ids.person("anna");
		const overview = standInValue<Overview>({
			kind: "live",
			machines: [],
			spaces: [
				{
					id: "s1",
					kind: "space",
					name: "one",
					machine: "",
					tabs: [{ id: "a", name: "A", nodes: [rootNode, paneNode("t1")] }],
				},
			],
			terminals: [terminal("t1", { role: "coordinator" })],
			ended: [],
		});
		const git = standInValue<SpaceGit[]>([{ space: "s1", repo: "app", branch: "dev", ahead: 1, behind: 0 }]);
		const saved = standInValue<SavedPages>({ lists: NO_LISTS, fault: null, fixed: false });
		let setTerminalState: (state: string) => void = () => {};
		const mountedBlocks = new Set<string>();

		const connectingTerminals = defineFacet((_host, self) => {
			appView(self, {
				id: plugin("tenant.hc-terminal").app("terminal"),
				title: messages.message("title"),
				icon: TerminalIcon,
				component: ({ route }: AppProps<string | undefined>) => {
					const [state, setState] = useState("connecting");
					setTerminalState = setState;
					return <div data-hc-terminal={route.value ?? ""} data-hc-terminal-state={state} />;
				},
				route: windowRoute,
				listed: false,
			});
		});

		const block = (name: string) =>
			function RailBlock() {
				useEffect(() => {
					mountedBlocks.add(name);
				}, [name]);
				return <div data-test-block={name} />;
			};

		const railPartsFacet = defineFacet((_host, self) => {
			self.contribute(Components, [
				componentOf(HostsPanel, block("hosts")),
				componentOf(PromptsPanel, block("prompts")),
				componentOf(QuotaPanel, block("quota")),
				componentOf(RolesPanel, block("roles")),
				componentOf(RolesStart, block("roles-start")),
				componentOf(RolesTokens, block("roles-tokens")),
			]);
		});

		function Window() {
			const [piece, go] = useState<readonly string[]>(["t1"]);
			return <WindowView focus={null} path={[]} root={null} route={useHostedRoute(windowRoute, piece, go)} />;
		}

		activePage = await pageStandIns(
			{
				as: { person: anna, name: "Anna", owner: true },
				viewport: DESKTOP,
				serve: [
					{
						serve: (host) =>
							host.serve(
								HcWindow,
								(_params, _who, _admitted, self) => ({
									overview: overview.watch(self),
									arrange: async () => ({ kind: "arranged" as const }),
								}),
								{ admit: () => constant(allow({})) },
							),
					},
					{
						serve: (host) =>
							host.serve(HcWindowGit, (_params, _who, _admitted, self) => ({ git: git.watch(self) }), {
								admit: () => constant(allow({})),
							}),
					},
					{
						serve: (host) =>
							host.serve(
								HcWindowPages,
								(_params, _who, _admitted, self) => ({
									saved: saved.watch(self),
									save: async () => ({ kind: "saved" as const }),
								}),
								{ admit: () => constant(allow({})) },
							),
					},
				],
				builtIns: ["things", "layout"],
				facets: [
					{ name: "pi.home", facet: home },
					{ name: "tenant.hc-window", facet: web },
					{ name: "tenant.hc-terminal", facet: connectingTerminals },
					{ name: "tenant.rail-parts", facet: railPartsFacet },
				],
			},
			context,
		);
		activePage.render(<Window />);
		await waitFor(() => assert.ok(document.querySelector('[data-hc-terminal-state="connecting"]') !== null));
		await new Promise(requestAnimationFrame);
		const holdsBefore = activePage.frames.holds().map((hold) => hold.contract);
		assert.ok(!holdsBefore.includes(HcWindowGit.name), "HcWindowGit must not hold before first terminal is live");
		assert.ok(!holdsBefore.includes(HcWindowPages.name), "HcWindowPages must not hold before first terminal is live");
		assert.deepEqual([...mountedBlocks], [], "secondary rail blocks must not mount before first terminal is live");

		// Flip first terminal to live -> secondary rail holds and blocks start at once.
		setTerminalState("live");
		await waitFor(() => {
			const holdsAfter = activePage!.frames.holds().map((hold) => hold.contract);
			assert.ok(holdsAfter.includes(HcWindowGit.name), "HcWindowGit holds once terminal is live");
			assert.ok(holdsAfter.includes(HcWindowPages.name), "HcWindowPages holds once terminal is live");
			assert.ok(mountedBlocks.has("hosts"), "Hosts block mounts once terminal is live");
			assert.ok(mountedBlocks.has("roles-tokens"), "SpaceTokens mounts once terminal is live");
		});
		assert.deepEqual(activePage.errors, []);
	});

	it("starts secondary rail holds via fallback when a terminal stays connecting or when no terminal plugin is mounted", async () => {
		const anna = ids.person("anna");
		const overview = standInValue<Overview>({
			kind: "live",
			machines: [],
			spaces: [
				{
					id: "s1",
					kind: "space",
					name: "one",
					machine: "",
					tabs: [{ id: "a", name: "A", nodes: [rootNode, paneNode("t1")] }],
				},
			],
			terminals: [terminal("t1", { role: "coordinator" })],
			ended: [],
		});
		const git = standInValue<SpaceGit[]>([{ space: "s1", repo: "app", branch: "dev", ahead: 1, behind: 0 }]);

		function Window() {
			const [piece, go] = useState<readonly string[]>(["t1"]);
			return <WindowView focus={null} path={[]} root={null} route={useHostedRoute(windowRoute, piece, go)} />;
		}

		// Case 1: no `hc-terminal` plugin installed -> secondary rail holds start immediately.
		activePage = await pageStandIns(
			{
				as: { person: anna, name: "Anna", owner: true },
				viewport: DESKTOP,
				serve: [
					{
						serve: (host) =>
							host.serve(
								HcWindow,
								(_params, _who, _admitted, self) => ({
									overview: overview.watch(self),
									arrange: async () => ({ kind: "arranged" as const }),
								}),
								{ admit: () => constant(allow({})) },
							),
					},
					{
						serve: (host) =>
							host.serve(HcWindowGit, (_params, _who, _admitted, self) => ({ git: git.watch(self) }), {
								admit: () => constant(allow({})),
							}),
					},
				],
				builtIns: ["things", "layout"],
				facets: [
					{ name: "pi.home", facet: home },
					{ name: "tenant.hc-window", facet: web },
				],
			},
			context,
		);
		activePage.render(<Window />);
		await waitFor(() =>
			assert.ok(
				activePage!.frames.holds().some((hold) => hold.contract === HcWindowGit.name),
				"HcWindowGit starts immediately without a terminal plugin",
			),
		);
		await activePage.close(context);
		activePage = undefined;

		// Case 2: terminal stalls in "connecting" -> fallback timer releases secondary rail holds.
		const stalledTerminals = defineFacet((_host, self) => {
			appView(self, {
				id: plugin("tenant.hc-terminal").app("terminal"),
				title: messages.message("title"),
				icon: TerminalIcon,
				component: ({ route }: AppProps<string | undefined>) => (
					<div data-hc-terminal={route.value ?? ""} data-hc-terminal-state="connecting" />
				),
				route: windowRoute,
				listed: false,
			});
		});
		activePage = await pageStandIns(
			{
				as: { person: anna, name: "Anna", owner: true },
				viewport: DESKTOP,
				serve: [
					{
						serve: (host) =>
							host.serve(
								HcWindow,
								(_params, _who, _admitted, self) => ({
									overview: overview.watch(self),
									arrange: async () => ({ kind: "arranged" as const }),
								}),
								{ admit: () => constant(allow({})) },
							),
					},
					{
						serve: (host) =>
							host.serve(HcWindowGit, (_params, _who, _admitted, self) => ({ git: git.watch(self) }), {
								admit: () => constant(allow({})),
							}),
					},
				],
				builtIns: ["things", "layout"],
				facets: [
					{ name: "pi.home", facet: home },
					{ name: "tenant.hc-window", facet: web },
					{ name: "tenant.hc-terminal", facet: stalledTerminals },
				],
			},
			context,
		);
		activePage.render(<Window />);
		await waitFor(() => assert.ok(document.querySelector('[data-hc-terminal-state="connecting"]') !== null));
		assert.ok(!activePage.frames.holds().some((hold) => hold.contract === HcWindowGit.name));
		await waitFor(
			() =>
				assert.ok(
					activePage!.frames.holds().some((hold) => hold.contract === HcWindowGit.name),
					"fallback timer starts HcWindowGit when terminal stalls in connecting",
				),
			{ timeout: 4000 },
		);
		assert.deepEqual(activePage.errors, []);
	});
});
