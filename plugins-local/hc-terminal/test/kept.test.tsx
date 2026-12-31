// Kept terminals on the page: keys go only to the shown terminal, kept terminals never take size from another viewer,
// returning shows live state (output, disconnect, end, replacement at the same address, lost right), and at most 10 stay
// alive LRU with splits uncounted and all ended on leaving the page.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { afterEach, beforeEach, it, mock } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import { componentOf } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import { type ComponentProps, useLayoutEffect, useRef } from "react";
import { StartShell, ToBox } from "../drawer.ts";
import { DrawerView } from "../drawer-view.tsx";
import { useTerminals } from "../hold.ts";
import { kept, MAX_KEPT } from "../kept.ts";
import { Osc52Parser } from "../osc52.ts";
import { HcTerminals } from "../own.ts";
import { CLOSE_FORBIDDEN, type PageMessage } from "../socket-protocol.ts";
import { spare } from "../spare.ts";
import { TerminalPage } from "../terminal-page.tsx";
import { TerminalView } from "../terminal-view.tsx";
import web from "../web.tsx";
import { guessLayerOf, rowsOf, standInSelection } from "./shadow-rows.ts";
import { closeSockets, StandInSocket, sockets, stopClock, typed } from "./stand-in-socket.ts";

const browserSocket = globalThis.WebSocket;
const stay = () => {};

let page: PageStandIns;
let clock: ReturnType<typeof stopClock>;
let draft: string[];
let startShell: ComponentProps<typeof StartShell> | undefined;
let takes: Map<string, string[]>;
/** The size reports that each socket got for its program: the number of the screen, then the report without its head. */
let reports: Map<KeptSocket, string[]>;
let hellos: Map<string, (PageMessage & { readonly type: "hello" })[]>;
let widthProp: PropertyDescriptor | undefined;
let heightProp: PropertyDescriptor | undefined;
let boxStyle: HTMLStyleElement | undefined;
let boxWidth = 800;
/** The page's fonts: the terminal's own is there, or on its way until `load` ends. */
let fonts: EventTarget & { check: () => boolean; load: () => Promise<void> };
/** The width of a character in the font that is there, as the browser measures it; 0: not measured, as in jsdom. */
let glyph = 0;
let onAck: ((socket: KeptSocket, bytes: number) => void) | undefined;
let leftWhole = true;

class KeptSocket extends StandInSocket {
	/** Whether the page said hello on this socket. */
	isGreeted = false;
	/** The newest mark of the page: a test answers it itself, behind the output that belongs before it. */
	mark = 0;

	protected override get isWhole(): boolean {
		return leftWhole;
	}

	protected override heard(message: PageMessage): void {
		if (message.type === "size-report") {
			const list = reports.get(this) ?? [];
			list.push(`${message.screen}: ${message.report.slice("\x1b[48;".length)}`);
			reports.set(this, list);
		} else if (message.type === "ack") {
			onAck?.(this, message.bytes);
		} else if (message.type === "hello") {
			this.isGreeted = true;
			const list = hellos.get(this.address) ?? [];
			list.push(message);
			hellos.set(this.address, list);
		} else if (message.type === "take") {
			const list = takes.get(this.address) ?? [];
			list.push(`${message.cols}x${message.rows}`);
			takes.set(this.address, list);
		} else if (message.type === "mark") {
			this.mark = message.mark;
		}
	}
}

const latestOf = (address: string) => sockets.get(address)?.at(-1) as KeptSocket | undefined;
const openedCount = (address: string) => sockets.get(address)?.length ?? 0;
const stateOf = (address: string) =>
	document.querySelector(`[data-hc-terminal="${address}"]`)?.getAttribute("data-hc-terminal-state");
const screenOf = (address: string) => rowsOf(address)?.textContent ?? "";

/** Renders one or more terminals side by side in a stable wrapper so splits keep existing mounts alive. */
function renderMany(items: readonly { readonly address: string; readonly created?: number }[]): void {
	page.render(
		<div>
			{items.map(({ address, created }) =>
				created === undefined ? (
					<div key={address}>
						<TerminalPage
							focus={null}
							path={[]}
							root={null}
							route={{ value: address, inner: [], go: stay, replace: stay }}
						/>
					</div>
				) : (
					<div data-hc-created={created} data-hc-pane={address} key={`${address}:${created}`}>
						<TerminalPage
							focus={null}
							path={[]}
							root={null}
							route={{ value: address, inner: [], go: stay, replace: stay }}
						/>
					</div>
				),
			)}
		</div>,
	);
}

/** Shows one terminal, optionally wrapped in a pane carrying `created`, and waits until live. */
async function show(address: string, options: { readonly created?: number; readonly expectNew?: boolean } = {}) {
	const before = openedCount(address);
	renderMany([{ address, ...(options.created === undefined ? {} : { created: options.created }) }]);
	if (options.expectNew === false) {
		await waitFor(() => assert.equal(stateOf(address), "live"));
		return latestOf(address)!;
	}
	await waitFor(() => assert.equal(openedCount(address), before + 1));
	const socket = latestOf(address)!;
	socket.tell({
		type: "screen",
		screen: 1,
		cols: 80,
		rows: 24,
		...(options.created === undefined ? {} : { created: options.created }),
	});
	await waitFor(() => assert.equal(stateOf(address), "live"));
	return socket;
}

beforeEach(async () => {
	clock = stopClock();
	draft = [];
	startShell = undefined;
	takes = new Map();
	hellos = new Map();
	reports = new Map();
	boxWidth = 800;
	glyph = 0;
	fonts = Object.assign(new window.EventTarget(), { check: () => true, load: async () => {} });
	onAck = undefined;
	leftWhole = true;
	const wasm = await readFile(new URL("../engine/vendor/ghostty/ghostty-vt.wasm", import.meta.url));
	mock.method(globalThis, "fetch", async () => new Response(wasm));
	globalThis.WebSocket = KeptSocket as unknown as typeof WebSocket;
	page = await pageStandIns(
		{
			as: { person: ids.person("anna"), name: "Anna", owner: true },
			serve: [
				{
					serve: (host) =>
						host.serve(
							HcTerminals,
							() => ({
								list: async () => ({ kind: "live", terminals: [] }),
								attach: async ({ address }) => ({ url: `/socket/${address}` }),
								spare: async () => ({ url: "/socket/~spare" }),
								file: async () => null,
								place: () => assert.fail("no file"),
								measured: () => assert.fail("no measuring"),
							}),
							{ admit: () => constant(allow({})) },
						),
				},
			],
			builtIns: ["things"],
			components: [
				componentOf(ToBox, ({ children }) => children({ chat: "t2", put: (text) => draft.push(text) })),
				componentOf(StartShell, (props) => {
					startShell = props;
					return null;
				}),
			],
			facets: [{ name: "tenant.hc-terminal", facet: web }],
		},
		context,
	);
	standInSelection();
	Object.defineProperty(document, "fonts", { configurable: true, value: fonts });
	mock.method(document, "hasFocus", () => true);
	mock.method(Element.prototype, "getBoundingClientRect", function (this: Element) {
		return new DOMRect(0, 0, (this.textContent?.length ?? 0) * glyph, 16);
	});
	boxStyle = document.createElement("style");
	boxStyle.textContent = "div { padding: 0px; line-height: 16px; }";
	document.head.append(boxStyle);
	// Connected uncovered elements have a visible box; detached kept or covered elements have 0, as in a browser.
	widthProp = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientWidth");
	heightProp = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientHeight");
	Object.defineProperty(HTMLElement.prototype, "clientWidth", {
		configurable: true,
		get(this: HTMLElement) {
			return !this.isConnected || this.closest("[data-hc-covered]") !== null ? 0 : boxWidth;
		},
	});
	Object.defineProperty(HTMLElement.prototype, "clientHeight", {
		configurable: true,
		get(this: HTMLElement) {
			return this.isConnected ? 400 : 0;
		},
	});
	window.history.replaceState(null, "", "/-/t1?app=tenant.hc-window.window");
});

afterEach(async () => {
	kept.clear();
	spare.clear();
	onAck = undefined;
	closeSockets();
	boxStyle?.remove();
	boxStyle = undefined;
	await page.close(context);
	mock.restoreAll();
	globalThis.WebSocket = browserSocket;
	if (widthProp !== undefined) Object.defineProperty(HTMLElement.prototype, "clientWidth", widthProp);
	if (heightProp !== undefined) Object.defineProperty(HTMLElement.prototype, "clientHeight", heightProp);
});

// Use a separate address: the page remembers unconfirmed keys across mounts, including after a test.
const seeds = { address: "t41", created: 1000, name: "seeds" };
const garden = { space: "garden", agent: { address: "t2", created: 1001 }, shells: [seeds] };

async function drawerSocket({ address, created }: typeof garden.agent, before?: KeptSocket) {
	const socket = await waitFor(() => {
		const next = latestOf(address);
		assert.ok(next !== before && next?.isGreeted && next.readyState === KeptSocket.OPEN);
		return next;
	});
	socket.tell({ type: "screen", screen: 1, cols: 80, rows: 24, created });
	await waitFor(() => assert.equal(stateOf(address), "live"));
	return socket;
}

const closedDrawer = () => page.screen.findByRole("button", { expanded: false });
const chooseShell = () => page.user.click(page.screen.getByRole("tab", { name: /seeds/ }));

it("leaves a background agent its size and detaches each drawer tab without ending its program", async () => {
	mock.method(document, "hasFocus", () => false);
	page.render(<DrawerView {...garden} />);
	const button = await closedDrawer();
	assert.equal(sockets.size, 0);
	await page.user.click(button);
	const agent = await drawerSocket(garden.agent);
	assert.equal(hellos.get("t2")!.at(-1)!.box, null);
	window.dispatchEvent(new Event("resize"));
	window.dispatchEvent(new Event("focus"));
	assert.equal(takes.has("t2"), false);
	await chooseShell();
	const shell = await drawerSocket(seeds);
	assert.equal(agent.readyState, 3);
	assert.equal(kept.peek("t2"), undefined);
	page.render(<DrawerView space="away" shells={[]} />);
	await closedDrawer();
	assert.equal(shell.readyState, 3);
	page.render(<DrawerView {...garden} />);
	const again = await drawerSocket(garden.agent, agent);
	await page.user.click(page.screen.getByRole("button", { expanded: true }));
	await closedDrawer();
	assert.equal(again.readyState, 3);
	assert.equal(kept.peek("t2"), undefined);
	assert.equal(typed.size, 0);
	assert.equal(takes.has("t2"), false);
	assert.deepEqual(page.errors, []);
});

it("keeps the drawer shell and its keyboard through a handoff", async () => {
	page.render(<DrawerView {...garden} />);
	await page.user.click(await closedDrawer());
	await chooseShell();
	const shell = await drawerSocket(seeds);
	const field = page.screen.getByRole("textbox");
	page.render(<DrawerView {...garden} agent={{ address: "t3", created: 1002 }} />);
	await page.screen.findByRole("tab", { name: /t3/ });
	assert.equal(shell.readyState, 1);
	assert.ok(document.activeElement === field);
	await page.user.keyboard("ls");
	assert.equal(typed.get(seeds.address), "ls");
	assert.deepEqual(page.errors, []);
});

it("gives the drawer keyboard back to the chosen shell after a visit to another browser tab", async () => {
	let shown = "visible";
	mock.getter(document, "visibilityState", () => shown);
	const shell = { ...seeds, address: "t61" };
	page.render(<DrawerView {...garden} shells={[shell]} />);
	await page.user.click(await closedDrawer());
	await drawerSocket(garden.agent);
	assert.ok(document.activeElement === page.screen.getByRole("textbox"));
	await chooseShell();
	const before = await drawerSocket(shell);
	await page.user.keyboard("a");
	assert.equal(typed.get(shell.address), "a");
	shown = "hidden";
	document.dispatchEvent(new Event("visibilitychange"));
	await waitFor(() => assert.equal(before.readyState, 3));
	shown = "visible";
	document.dispatchEvent(new Event("visibilitychange"));
	await drawerSocket(shell, before);
	await page.user.keyboard("b");
	assert.deepEqual([...typed], [[shell.address, "ab"]]);
	assert.deepEqual(page.errors, []);
});

it("gives a new drawer shell the keyboard unless the person went back to the message", async () => {
	const shell = { address: "t62", created: 1002, name: "flowers" };
	page.render(<DrawerView {...garden} />);
	await page.user.click(await closedDrawer());
	await chooseShell();
	await drawerSocket(seeds);
	const add = page.screen.getByRole("button", { name: "New shell" });
	await page.user.click(add);
	assert.ok(startShell);
	assert.deepEqual(startShell.ask, { kind: "shell", ...garden.agent, side: "tab" });
	startShell.onStarted(shell.address);
	page.render(<DrawerView {...garden} shells={[seeds, shell]} />);
	await drawerSocket(shell);
	assert.ok(page.screen.getByRole("tab", { name: /flowers/, selected: true }));
	await page.user.keyboard("ls");

	const next = { address: "t63", created: 1003, name: "herbs" };
	await page.user.click(add);
	const box = document.body.appendChild(document.createElement("input"));
	await page.user.type(box, "water ");
	startShell.onStarted(next.address);
	page.render(<DrawerView {...garden} shells={[seeds, shell, next]} />);
	await drawerSocket(next);
	await page.user.keyboard("basil{Enter}");
	box.remove();
	assert.equal(box.value, "water basil");
	assert.deepEqual([...typed], [[shell.address, "ls"]]);
	assert.deepEqual(page.errors, []);
});

it("adds only the selection of the drawer tab that shows to the message", async () => {
	page.render(<DrawerView {...garden} />);
	await page.user.click(await closedDrawer());
	const add = { name: "Add to message" };
	const select = async (tab: typeof garden.agent, text: string) => {
		const socket = await drawerSocket(tab);
		socket.output(text);
		await waitFor(() => assert.ok(screenOf(tab.address).includes(text)));
		page.screen.getByRole("textbox").dispatchEvent(new Event("selectstart", { bubbles: true, cancelable: true }));
		return page.screen.findByRole("button", add);
	};
	await select(garden.agent, "agent output");
	await chooseShell();
	assert.ok(!page.screen.queryByRole("button", add));
	await page.user.click(await select(seeds, "shell output"));
	assert.deepEqual(draft, ["shell output"]);
	page.render(<DrawerView space={garden.space} shells={[seeds]} />);
	await waitFor(() => assert.ok(!page.screen.queryByRole("tab", { name: /t2/ })));
	assert.ok(!page.screen.queryByRole("button", add), "no message box in an ended project");
	assert.deepEqual(page.errors, []);
});

it("sends keys only to the terminal that shows, never to a kept one", async () => {
	await show("t1");
	await show("t2");
	await page.user.keyboard("abc");
	// Focus on body: a document key listener on a kept terminal must not grab Enter or plain keys.
	(document.activeElement as HTMLElement | null)?.blur();
	await page.user.keyboard("{Enter}d");
	assert.equal(typed.get("t1") ?? "", "", "kept terminal receives no key");
	assert.equal(typed.get("t2"), "abc\rd", "shown terminal receives every key once");
	await show("t1", { expectNew: false });
	assert.equal(openedCount("t1"), 1, "returns to the kept terminal without reattaching");
	await page.user.keyboard("xy");
	assert.equal(typed.get("t1"), "xy");
	assert.equal(typed.get("t2"), "abc\rd");
	assert.deepEqual(page.errors, []);
});

/** Parent that covers its child in `useLayoutEffect`, after the child's own layout effect, as `hc-window` does at half. */
function CoveredPane({ address }: { readonly address: string }) {
	const box = useRef<HTMLDivElement>(null);
	useLayoutEffect(() => {
		const element = box.current;
		element?.setAttribute("data-hc-covered", "");
		return () => element?.removeAttribute("data-hc-covered");
	}, []);
	return (
		<div ref={box}>
			<div data-hc-pane={address}>
				<TerminalPage
					focus={null}
					path={[]}
					root={null}
					route={{ value: address, inner: [], go: stay, replace: stay }}
				/>
			</div>
		</div>
	);
}

it("claims no size while kept or covered, and takes its size once when shown again", async () => {
	const boxOf = (address: string) => {
		const box = hellos.get(address)?.at(-1)?.box;
		assert.ok(box != null, `fresh hello box for ${address}`);
		return `${box.cols}x${box.rows}`;
	};
	const t1 = await show("t1");
	const fullBox = boxOf("t1");
	await show("t2");
	takes.set("t1", []);
	// Recent user activity on the page, another viewer resizing kept t1, and window focus must not claim size for kept t1.
	mock.timers.enable({ apis: ["setTimeout"] });
	try {
		window.dispatchEvent(new Event("pointerdown"));
		t1.tell({ type: "size", cols: 40, rows: 12 });
		window.dispatchEvent(new Event("focus"));
		// Longer than OutputPump's hidden tick (200 ms) plus SizeClaim's take-back settle wait (400 ms).
		mock.timers.tick(800);
		assert.deepEqual(takes.get("t1"), [], "kept terminal never takes size while hidden");
	} finally {
		mock.timers.reset();
	}
	await show("t1", { expectNew: false });
	assert.deepEqual(takes.get("t1"), [fullBox], "takes its size once when shown again");

	// Switching away and back right away with unchanged dimensions still claims size once (also under StrictMode replay).
	await show("t2", { expectNew: false });
	takes.set("t1", []);
	await show("t1", { expectNew: false });
	assert.deepEqual(takes.get("t1"), [fullBox], "rapid same-size return claims size once");

	// A divider drag changes the box width while t1 is hidden: no take while hidden, one take at the new size on return.
	await show("t2", { expectNew: false });
	takes.set("t1", []);
	boxWidth = 640;
	mock.timers.enable({ apis: ["setTimeout"] });
	try {
		window.dispatchEvent(new Event("pointerdown"));
		window.dispatchEvent(new Event("resize"));
		mock.timers.tick(250);
		assert.deepEqual(takes.get("t1"), [], "kept terminal takes no size when width changes while hidden");
	} finally {
		mock.timers.reset();
	}
	await show("t1", { expectNew: false });
	await show("t4");
	const narrowBox = boxOf("t4");
	assert.notEqual(narrowBox, fullBox);
	assert.deepEqual(takes.get("t1"), [narrowBox], "takes the new width once when shown again");

	// Returning to kept t1 or freshly attaching t3 under a pane covered in parent `useLayoutEffect` claims no size.
	await show("t2", { expectNew: false });
	takes.set("t1", []);
	page.render(<CoveredPane address="t1" key="t1" />);
	await waitFor(() => assert.equal(stateOf("t1"), "live"));
	assert.deepEqual(takes.get("t1"), [], "covered kept terminal claims no size");
	page.render(<CoveredPane address="t3" key="t3" />);
	await waitFor(() => assert.equal(openedCount("t3"), 1));
	latestOf("t3")!.tell({ type: "screen", screen: 1, cols: 80, rows: 24 });
	await waitFor(() => assert.equal(stateOf("t3"), "live"));
	assert.equal(hellos.get("t3")?.at(-1)?.box, null, "covered fresh terminal sends no box on hello");
	assert.deepEqual(takes.get("t3") ?? [], [], "covered fresh terminal claims no size");
	assert.deepEqual(page.errors, []);
});

it("shows live output on return and refuses input on disconnect, end, refusal, or a new start at the same address", async () => {
	parseSlowly(10);
	// Heavy queued output on a fresh attach must also finish before `live` is exposed.
	renderMany([{ address: "t1", created: 1000 }]);
	await waitFor(() => assert.equal(openedCount("t1"), 1));
	const t1 = latestOf("t1")!;
	t1.tell({ type: "screen", screen: 1, cols: 240, rows: 80, created: 1000 });
	t1.output(`${"\x1b[1;1H\x1b[L".repeat(28_000)}\x1b[2J\x1b[HFRESH`);
	await waitFor(() => assert.equal(stateOf("t1"), "live"));
	const initial = rowsOf("t1");
	assert.ok(initial?.textContent?.includes("FRESH"), "heavy initial output is drawn before live is exposed");

	await show("t2", { created: 1001 });
	// Heavy queued output (over one frame's parse budget) must drain completely before return exposes `live`.
	t1.output(`${"\x1b[1;1H\x1b[L".repeat(28_000)}\x1b[2J\x1b[HNEWEST`);
	renderMany([{ address: "t1", created: 1000 }]);
	await waitFor(() => assert.equal(stateOf("t1"), "live"));
	const screen = rowsOf("t1");
	assert.ok(screen?.textContent?.includes("NEWEST"), "heavy queued output is drawn before live is exposed");

	// A replacement screen arriving after `lost` before the pane updates `data-hc-created` must end as gone and take no key.
	const field = document.querySelector<HTMLTextAreaElement>('[data-hc-terminal="t1"] textarea')!;
	field.focus();
	t1.tell({ type: "lost", why: "ended", isWhole: true });
	await waitFor(() => assert.equal(stateOf("t1"), "link-lost"));
	t1.tell({ type: "screen", screen: 2, cols: 80, rows: 24, created: 2000 });
	await waitFor(() => assert.notEqual(stateOf("t1"), "link-lost"));
	assert.equal(stateOf("t1"), "gone", "replacement screen under old pane start ends as gone");
	await page.user.keyboard("abc{Enter}");
	assert.equal(typed.get("t1") ?? "", "", "replacement screen under old pane start takes no key");

	// Replaced terminal at the same address (`created` changed from 1000 to 2000): must not reuse kept t1.
	await show("t2", { created: 1001, expectNew: false });
	const t1First = await show("t1", { created: 1000, expectNew: true });
	await show("t2", { created: 1001, expectNew: false });
	await show("t1", { created: 2000, expectNew: true });
	assert.equal(t1First.readyState, 3, "old terminal at same address was stopped");

	// Ended, lost, and refused while kept (including after unpark/repark): each drops immediately and reattaches fresh.
	for (const [label, breakSocket] of [
		["ended", (socket: KeptSocket) => socket.tell({ type: "ended", exitCode: 0 })],
		["lost", (socket: KeptSocket) => socket.tell({ type: "lost", why: "ended", isWhole: true })],
		["refused", (socket: KeptSocket) => socket.close(CLOSE_FORBIDDEN)],
	] as const) {
		const current = latestOf("t1")!;
		await show("t2", { created: 1001, expectNew: false });
		await show("t1", { created: 2000, expectNew: false });
		await show("t2", { created: 1001, expectNew: false });
		breakSocket(current);
		await waitFor(() => assert.equal(current.readyState, 3, `kept terminal closed on ${label}`));
		await show("t1", { created: 2000, expectNew: true });
	}
	assert.deepEqual(page.errors, []);
});

/** Each piece of output takes `ms` of the page's clock from now on: a long one then needs more than one frame. */
function parseSlowly(ms: number) {
	const feed = Osc52Parser.prototype.feed;
	const slow = function (this: Osc52Parser, ...args: Parameters<typeof feed>) {
		clock.mono += ms;
		feed.apply(this, args);
	};
	return mock.method(Osc52Parser.prototype, "feed", slow);
}

it("does not hold back keys under constant output behind the initial mark", async () => {
	parseSlowly(10);
	const initial = "\x1b[H\x1b[L".repeat(43_000);
	let acked = 0;
	let refill = true;
	onAck = (socket, bytes) => {
		if (!refill || socket.address !== "t1") return;
		acked += bytes;
		queueMicrotask(() => {
			if (refill && socket.readyState === 1) socket.output("\x1b[H\x1b[L".repeat(Math.floor(bytes / 6)));
		});
	};
	renderMany([{ address: "t1" }]);
	await waitFor(() => assert.equal(openedCount("t1"), 1));
	const t1 = latestOf("t1")!;
	t1.tell({ type: "screen", screen: 1, cols: 320, rows: 100, created: 1000 });
	t1.output(initial);
	await waitFor(() => assert.ok(acked >= initial.length), { timeout: 10_000 });
	await waitFor(
		() => assert.equal(stateOf("t1"), "live", "constant output behind the snapshot mark does not hold back live"),
		{ timeout: 10_000 },
	);
	await page.user.keyboard("{Control>}c{/Control}");
	refill = false;
	onAck = undefined;
	assert.equal(typed.get("t1"), "\x03", "Ctrl+C reaches the terminal under constant output");
	assert.ok(document.querySelector("[data-hc-terminal-cut-off]") === null, "not cut off");
	assert.deepEqual(page.errors, []);
});

it("takes no key before the mark on a slow full queue return, and then all", async () => {
	parseSlowly(10);
	const t1 = await show("t1");
	await show("t2");
	typed.set("t1", "");
	for (let i = 0; i < 400; i++) t1.tell({ type: "size", cols: 200 + (i % 2), rows: 80 });
	t1.tell({ type: "size", cols: 240, rows: 80 });
	t1.output(`${"\x1b[999L".repeat(43_000)}\x1b[2J\x1b[HNEWEST`);
	renderMany([{ address: "t1" }]);
	await waitFor(() => assert.ok(rowsOf("t1") !== undefined));
	assert.equal(stateOf("t1"), "connecting", "slow return shows as connecting until its mark passes");
	assert.equal(rowsOf("t1")?.textContent?.includes("NEWEST"), false);
	await page.user.keyboard("e");
	assert.equal(typed.get("t1"), "", "slow return takes no key before the mark");
	await waitFor(() => assert.equal(stateOf("t1"), "live"));
	assert.equal(openedCount("t1"), 1, "slow return finishes on the kept socket");
	assert.ok(rowsOf("t1")?.textContent?.includes("NEWEST"));
	await page.user.click(document.querySelector<HTMLTextAreaElement>('[data-hc-terminal="t1"] textarea')!);
	await page.user.keyboard("ok");
	assert.equal(typed.get("t1"), "ok");

	// A clean slow return (no premature key) becomes live at the mark and immediately takes all typed keys.
	await show("t2", { expectNew: false });
	typed.set("t1", "");
	t1.output(`${"\x1b[999L".repeat(43_000)}\x1b[2J\x1b[HREADY`);
	renderMany([{ address: "t1" }]);
	await waitFor(() => assert.ok(rowsOf("t1") !== undefined));
	assert.equal(stateOf("t1"), "connecting");
	await waitFor(() => assert.equal(stateOf("t1"), "live"));
	assert.ok(rowsOf("t1")?.textContent?.includes("READY"));
	await page.user.keyboard("all{Enter}");
	assert.equal(typed.get("t1"), "all\r", "takes all keys once the mark passes");
	assert.deepEqual(page.errors, []);
});

// Addresses of their own: input that an earlier case left unproven cuts an address off for the whole page.

/** The terminal as `hc-window` takes it for one that gets the text typed before it was there. */
const isTaking = () =>
	document.querySelector('[data-hc-terminal="t21"][data-hc-terminal-state="live"]:not([data-hc-terminal-cut-off])') !==
	null;

const pressEnter = () =>
	document
		.querySelector('[data-hc-terminal="t21"] textarea')!
		.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true, cancelable: true }));

it("is marked as taking keys exactly while it does: after a lost key and for a replaced terminal never", async () => {
	/** Types as soon as the marks say so, as `hc-window` does with early text. */
	let early = true;
	const observer = new MutationObserver(() => {
		if (!early || !isTaking()) return;
		early = false;
		pressEnter();
	});
	observer.observe(document, { subtree: true, attributes: true, childList: true });
	try {
		renderMany([{ address: "t21", created: 1000 }]);
		await waitFor(() => assert.equal(openedCount("t21"), 1));
		const t21 = latestOf("t21")!;
		const screen = (number: number, created: number) =>
			t21.tell({ type: "screen", screen: number, cols: 80, rows: 24, created });
		screen(1, 1000);
		await waitFor(() => assert.equal(stateOf("t21"), "live"));
		await waitFor(() => assert.equal(typed.get("t21"), "\r", "early text goes in with the first mark"));

		// The marks are asked in the same task as each change: a frame can come before React draws again.
		t21.tell({ type: "lost", why: "silent", isWhole: true });
		assert.ok(!isTaking(), "a lost link takes no key");
		assert.equal(stateOf("t21"), "link-lost");
		pressEnter();
		assert.ok(
			document.querySelector('[data-hc-terminal="t21"][data-hc-terminal-cut-off]') !== null,
			"a key got lost",
		);
		early = true;
		screen(2, 1000);
		await waitFor(() => assert.equal(stateOf("t21"), "live"));
		assert.ok(early, "live again, but never marked as taking keys");
		assert.equal(typed.get("t21"), "\r");

		await page.user.click(document.querySelector('[data-hc-terminal="t21"] textarea')!);
		await waitFor(() => assert.equal(typed.get("t21"), "\r\r", "the choice of the person gives the keys back"));

		// Another terminal took the address while the pane still expects the first one.
		t21.tell({ type: "lost", why: "ended", isWhole: true });
		early = true;
		screen(3, 2000);
		assert.equal(stateOf("t21"), "gone");
		await new Promise(requestAnimationFrame);
		assert.ok(early, "a replaced terminal is never marked as taking keys");
		assert.equal(typed.get("t21"), "\r\r");
		// A kept terminal that was replaced: the pane expects the new one.
		await show("t21", { created: 2000 });
		await page.user.click(document.querySelector('[data-hc-terminal="t21"] textarea')!);
		assert.ok(isTaking());
		await show("t22", { created: 1001 });
		early = true;
		renderMany([{ address: "t21", created: 3000 }]);
		assert.notEqual(stateOf("t21"), "live");
		await waitFor(() => assert.equal(latestOf("t21")!.readyState, 1));
		assert.ok(early, "a kept screen of an earlier terminal is never marked as taking keys");
	} finally {
		observer.disconnect();
	}
	assert.deepEqual(page.errors, []);
});

it("gives early text to no terminal after a leave that lost input, until the person chooses", async () => {
	let shown = "visible";
	mock.getter(document, "visibilityState", () => shown);
	const turn = (to: string) => {
		shown = to;
		document.dispatchEvent(new Event("visibilitychange"));
	};
	leftWhole = false;
	const left = await show("t21");
	await page.user.click(document.querySelector('[data-hc-terminal="t21"] textarea')!);
	await page.user.keyboard("echo ");
	assert.deepEqual([...typed], [["t21", "echo "]]);
	// As `hc-window` hands over early text: it looks in each frame.
	let waits = true;
	const look = () => {
		if (!waits) return;
		if (isTaking()) {
			waits = false;
			pressEnter();
		} else requestAnimationFrame(look);
	};
	turn("hidden");
	await waitFor(() => assert.equal(left.readyState, 3));
	requestAnimationFrame(look);
	try {
		turn("visible");
		await waitFor(() => assert.equal(openedCount("t21"), 2));
		latestOf("t21")!.tell({ type: "screen", screen: 1, cols: 80, rows: 24 });
		await waitFor(() => assert.equal(stateOf("t21"), "live"));
		for (let frame = 0; frame < 3; frame++) await new Promise(requestAnimationFrame);
		assert.deepEqual([...typed], [["t21", "echo "]], "nothing goes to any terminal");
		await page.user.click(document.querySelector('[data-hc-terminal="t21"] textarea')!);
		await waitFor(() => assert.deepEqual([...typed], [["t21", "echo \r"]], "the choice gives the keys back"));
	} finally {
		waits = false;
	}
	assert.deepEqual(page.errors, []);
});

/**
 * The page's own font is on its way until `arrive`. The limit of the wait, the page's only timer of 1 s here, never
 * ends. No mock on top of the one of `stopClock`: `mock.restoreAll` puts the real timer back in place of both.
 */
function fontOnItsWay() {
	const { promise, resolve } = Promise.withResolvers<void>();
	const { setTimeout } = globalThis;
	globalThis.setTimeout = ((run: (...args: unknown[]) => void, ms?: number, ...args: unknown[]) =>
		setTimeout(run, ms === 1_000 ? 600_000 : ms, ...args)) as typeof setTimeout;
	fonts.check = () => false;
	fonts.load = () => promise;
	return {
		arrive: () => {
			fonts.check = () => true;
			resolve();
		},
	};
}

/** Returns to the kept terminal `address`, which has more output waiting than it parses at once. Ends when it is live. */
async function returnSlowly(address: string) {
	const work = parseSlowly(60);
	renderMany([{ address }]);
	await waitFor(() => assert.equal(stateOf(address), "connecting"));
	await waitFor(() => assert.equal(stateOf(address), "live"));
	work.mock.restore();
}

/** Output of a few pieces, without anything to see. */
const SOME_OUTPUT = "\x1b[0m".repeat(4_000);

it("connects before its font is there, and takes its size only in the font and text size that show", async () => {
	const root = document.documentElement;
	const font = fontOnItsWay();
	glyph = 10;
	const t21 = await show("t21");
	assert.equal(hellos.get("t21")?.at(-1)?.box, null, "no size in cells of another font");
	// Away and back does not end the wait: at once, and behind more output than is parsed at once.
	await show("t23");
	await show("t21", { expectNew: false });
	await show("t23", { expectNew: false });
	t21.output(SOME_OUTPUT);
	await returnSlowly("t21");
	assert.deepEqual([...takes], [], "no size before the font is there");
	const sizes = async (expected: string[], what: string) => {
		await waitFor(() => assert.deepEqual(takes.get("t21"), expected, what));
		takes.set("t21", []);
	};
	glyph = 8;
	font.arrive();
	await sizes(["100x25"], "one time, when the font is there");
	assert.deepEqual([...takes.keys()], ["t21"], "none for a terminal that is hidden when the font comes");
	await show("t23", { expectNew: false });
	assert.deepEqual(takes.get("t23"), ["100x25"], "its size when it shows again");
	await show("t21", { expectNew: false });
	await sizes(["100x25"], "back again");
	t21.tell({ type: "size", cols: 100, rows: 25 });
	glyph = 5;
	fonts.dispatchEvent(new Event("loadingdone"));
	await sizes(["160x25"], "a font that comes late");
	try {
		glyph = 10;
		root.style.fontSize = "125%";
		await sizes(["80x25"], "a new text size");
		await show("t22");
		glyph = 16;
		root.style.fontSize = "200%";
		await show("t21", { expectNew: false });
		assert.equal(takes.get("t21")?.at(-1), "50x25", "a text size that changed while it was hidden");
	} finally {
		root.style.removeProperty("font-size");
	}
	assert.deepEqual(page.errors, []);
});

it("reports a size to a program only for a screen that it checked, never to another terminal at the address", async () => {
	glyph = 10;
	const first = await show("t31", { created: 10 });
	first.output("\x1b[?2048h");
	await waitFor(() => assert.deepEqual(reports.get(first), ["1: 24;80;384;800t"]));
	/** The link drops, and the page is on a new one whose screen is still on the way as the text size changes. */
	const relinked = async (width: number) => {
		const last = latestOf("t31")!;
		last.close();
		await waitFor(() => assert.ok(latestOf("t31") !== last && latestOf("t31")!.isGreeted), { timeout: 10_000 });
		const next = latestOf("t31")!;
		glyph = width;
		fonts.dispatchEvent(new Event("loadingdone"));
		assert.equal(reports.get(next), undefined, "nothing before its screen");
		return next;
	};
	const same = await relinked(9);
	same.tell({ type: "screen", screen: 1, cols: 80, rows: 24, created: 10 });
	same.output("\x1b[?2048h");
	await waitFor(() => assert.equal(stateOf("t31"), "live"));
	await waitFor(() =>
		assert.deepEqual(reports.get(same), ["1: 24;80;384;720t"], "the same terminal gets the new size"),
	);
	const other = await relinked(8);
	other.tell({ type: "screen", screen: 1, cols: 80, rows: 24, created: 11 });
	assert.equal(stateOf("t31"), "gone");
	assert.equal(reports.get(other), undefined, "nothing after it");
	assert.deepEqual(page.errors, []);
});

it("reports a size to a program one time after a slow return, and never the one of an old font", async () => {
	const font = fontOnItsWay();
	glyph = 10;
	const t41 = await show("t41");
	await show("t42");
	glyph = 8;
	font.arrive();
	await waitFor(() => assert.deepEqual(takes.get("t42"), ["100x25"]));
	t41.tell({ type: "size", cols: 90, rows: 30 });
	t41.output(`\x1b[?2048h${SOME_OUTPUT}`);
	await returnSlowly("t41");
	assert.deepEqual(reports.get(t41), ["1: 30;90;480;720t"]);

	// Another text size while it was hidden, and a return below another view: it is measured only when it shows.
	await show("t42", { expectNew: false });
	glyph = 5;
	fonts.dispatchEvent(new Event("loadingdone"));
	page.render(<CoveredPane address="t41" key="t41" />);
	await waitFor(() => assert.equal(stateOf("t41"), "live"));
	t41.tell({ type: "size", cols: 70, rows: 20 });
	t41.output(`${SOME_OUTPUT}DRAWN`);
	await waitFor(() => assert.ok(screenOf("t41").includes("DRAWN")));
	assert.equal(reports.get(t41)?.length, 1, "nothing while it is covered");
	await show("t42", { expectNew: false });
	await show("t41", { expectNew: false });
	assert.deepEqual(reports.get(t41)?.slice(1), ["1: 20;70;320;350t"]);
	assert.deepEqual(page.errors, []);
});

it("reports the size to the next program that asks, also when the last one ended while the terminal was covered", async () => {
	glyph = 10;
	const t51 = await show("t51");
	const pane = document.querySelector('[data-hc-terminal="t51"]')!;
	/** Another view comes over the terminal or goes away: jsdom tells no new box, so a font makes the page measure it. */
	const cover = (isCovered: boolean) => {
		pane.toggleAttribute("data-hc-covered", isCovered);
		fonts.dispatchEvent(new Event("loadingdone"));
	};
	const report = "1: 24;80;384;800t";
	t51.output("\x1b[?2048h");
	await waitFor(() => assert.deepEqual(reports.get(t51), [report]));
	cover(true);
	t51.output("\x1b[?2048lENDED");
	await waitFor(() => assert.ok(screenOf("t51").includes("ENDED")));
	t51.output("\x1b[?2048hNEXT");
	await waitFor(() => assert.ok(screenOf("t51").includes("NEXT")));
	assert.deepEqual(reports.get(t51), [report], "nothing while it is covered");
	cover(false);
	assert.deepEqual(reports.get(t51), [report, report]);
	assert.deepEqual(page.errors, []);
});

it("takes the new colours when they change, also when only torch-light changed them", async () => {
	const root = document.documentElement;
	const background = () =>
		document
			.querySelector<HTMLElement>('[data-hc-terminal="t21"] [data-hc-terminal-screen]')!
			.parentElement!.style.getPropertyValue("--term-bg");
	const paint = (color: string) => root.style.setProperty("--semantic-color-background-canvas", color);
	try {
		paint("rgb(0, 0, 0)");
		await show("t21");
		assert.equal(background(), "#000000");
		paint("rgb(255, 255, 255)");
		root.setAttribute("data-torch-light", "");
		await waitFor(() => assert.equal(background(), "#ffffff"));
		await show("t22");
		paint("rgb(0, 0, 0)");
		root.removeAttribute("data-torch-light");
		await show("t21", { expectNew: false });
		assert.equal(background(), "#000000", "also a kept one that was hidden meanwhile");
	} finally {
		root.removeAttribute("data-torch-light");
		root.style.removeProperty("--semantic-color-background-canvas");
	}
	assert.deepEqual(page.errors, []);
});

/** Renders one `TerminalView` without remounting on address change, so StrictMode does not replay return effects. */
function SingleTerminal({ address }: { readonly address: string }) {
	const hold = useTerminals();
	return hold.kind === "ready" ? <TerminalView address={address} terminals={hold.held.plain} /> : null;
}

it("connects anew when a link dies during return, and keeps an unknown attach start alive", async () => {
	const showSingle = (address: string) => page.render(<SingleTerminal address={address} />);
	showSingle("t3");
	await waitFor(() => assert.equal(openedCount("t3"), 1));
	const t3First = latestOf("t3")!;
	t3First.tell({ type: "screen", screen: 1, cols: 80, rows: 24 });
	await waitFor(() => assert.equal(stateOf("t3"), "live"));
	showSingle("t4");
	await waitFor(() => assert.equal(openedCount("t4"), 1));
	latestOf("t4")!.tell({ type: "screen", screen: 1, cols: 80, rows: 24 });
	await waitFor(() => assert.equal(stateOf("t4"), "live"));
	t3First.output("x".repeat(70_000));
	onAck = (socket) => {
		if (socket === t3First) clock.mono += 4_000;
	};
	showSingle("t3");
	await waitFor(() => assert.ok(document.querySelector('[data-hc-terminal="t3"] [data-hc-terminal-screen]') !== null));
	assert.equal(stateOf("t3"), "connecting", "expired return does not publish stale live state");
	assert.equal(t3First.readyState, 3, "expired kept session is stopped");
	await waitFor(() => assert.equal(openedCount("t3"), 2));
	latestOf("t3")!.tell({ type: "screen", screen: 1, cols: 80, rows: 24 });
	await waitFor(() => assert.equal(stateOf("t3"), "live"));
	await page.user.keyboard("fresh");
	assert.equal(typed.get("t3"), "fresh");

	// A core that gives created_ms in the pane list but omits it at attach must not end the pane as gone,
	// yet after a lost link an unknown start asks for a new choice before keys go out.
	renderMany([{ address: "t5", created: 1000 }]);
	await waitFor(() => assert.equal(openedCount("t5"), 1));
	const t5 = latestOf("t5")!;
	t5.tell({ type: "screen", screen: 1, cols: 80, rows: 24 });
	await waitFor(() => assert.equal(stateOf("t5"), "live"));
	document.querySelector<HTMLTextAreaElement>('[data-hc-terminal="t5"] textarea')!.focus();
	await page.user.keyboard("hi");
	assert.equal(typed.get("t5"), "hi");
	for (let step = 0; step < 30; step++) {
		clock.mono += 2_000;
		t5.tell({ type: "beat", at: 1, isWhole: true });
	}
	t5.tell({ type: "lost", why: "ended", isWhole: true });
	await waitFor(() => assert.equal(stateOf("t5"), "link-lost"));
	assert.ok(document.querySelector('[data-hc-terminal="t5"][data-hc-terminal-cut-off]') === null, "not cut off");
	t5.tell({ type: "screen", screen: 2, cols: 80, rows: 24 });
	await waitFor(() => assert.equal(stateOf("t5"), "live"));
	assert.ok(document.querySelector('[data-hc-terminal="t5"][data-hc-terminal-cut-off]') !== null);
	await page.user.keyboard("for-old{Enter}");
	assert.equal(typed.get("t5"), "hi", "unknown start after a lost link takes no key before a new choice");
	await page.user.click(document.querySelector<HTMLTextAreaElement>('[data-hc-terminal="t5"] textarea')!);
	await page.user.keyboard("ok");
	assert.equal(typed.get("t5"), "hiok");
	assert.deepEqual(page.errors, []);
});

it("asks for input proof when the tab hides during a slow kept return", async () => {
	parseSlowly(10);
	let shown = "visible";
	mock.getter(document, "visibilityState", () => shown);
	leftWhole = false;
	const ret = await show("t13");
	await page.user.keyboard("echo ");
	assert.equal(typed.get("t13"), "echo ");
	clearInterval(ret.beats);
	ret.tell({ type: "beat", at: 1, isWhole: false });
	await show("t14");
	ret.tell({ type: "size", cols: 320, rows: 100 });
	ret.output("\x1b[999L".repeat(43_000));
	renderMany([{ address: "t13" }]);
	await waitFor(() => assert.equal(stateOf("t13"), "connecting"));
	shown = "hidden";
	document.dispatchEvent(new Event("visibilitychange"));
	await waitFor(() => assert.equal(ret.readyState, 3));
	shown = "visible";
	document.dispatchEvent(new Event("visibilitychange"));
	await waitFor(() => assert.equal(openedCount("t13"), 2));
	latestOf("t13")!.tell({ type: "screen", screen: 1, cols: 80, rows: 24 });
	await waitFor(() => assert.equal(stateOf("t13"), "live"));
	typed.set("t13", "");
	assert.ok(document.querySelector('[data-hc-terminal="t13"][data-hc-terminal-cut-off]') !== null);
	await page.user.keyboard("date{Enter}");
	assert.equal(typed.get("t13"), "", "unproven key before tab hide during return blocks input on reconnect");
	assert.deepEqual(page.errors, []);
});

it("keeps at most 10 LRU without counting shown splits, and ends all on leaving the page", async () => {
	for (let i = 1; i <= MAX_KEPT + 1; i++) await show(`t${i}`);
	// t1..t10 are kept; t11 is shown. Opening t12 beside t11 (a split) must not evict t1.
	renderMany([{ address: "t11" }, { address: "t12" }]);
	await waitFor(() => assert.equal(openedCount("t12"), 1));
	latestOf("t12")!.tell({ type: "screen", screen: 1, cols: 80, rows: 24 });
	await waitFor(() => assert.equal(stateOf("t12"), "live"));
	assert.equal(latestOf("t1")!.readyState, 1, "t1 stays alive while split shows");

	// Returning to the oldest kept terminal (t1) reuses it before trimming, evicting t2 and keeping t3..t12 (10 kept).
	await show("t1", { expectNew: false });
	assert.equal(openedCount("t1"), 1, "oldest kept terminal reused without reattaching");
	await waitFor(() => assert.equal(latestOf("t2")!.readyState, 3, "oldest unused terminal evicted first"));
	assert.equal(latestOf("t3")!.readyState, 1, "10th kept terminal stays alive");

	// Leaving the page for another app ends all kept terminals and does not park the unmounting one.
	const openSockets = [1, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((i) => latestOf(`t${i}`)!);
	window.history.pushState(null, "", "/?app=tenant.todos.todos");
	window.dispatchEvent(new PopStateEvent("popstate"));
	page.render(<div />);
	for (const socket of openSockets) {
		await waitFor(() => assert.equal(socket.readyState, 3));
	}
	assert.deepEqual(page.errors, []);
});

it("empties the local guess layer before hiding a kept terminal and quarantines in-flight keys on return", async () => {
	const box = (text: string) =>
		`\x1b[?25l\x1b[2J\x1b[3;1H${"─".repeat(80)}\x1b[4;1H> ${text}\x1b[7m \x1b[0m\x1b[5;1H${"─".repeat(80)}`;
	const s1 = await show("t20", { expectNew: true });
	// The terminal follows the size that the page took: only then typed letters show at once.
	const [cols, rows] = takes.get("t20")!.at(-1)!.split("x").map(Number);
	s1.tell({ type: "size", cols: cols!, rows: rows! });
	s1.output("sized");
	await waitFor(() => assert.ok(screenOf("t20").includes("sized")));
	s1.tell({ type: "status", app: "pi", blocked: false });
	s1.output(box(""));
	s1.tell({ type: "marked", mark: s1.mark });
	s1.output("\x1b[20;1Hmarked");
	await waitFor(() => assert.ok(screenOf("t20").includes("marked")));
	const field1 = document.querySelector<HTMLTextAreaElement>('[data-hc-terminal="t20"] textarea')!;
	await page.user.click(field1);
	await page.user.keyboard("a");
	clock.mono += 80;
	s1.output(box("a"));
	await waitFor(() => assert.ok(screenOf("t20").includes("> a")));
	await page.user.keyboard("b");
	const guessLayer = guessLayerOf("t20")!;
	assert.equal(guessLayer.hidden, false);
	assert.equal(guessLayer.textContent, "b");

	// Switching away hides t20: its guess layer must already be empty while parked.
	await show("t21", { expectNew: true });
	assert.equal(guessLayer.hidden, true);
	assert.equal(guessLayer.textContent, "");

	// Returning to t20 keeps the guess layer empty and quarantines delayed echo of the pre-hide key (N3).
	await show("t20", { expectNew: false });
	const returnedLayer = guessLayerOf("t20")!;
	assert.equal(returnedLayer.hidden, true);
	assert.equal(returnedLayer.textContent, "");
	const returnedField = document.querySelector<HTMLTextAreaElement>('[data-hc-terminal="t20"] textarea')!;
	await page.user.click(returnedField);
	clock.mono += 20;
	await page.user.keyboard("b7");
	clock.mono += 70;
	s1.output(box("ab"));
	await waitFor(() => assert.ok(screenOf("t20").includes("> ab")));
	assert.equal(returnedLayer.hidden, true);
	assert.equal(returnedLayer.textContent, "");

	// Control: behind the answered mark, new echoes prove the line again.
	s1.tell({ type: "marked", mark: s1.mark });
	s1.output(`${box("ab")}\x1b[20;1Hmarked`);
	await waitFor(() => assert.ok(screenOf("t20").includes("marked")));
	s1.output(box("abb"));
	await waitFor(() => assert.ok(screenOf("t20").includes("> abb")));
	s1.output(box("abb7"));
	await waitFor(() => assert.ok(screenOf("t20").includes("> abb7")));
	await page.user.keyboard("c");
	assert.equal(returnedLayer.textContent, "c");
	assert.deepEqual(page.errors, []);
});
