// Where typed keys go in the window, with a stand-in for the page of `tenant.hc-terminal`.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import {
	allow,
	constant,
	BACKGROUND_CONTEXT as context,
	defineFacet,
	type EpochMs,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, standInValue } from "@earendil-works/pi-roam/v1/testing/page";
import {
	type AppProps,
	appView,
	Components,
	ConfirmSheet,
	componentOf,
	InputRow,
	plugin,
	RowSheet,
	TerminalIcon,
	useComponent,
} from "@earendil-works/pi-roam/v1/web";
import { fireEvent, waitFor } from "@testing-library/dom";
import { type ComponentProps, useEffect, useInsertionEffect, useRef, useState } from "react";
import { followCore } from "../follow.ts";
import { windowPath, windowRoute } from "../hold.ts";
import { Layouts } from "../layouts.ts";
import { messages } from "../messages.ts";
import { type Arranged, HcWindow, type Live, type Order, type Overview } from "../own.ts";
import { StartDialog } from "../start-dialog.ts";
import web from "../web.tsx";
import { WindowView } from "../window-view.tsx";
import { standInCore } from "./stand-in-core.ts";
import { connecting, home, terminal, terminals, typed } from "./stand-in-terminal.tsx";

type DialogProps = ComponentProps<typeof StartDialog>;

/** What the window asked that dialog for. */
const asked: DialogProps["ask"][] = [];

/** `ended`: the person's answer ended the terminal. */
type DialogStep = "awaited" | "open" | "sending" | "closed" | "ended";

/** Answers the last shell that the window asked for. */
let shellIs: DialogProps["onStarted"];

/** Moves the stand-in for the dialog of `tenant.hc-start` on. */
let dialogTo: (step: DialogStep) => void;

/**
 * That dialog, as far as the keyboard goes: it comes late, and its button is disabled while a press is out. Like the
 * real question it calls `onClose` also when it is taken away.
 */
function StandInDialog({ ask, onStarted, onEnded, onClose }: DialogProps) {
	const noted = useRef(false);
	useEffect(() => {
		// The test's page replays a mount.
		if (!noted.current) asked.push(ask);
		noted.current = true;
	}, [ask]);
	const [step, setStep] = useState<DialogStep>("awaited");
	const button = useRef<HTMLButtonElement>(null);
	if (ask.kind === "shell") shellIs = onStarted;
	else dialogTo = setStep;
	useEffect(() => {
		if (step === "open") button.current!.focus();
		// A browser takes the focus from a button that gets disabled; the test's document does not.
		if (step === "sending") button.current!.blur();
		if (step === "ended" && "address" in ask) onEnded([ask.address]);
		if (step === "ended" || step === "closed") onClose();
	});
	const close = useRef(onClose);
	// Not a plain effect: one is also undone when a mount is replayed.
	useInsertionEffect(() => () => queueMicrotask(() => close.current()), []);
	return step === "awaited" ? null : (
		<button disabled={step === "sending"} ref={button} type="button">
			answer
		</button>
	);
}

/** Whether the window's dialogs are the shared question of Pi Roam, which gives the focus back by itself. */
let asksWithSheet = false;

function Asks(props: DialogProps) {
	const Question = useComponent(ConfirmSheet);
	if (!asksWithSheet || Question === undefined) return <StandInDialog {...props} />;
	return <Question act="answer" onClose={props.onClose} onConfirm={async () => {}} text="" title="question" />;
}

const dialogs = defineFacet((_host, self) => {
	self.contribute(Components, [componentOf(StartDialog, Asks)]);
});

/** Shows the message field of the chat, which comes when the chat was read. */
let showField: () => void;

/** The page of `tenant.hc-chat`, as far as the keyboard goes. */
function StandInChat({ route }: AppProps<string | undefined>) {
	const [isRead, setIsRead] = useState(false);
	showField = () => setIsRead(true);
	return isRead ? <textarea aria-label={`message to ${route.value}`} data-hc-message="" /> : <p>reading</p>;
}

const chats = defineFacet((_host, self) => {
	appView(self, {
		id: plugin("tenant.hc-chat").app("chat"),
		title: messages.message("title"),
		icon: TerminalIcon,
		component: StandInChat,
		route: windowRoute,
		listed: false,
	});
});

/** Goes to an address, as Back does. */
let goTo: (address: string) => Promise<unknown>;

/** Mounts the window anew, as Pi Roam does when a plugin changes. */
let mountAnew: () => void;

/** Opens a sheet with a field that is not the window's, or takes it away as a change of its plugin does. */
let showSheet: (isShown: boolean) => void;

/** That sheet. */
function OtherSheet() {
	const [isShown, setIsShown] = useState(false);
	const [text, setText] = useState("");
	showSheet = setIsShown;
	if (!isShown) return null;
	return (
		<RowSheet Icon={TerminalIcon} line={null} onClose={() => setIsShown(false)} title="other">
			{() => <InputRow label="field" onChange={setText} onSubmit={() => {}} value={text} />}
		</RowSheet>
	);
}

/** The window at an address of its own. */
function Window() {
	const [mount, setMount] = useState(0);
	mountAnew = () => setMount((now) => now + 1);
	const [address, go] = useState<string | undefined>("t1");
	goTo = (to) => {
		go(to);
		return new Promise(requestAnimationFrame);
	};
	return (
		<WindowView
			focus={null}
			key={mount}
			path={[]}
			root={null}
			route={{ value: address, inner: [], go: (to) => go(to), replace: (to) => go(to) }}
		/>
	);
}

/** When the terminal at an address started: another time for each one. */
const startOf = (address: string) => 100 + Number(address.slice(1));

/** One space with a tab for each agent. */
function liveWith(...addresses: readonly string[]): Live {
	const tabs = addresses.map((address) => ({
		id: `tab-${address}`,
		name: address,
		nodes: [{ within: null, kind: "pane" as const, share: 1, address, closed: false, front: false }],
	}));
	return {
		kind: "live",
		machines: [],
		spaces: [{ id: "s1", kind: "space", name: "one", machine: "", tabs }],
		terminals: addresses.map((address) => terminal(address, { created: startOf(address) })),
		ended: [],
	};
}

/** One tab: `t1` on the left, and beside it `t2` over `t4`. */
function gridLive(): Live {
	const { spaces, ...rest } = liveWith("t1", "t2", "t4");
	const node = { within: null, share: 1, address: "", closed: false, front: false } as const;
	const nodes = [
		{ ...node, kind: "row" as const },
		{ ...node, kind: "pane" as const, within: 0, address: "t1" },
		{ ...node, kind: "column" as const, within: 0 },
		{ ...node, kind: "pane" as const, within: 2, address: "t2" },
		{ ...node, kind: "pane" as const, within: 2, address: "t4" },
	];
	return { ...rest, spaces: spaces.map((space) => ({ ...space, tabs: [{ id: "tab-1", name: "", nodes }] })) };
}

/** One tab with `t1` in front of `t2`. */
function stackLive(): Live {
	const { spaces, ...rest } = liveWith("t1", "t2");
	const node = { within: null, share: 1, address: "", closed: false, front: false } as const;
	const nodes = [
		{ ...node, kind: "stack" as const },
		{ ...node, kind: "pane" as const, within: 0, address: "t1", front: true },
		{ ...node, kind: "pane" as const, within: 0, address: "t2" },
	];
	return { ...rest, spaces: spaces.map((space) => ({ ...space, tabs: [{ id: "tab-1", name: "", nodes }] })) };
}

/** Ends the last `holdFrames`. */
let showFrames: () => void = () => {};

/** Holds back each frame that the page asks for from now on, until `showFrames`. */
function holdFrames(): void {
	const waiting: FrameRequestCallback[] = [];
	const own = Object.getOwnPropertyDescriptor(globalThis, "requestAnimationFrame")!;
	const value = (run: FrameRequestCallback) => waiting.push(run);
	Object.defineProperty(globalThis, "requestAnimationFrame", { configurable: true, value });
	showFrames = () => {
		Object.defineProperty(globalThis, "requestAnimationFrame", own);
		for (const run of waiting.splice(0)) requestAnimationFrame(run);
	};
}

const pressDown = (part: Element) =>
	part.dispatchEvent(
		new PointerEvent("pointerdown", { bubbles: true, cancelable: true, pointerType: "mouse", button: 0 }),
	);

/** The end of that press, with its click. */
function letGo(part: Element): void {
	window.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerType: "mouse", button: 0 }));
	fireEvent.click(part);
}

/** Takes a change of the layout. Only the test of the swap makes some. */
let arrange: (order: Order) => Promise<Arranged>;

let page: PageStandIns;
let overview: ReturnType<typeof standInValue<Overview>>;

const inUse = (address: string) =>
	waitFor(() => {
		assert.ok(document.querySelector(`[data-hc-window="${address}"]`) !== null);
		assert.ok(page.screen.queryByRole("textbox", { name: address }) !== null);
	});

beforeEach(async () => {
	for (const address of Object.keys(typed)) delete typed[address];
	connecting.clear();
	asked.length = 0;
	asksWithSheet = false;
	arrange = () => assert.fail("a change of the layout");
	overview = standInValue<Overview>(liveWith("t1", "t2"));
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
								arrange: (order) => arrange(order),
							}),
							{
								admit: () => constant(allow({})),
							},
						),
				},
			],
			builtIns: ["things", "layout"],
			facets: [
				{ name: "pi.home", facet: home },
				{ name: "tenant.hc-window", facet: web },
				{ name: "tenant.hc-terminal", facet: terminals },
				{ name: "tenant.hc-chat", facet: chats },
				{ name: "tenant.hc-start", facet: dialogs },
			],
		},
		context,
	);
	page.render(
		<>
			<Window />
			<OtherSheet />
		</>,
	);
	await inUse("t1");
	// The window gives the terminal the focus in a frame that it asked for before this one.
	await new Promise(requestAnimationFrame);
	await page.user.keyboard("a");
	assert.deepEqual(typed, { t1: ["a"] });
});

afterEach(() => {
	showFrames();
	return page.close(context);
});

for (const [state, from] of [
	["live", "a button of the rail"],
	["connecting", "a button of the rail"],
	["connecting", "the terminal in front"],
] as const)
	it(`gives the first key after a press on a row to its ${state} terminal behind another one, with the focus on ${from}`, async () => {
		overview.set(stackLive());
		await waitFor(() => assert.equal(document.querySelectorAll("[data-pane-tab]").length, 2));
		await page.user.click(document.querySelector("[data-hc-count]")!);
		if (from === "the terminal in front") await page.user.click(page.screen.getByRole("textbox", { name: "t1" }));
		if (state === "connecting") connecting.add("t2");
		const row = document.querySelector('[data-hc-row="t2"]')!;

		holdFrames();
		pressDown(row);
		letGo(row);
		await inUse("t2");
		await page.user.keyboard("k");
		showFrames();
		document.querySelector('[data-hc-terminal="t2"]')!.setAttribute("data-hc-terminal-state", "live");
		await waitFor(() => assert.deepEqual(typed, { t1: ["a"], t2: ["k"] }));
		assert.deepEqual(page.errors, []);
	});

it("gives the first key to the message field that comes after the terminal became a chat", async () => {
	await page.user.click(document.querySelector('[data-hc-switch="t1"]')!);
	await waitFor(() => assert.ok(page.screen.queryByText("reading") !== null));
	await new Promise(requestAnimationFrame);
	await new Promise(requestAnimationFrame);

	showField();
	const field = await waitFor(() => page.screen.getByRole<HTMLTextAreaElement>("textbox", { name: "message to t1" }));
	// The window looks for the field in a frame that it asked for before this one.
	await new Promise(requestAnimationFrame);
	await page.user.keyboard("k");
	assert.equal(field.value, "k");
	assert.deepEqual(typed, { t1: ["a"] });
	assert.deepEqual(page.errors, []);
});

it("moves no focus to a message field with a draft inside the Enter that comes before the window went to that field", async () => {
	await page.user.click(document.querySelector('[data-hc-switch="t1"]')!);
	await waitFor(() => assert.ok(page.screen.queryByText("reading") !== null));
	await new Promise(requestAnimationFrame);
	const pane = document.querySelector('[data-hc-pane="t1"]');
	assert.ok(document.activeElement === pane);

	// The window looks for the field in each frame; after this one it waits for the next.
	const frame = new Promise(requestAnimationFrame);
	holdFrames();
	await frame;
	showField();
	const field = await waitFor(() => page.screen.getByRole<HTMLTextAreaElement>("textbox", { name: "message to t1" }));
	field.value = "draft";
	assert.ok(document.activeElement === pane);
	let focused = 0;
	field.addEventListener("focus", () => focused++);
	await page.user.keyboard("{Enter}");
	assert.equal(focused, 0);
	assert.ok(document.activeElement === pane);
	assert.equal(field.value, "draft");
	assert.deepEqual(typed, { t1: ["a"] });
	assert.deepEqual(page.errors, []);
});

it("stays at the terminal of Back when Back came before the end of the press on a tab", async () => {
	const tab = document.querySelector('[data-hc-tab="tab-t2"]')!;
	pressDown(tab);
	await inUse("t2");

	holdFrames();
	void goTo("t1");
	await inUse("t1");
	letGo(tab);
	await page.user.keyboard("z");
	assert.deepEqual(typed, { t1: ["a", "z"] });
	showFrames();
	await inUse("t1");
	assert.deepEqual(page.errors, []);
});

it("gives no key and drops waiting text when a replacement starts at the same address, until chosen", async () => {
	const withStart = (created: number): Live => {
		const live = liveWith("t1", "t2");
		return { ...live, terminals: live.terminals.map((one) => (one.address === "t1" ? { ...one, created } : one)) };
	};
	overview.set(withStart(1000));
	await waitFor(() =>
		assert.equal(document.querySelector('[data-hc-pane="t1"]')?.getAttribute("data-hc-created"), "1000"),
	);
	await page.user.click(page.screen.getByRole("textbox", { name: "t1" }));
	await page.user.keyboard("b");
	assert.deepEqual(typed, { t1: ["a", "b"] });

	// Replacement at the same address releases the keyboard before focus returns.
	overview.set(withStart(2000));
	await waitFor(() =>
		assert.equal(document.querySelector('[data-hc-pane="t1"]')?.getAttribute("data-hc-created"), "2000"),
	);
	await new Promise(requestAnimationFrame);
	await page.user.keyboard("xyz{Enter}");
	assert.deepEqual(typed, { t1: ["a", "b"] });
	assert.ok(document.querySelector("[data-hc-no-keyboard]") !== null);

	// Choosing the replacement takes keys again; pending split text is dropped if the new shell is replaced before handover.
	await page.user.click(page.screen.getByRole("textbox", { name: "t1" }));
	await page.user.keyboard("c{Control>}{Shift>}e{/Shift}{/Control}rm");
	shellIs("t3");
	const splitOf = (created: number): Live => {
		const live = liveWith("t1", "t2", "t3");
		return {
			...live,
			terminals: live.terminals.map((one) =>
				one.address === "t1" ? { ...one, created: 2000 } : one.address === "t3" ? { ...one, created } : one,
			),
		};
	};
	const replaceOnMount = new MutationObserver(() => {
		if (document.querySelector('[data-hc-pane="t3"][data-hc-created="1000"]') === null) return;
		replaceOnMount.disconnect();
		overview.set(splitOf(2000));
	});
	replaceOnMount.observe(document.body, { subtree: true, childList: true });
	overview.set(splitOf(1000));
	await waitFor(() =>
		assert.equal(document.querySelector('[data-hc-pane="t3"]')?.getAttribute("data-hc-created"), "2000"),
	);
	replaceOnMount.disconnect();
	await new Promise(requestAnimationFrame);
	await new Promise(requestAnimationFrame);
	assert.deepEqual(typed, { t1: ["a", "b", "c"] });
	assert.ok(document.querySelector("[data-hc-no-keyboard]") !== null);
	assert.ok(document.querySelector("[data-hc-dialog-failed]") !== null);
	assert.deepEqual(page.errors, []);
});

it("gives no key to another terminal that has the address after a lost link, until the person chooses it", async () => {
	const folder = await mkdtemp(join(tmpdir(), "hc-window-"));
	const core = await standInCore(join(folder, "core.sock"));
	const end = new AbortController();
	const started = (created: number) =>
		waitFor(
			() => assert.ok(document.querySelector(`[data-hc-pane="far/t1"][data-hc-created="${created}"]`) !== null),
			{ timeout: 5_000 },
		);
	const far = (created_ms: number) => [
		{ address: "far/t1", state: "live", created_ms, labels: { "herdr.space": "s", "herdr.tab": "a" } },
	];
	core.machines = [{ name: "far", state: "connected" }];
	core.terminals = far(1);
	void goTo("far/t1");
	const following = followCore(
		() => join(folder, "core.sock"),
		(now) => overview.set(now),
		new Layouts(),
		withAbortSignal(end.signal, context),
	).catch(() => {});
	try {
		await started(1);
		await page.user.click(page.screen.getByRole("textbox", { name: "far/t1" }));
		await page.user.keyboard("a");
		assert.deepEqual(typed["far/t1"], ["a"]);

		// The machine is slow on the new link, and another terminal has the address there.
		const gate = Promise.withResolvers<void>();
		core.docGate = (machine) => (machine === "far" ? gate.promise : undefined);
		core.docCalls.length = 0;
		core.terminals = far(2);
		core.drop();
		await waitFor(() => assert.ok(core.docCalls.includes("far")), { timeout: 5_000 });
		// Whatever the page is sent before the answer shows in this time.
		await new Promise((resolve) => setTimeout(resolve, 200));
		gate.resolve();
		await started(2);
		await page.user.keyboard("b");
		assert.deepEqual(typed["far/t1"], ["a"]);
		await page.user.click(page.screen.getByRole("textbox", { name: "far/t1" }));
		await page.user.keyboard("c");
		assert.deepEqual(typed["far/t1"], ["a", "c"]);
	} finally {
		end.abort();
		await following;
		await core.stop();
		await rm(folder, { recursive: true, force: true });
	}
});

it("gives the keys to no other terminal when the one in use ends, until the person chooses one", async () => {
	overview.set(liveWith("t2"));
	await inUse("t2");
	await page.user.keyboard("bc");
	assert.equal(typed.t2, undefined);
	assert.ok(document.querySelector("[data-hc-no-keyboard]") !== null);
	await page.user.click(page.screen.getByRole("textbox", { name: "t2" }));
	await page.user.keyboard("d");
	assert.deepEqual(typed.t2, ["d"]);
	assert.ok(document.querySelector("[data-hc-no-keyboard]") === null);
	// The tab that shows already is a choice too.
	await page.user.click(document.querySelector('[data-hc-tab="tab-t2"]')!);
	await page.user.keyboard("e");
	assert.deepEqual(typed.t2, ["d", "e"]);
	assert.deepEqual(page.errors, []);
});

it("gives a terminal that comes late no key while another one has the keyboard", async () => {
	await goTo("t3");
	await page.user.keyboard("b");
	overview.set(liveWith("t1", "t2", "t3"));
	await waitFor(() => assert.ok(document.querySelector('[data-hc-tab="tab-t3"]') !== null));
	await page.user.keyboard("c");
	assert.deepEqual(typed, { t1: ["a", "b", "c"] });
	// Without a key in between the page goes there, but the keyboard does not.
	await goTo("t4");
	overview.set(liveWith("t1", "t2", "t3", "t4"));
	await inUse("t4");
	await new Promise(requestAnimationFrame);
	await page.user.keyboard("d");
	assert.deepEqual(typed, { t1: ["a", "b", "c"] });
	assert.ok(document.querySelector("[data-hc-no-keyboard]") !== null);
	assert.deepEqual(page.errors, []);
});

it("gives a terminal that comes late no key when the person typed after the one in use ended", async () => {
	await goTo("t3");
	overview.set(liveWith("t2"));
	await inUse("t2");
	await page.user.keyboard("b");
	overview.set(liveWith("t2", "t3"));
	await inUse("t3");
	await new Promise(requestAnimationFrame);
	await page.user.keyboard("c");
	assert.deepEqual(typed, { t1: ["a"] });
	assert.ok(document.querySelector("[data-hc-no-keyboard]") !== null);
	assert.deepEqual(page.errors, []);
});

it("gives a terminal that comes late no key when the window was mounted anew after a key for none", async () => {
	history.replaceState(null, "", windowPath("t3"));
	await goTo("t3");
	overview.set(liveWith("t2"));
	await inUse("t2");
	await page.user.keyboard("b");
	const old = document.querySelector("[data-hc-window]");
	mountAnew();
	await waitFor(() => assert.ok(document.querySelector("[data-hc-window]") !== old));
	await inUse("t2");
	overview.set(liveWith("t2", "t3"));
	await inUse("t3");
	await new Promise(requestAnimationFrame);
	await page.user.keyboard("c{Enter}");
	assert.deepEqual(typed, { t1: ["a"] });
	assert.deepEqual(page.errors, []);
});

it("runs a shortcut that is pressed with nothing focused, and types it into no terminal", async () => {
	page.screen.getByRole("textbox", { name: "t1" }).blur();
	assert.ok(document.activeElement === document.body);
	await page.user.keyboard("{Alt>}{ArrowDown}{/Alt}");
	await inUse("t2");
	assert.deepEqual(typed, { t1: ["a"] });
	assert.deepEqual(page.errors, []);
});

it("gives no key to a terminal from the choice in a menu until the dialog closed", async () => {
	await page.user.click(document.querySelector('[data-hc-menu="in-use"]')!);
	await page.user.click(
		await waitFor(() => {
			const entry = document.querySelector('[data-hc-act="close"]');
			assert.ok(entry !== null);
			return entry;
		}),
	);
	await page.user.keyboard("b");
	for (const step of ["open", "sending"] as const) {
		dialogTo(step);
		await waitFor(() => {
			const button = page.screen.getByRole<HTMLButtonElement>("button", { name: "answer" });
			assert.equal(button.disabled, step === "sending");
			assert.equal(document.activeElement === document.body, step === "sending");
		});
		await page.user.keyboard("c");
	}
	assert.deepEqual(typed, { t1: ["a"] });
	dialogTo("closed");
	await waitFor(() => assert.equal(document.activeElement?.getAttribute("aria-label"), "t1"));
	await page.user.keyboard("d");
	assert.deepEqual(typed, { t1: ["a", "d"] });
	assert.deepEqual(page.errors, []);
});

it("gives the next key to the terminal after a question that a key opened there, also when a button opened one before", async () => {
	asksWithSheet = true;
	const cancel = async () => {
		await page.screen.findByRole("button", { name: "answer" });
		await waitFor(() => assert.ok(document.activeElement?.closest("[role=dialog]") != null));
		await page.user.keyboard("{Escape}");
		await waitFor(() => assert.ok(page.screen.queryByRole("button", { name: "answer" }) === null));
		// The dialog gives the focus back, and the window has its say in the next frame.
		await new Promise(requestAnimationFrame);
		await new Promise(requestAnimationFrame);
	};
	await page.user.click(document.querySelector("[data-hc-new-tab]")!);
	await cancel();
	await page.user.click(page.screen.getByRole("textbox", { name: "t1" }));
	await page.user.keyboard("b{Control>}{Shift>}x{/Shift}{/Control}");
	await cancel();
	await page.user.keyboard("c");
	assert.deepEqual(typed, { t1: ["a", "b", "c"] });
	assert.deepEqual(page.errors, []);
});

it("gives the rest of the text to no terminal when a dialog goes by itself while the person types in it", async () => {
	showSheet(true);
	const field = await page.screen.findByRole("textbox", { name: "field" });
	await page.user.click(field);
	await page.user.keyboard("rm ");
	showSheet(false);
	await waitFor(() => assert.ok(!field.isConnected));
	await page.user.keyboard("x{Enter}");
	assert.deepEqual(typed, { t1: ["a"] });
	assert.ok(document.querySelector("[data-hc-no-keyboard]") !== null);
	// Once the person left the keys alone, the terminal has the keyboard again.
	await waitFor(() => assert.ok(document.querySelector("[data-hc-no-keyboard]") === null), { timeout: 3000 });
	await page.user.keyboard("b");
	assert.deepEqual(typed, { t1: ["a", "b"] });
	assert.deepEqual(page.errors, []);
});

it("gives the next key to the terminal after a long press closed a dialog", async () => {
	showSheet(true);
	const field = await page.screen.findByRole("textbox", { name: "field" });
	const close = document.querySelector("[role=dialog] button")!;
	await page.user.pointer({ keys: "[MouseLeft>]", target: close });
	await new Promise((resolve) => setTimeout(resolve, 1100));
	await page.user.pointer({ keys: "[/MouseLeft]", target: close });
	await waitFor(() => assert.ok(!field.isConnected));
	await page.user.keyboard("b");
	assert.deepEqual(typed, { t1: ["a", "b"] });
	assert.deepEqual(page.errors, []);
});

it("gives no key to a terminal after the window was mounted anew with a dialog open, until the person chooses one", async () => {
	await page.user.click(document.querySelector('[data-hc-menu="in-use"]')!);
	await page.user.click(
		await waitFor(() => {
			const entry = document.querySelector('[data-hc-act="close"]');
			assert.ok(entry !== null);
			return entry;
		}),
	);
	dialogTo("open");
	await page.screen.findByRole("button", { name: "answer" });
	// More than one change may come before the person looks.
	for (let change = 0; change < 2; change++) {
		const old = document.querySelector("[data-hc-window]");
		mountAnew();
		await waitFor(() => assert.ok(document.querySelector("[data-hc-window]") !== old));
		await inUse("t1");
		await new Promise(requestAnimationFrame);
		await page.user.keyboard("b{Enter}");
	}
	assert.deepEqual(typed, { t1: ["a"] });
	assert.ok(document.querySelector("[data-hc-no-keyboard]") !== null);
	await page.user.click(page.screen.getByRole("textbox", { name: "t1" }));
	await page.user.keyboard("c");
	assert.deepEqual(typed, { t1: ["a", "c"] });
	mountAnew();
	await waitFor(() => assert.equal(document.activeElement?.getAttribute("aria-label"), "t1"));
	assert.deepEqual(page.errors, []);
});

it("gives no key to a terminal when a dialog ended while none had the keyboard and the window is mounted anew", async () => {
	// The address stays at the window: the person did not leave it.
	history.replaceState(null, "", windowPath("t2"));
	overview.set(liveWith("t2"));
	await inUse("t2");
	await goTo("t2");
	await page.user.click(document.querySelector('[data-hc-menu="in-use"]')!);
	await page.user.click(
		await waitFor(() => {
			const entry = document.querySelector('[data-hc-act="close"]');
			assert.ok(entry !== null);
			return entry;
		}),
	);
	dialogTo("open");
	await page.screen.findByRole("button", { name: "answer" });
	dialogTo("closed");
	await waitFor(() => assert.ok(page.screen.queryByRole("button", { name: "answer" }) === null));
	assert.ok(document.querySelector("[data-hc-no-keyboard]") !== null);
	const old = document.querySelector("[data-hc-window]");
	mountAnew();
	await waitFor(() => assert.ok(document.querySelector("[data-hc-window]") !== old));
	await inUse("t2");
	await new Promise(requestAnimationFrame);
	await page.user.keyboard("b{Enter}");
	assert.equal(typed.t2, undefined);
	assert.ok(document.querySelector("[data-hc-no-keyboard]") !== null);
	assert.deepEqual(page.errors, []);
});

const CLOSE = "{Control>}{Shift>}w{/Shift}{/Control}";

it("asks once for the close of the terminal in use while the key is held, and gives the next key to no terminal, also while it still shows", async () => {
	const left: string[] = [];
	const note = (event: KeyboardEvent) => {
		if (event.key === "w" && !event.defaultPrevented) left.push(event.key);
	};
	window.addEventListener("keydown", note);
	await page.user.keyboard("{Control>}{Shift>}{w>5/}{/Shift}{/Control}");
	dialogTo("open");
	await page.screen.findByRole("button", { name: "answer" });
	await page.user.keyboard(CLOSE);
	assert.deepEqual(asked, [{ kind: "close-by-key", address: "t1", created: startOf("t1") }]);
	dialogTo("ended");
	await waitFor(() => assert.ok(page.screen.queryByRole("button", { name: "answer" }) === null));
	await new Promise(requestAnimationFrame);
	await page.user.keyboard("q");
	overview.set(liveWith("t2"));
	await inUse("t2");
	await page.user.keyboard(`b${CLOSE}`);
	assert.equal(asked.length, 1);
	assert.deepEqual(typed, { t1: ["a"] });
	// A browser window of its own closes with this key when the page leaves it.
	assert.deepEqual(left, []);
	window.removeEventListener("keydown", note);
	assert.deepEqual(page.errors, []);
});

for (const [keys, side] of [
	["{Control>}{Shift>}{e>3/}{/Shift}{/Control}", "down"],
	["{Control>}b{/Control}{v>3/}", "right"],
	["{Control>}{Shift>}{t>3/}{/Shift}{/Control}", "tab"],
] as const)
	it(`starts a shell with ${keys}, and types all that the person typed meanwhile into it, in order`, async () => {
		const sent: (string | null)[] = [];
		const note = (event: Event) => {
			if (event instanceof InputEvent && event.inputType === "insertText") sent.push(event.data);
		};
		document.addEventListener("input", note, true);
		await page.user.keyboard(`${keys}l{s>2/}`);
		assert.deepEqual(asked, [{ kind: "shell", address: "t1", created: startOf("t1"), side }]);
		shellIs("t3");
		await page.user.keyboard("x{Backspace}");
		overview.set(liveWith("t1", "t2", "t3"));
		await inUse("t3");
		await page.user.keyboard("{Enter}");
		await waitFor(() => assert.deepEqual(typed, { t1: ["a"], t3: ["l", "s", "s", "x", "Backspace", "Enter"] }));
		// A terminal takes a character from its field.
		assert.deepEqual(sent, ["l", "s", "s", "x"]);
		document.removeEventListener("input", note, true);
		await page.user.keyboard("c");
		assert.equal(typed.t3?.at(-1), "c");
		assert.deepEqual(page.errors, []);
	});

it("gives the next key after a move to the neighbour only, also when it comes at once, and none at the edge", async () => {
	overview.set(gridLive());
	await waitFor(() => assert.ok(page.screen.queryByRole("textbox", { name: "t4" }) !== null));
	await page.user.click(page.screen.getByRole("textbox", { name: "t1" }));
	for (const [key, next] of [
		["l", "1"],
		["j", "2"],
		["l", "3"],
		["h", "4"],
		// Of the two on the right, the one that was used last.
		["l", "5"],
	] as const) {
		// In one go: no frame and no render of the browser is between the two keys.
		fireEvent.keyDown(document.activeElement!, { key, code: `Key${key.toUpperCase()}`, altKey: true });
		fireEvent.keyDown(document.activeElement!, { key: next, code: `Digit${next}` });
		await new Promise(requestAnimationFrame);
	}
	assert.deepEqual(typed, { t1: ["a", "4"], t2: ["1"], t4: ["2", "3", "5"] });
	assert.deepEqual(page.errors, []);
});

it("moves the focus with the keyboard in a browser without getComposedRanges", async () => {
	overview.set(gridLive());
	await waitFor(() => assert.ok(page.screen.queryByRole("textbox", { name: "t2" }) !== null));
	// The rows of a terminal are in a shadow root. The test's document has no `getComposedRanges`, as Chrome before 137.
	for (const pane of document.querySelectorAll("[data-hc-pane]")) {
		const screen = pane.appendChild(document.createElement("div"));
		screen.dataset.hcTerminalScreen = "";
		screen.attachShadow({ mode: "open" });
	}
	assert.ok(!("getComposedRanges" in window.getSelection()!));
	await page.user.click(page.screen.getByRole("textbox", { name: "t1" }));
	await page.user.keyboard("{Alt>}l{/Alt}");
	assert.ok(document.activeElement === page.screen.getByRole("textbox", { name: "t2" }));
	await page.user.keyboard("x");
	assert.deepEqual(typed, { t1: ["a"], t2: ["x"] });
	assert.deepEqual(page.errors, []);
});

it("swaps one time while the key is held, and the terminal in use keeps the keyboard", async () => {
	const orders: Order[] = [];
	arrange = async (order) => {
		orders.push(order);
		return { kind: "arranged" };
	};
	overview.set(gridLive());
	await waitFor(() => assert.ok(page.screen.queryByRole("textbox", { name: "t4" }) !== null));
	await page.user.click(page.screen.getByRole("textbox", { name: "t1" }));
	await page.user.keyboard("{Alt>}{Shift>}{l>4/}{/Shift}{/Alt}x");
	assert.deepEqual(orders, [{ kind: "tab", tab: "tab-1", change: { kind: "swap", view: "t1", other: "t2" } }]);
	await new Promise(requestAnimationFrame);
	await page.user.keyboard("y");
	assert.deepEqual(typed, { t1: ["a", "x", "y"] });
	assert.deepEqual(page.errors, []);
});

it("lets a repeat of a held key do only what its first press did, also when Shift or Alt came or went meanwhile", async () => {
	const orders: Order[] = [];
	arrange = async (order) => {
		orders.push(order);
		return { kind: "arranged" };
	};
	overview.set(gridLive());
	await waitFor(() => assert.ok(page.screen.queryByRole("textbox", { name: "t4" }) !== null));
	await page.user.click(page.screen.getByRole("textbox", { name: "t1" }));
	/** Holds a key down: the first press with the first modifiers, each repeat with the next ones. */
	const held = async (...modifiers: readonly ("" | "Alt" | "Alt+Shift")[]) => {
		for (const [at, one] of modifiers.entries()) {
			const [altKey, shiftKey] = [one !== "", one === "Alt+Shift"];
			const event = { key: shiftKey ? "L" : "l", code: "KeyL", altKey, shiftKey, repeat: at > 0 };
			fireEvent.keyDown(document.activeElement!, event);
			await new Promise(requestAnimationFrame);
		}
		fireEvent.keyUp(document.activeElement!, { key: "l", code: "KeyL" });
	};
	// A swap goes on as no move.
	await held("Alt+Shift", "Alt", "");
	await page.user.keyboard("x");
	assert.deepEqual([orders.length, typed], [1, { t1: ["a", "x"] }]);
	// Text for the program goes on as no move, but as text.
	await held("", "Alt", "");
	await page.user.keyboard("y");
	assert.deepEqual(typed, { t1: ["a", "x", "l", "l", "y"] });
	// A move goes on as no swap and as no text.
	await held("Alt", "Alt+Shift", "");
	await page.user.keyboard("z");
	assert.deepEqual([orders.length, typed], [1, { t1: ["a", "x", "l", "l", "y"], t2: ["z"] }]);
	assert.deepEqual(page.errors, []);
});

for (const [what, between] of [
	["the person goes to another terminal", () => goTo("t2")],
	["Ctrl+C comes in between", () => page.user.keyboard("{Control>}c{/Control}")],
	["a paste comes in between", () => page.user.paste("echo ")],
] as const)
	it(`types nothing of the text for a new shell into any terminal when ${what}, and says so`, async () => {
		await page.user.keyboard("{Control>}{Shift>}e{/Shift}{/Control}do");
		await between();
		await page.user.keyboard("{Enter}");
		shellIs("t3");
		overview.set(liveWith("t1", "t2", "t3"));
		await waitFor(() => assert.ok(document.querySelector('[data-hc-tab="tab-t3"]') !== null));
		await new Promise(requestAnimationFrame);
		assert.equal(typed.t3, undefined);
		assert.deepEqual(
			Object.values(typed)
				.flat()
				.filter((key) => key === "d" || key === "o"),
			[],
		);
		assert.ok(document.querySelector("[data-hc-dialog-failed]") !== null);
		assert.deepEqual(page.errors, []);
	});

it("takes the keyboard from a terminal whose lost link took a key, until the person chooses one", async () => {
	overview.set(gridLive());
	await waitFor(() => assert.ok(page.screen.queryByRole("textbox", { name: "t4" }) !== null));
	const stand = (address: string, state: string) => {
		document.querySelector(`[data-hc-terminal="${address}"]`)!.setAttribute("data-hc-terminal-state", state);
		return new Promise(requestAnimationFrame);
	};
	const toT1 = () => page.user.click(page.screen.getByRole("textbox", { name: "t1" }));
	await toT1();
	// A loss without a key changes nothing.
	await stand("t1", "link-lost");
	await stand("t1", "live");
	await page.user.keyboard("b");
	const before = { t1: ["a", "b"] };
	for (const [address, state, keys] of [
		["t1", "page-lost", "echo "],
		// A page that was hidden meanwhile connects anew.
		["t1", "connecting", "echo "],
		["t1", "link-lost", "{Control>}b{/Control}"],
		// A move into a terminal without its link.
		["t2", "link-lost", "{Alt>}l{/Alt}echo "],
	] as const) {
		await stand(address, state);
		await page.user.keyboard(keys);
		await stand(address, "live");
		await page.user.keyboard("date{Enter}");
		assert.deepEqual(typed, before, `${state} ${keys}`);
		assert.ok(document.querySelector("[data-hc-no-keyboard]") !== null);
		await toT1();
	}
	await page.user.keyboard("c{Alt>}l{/Alt}d");
	assert.deepEqual(typed, { t1: ["a", "b", "c"], t2: ["d"] });
	assert.deepEqual(page.errors, []);
});

it("lets Back win over a new shell that shows in the same render", async () => {
	await page.user.keyboard("{Control>}{Shift>}e{/Shift}{/Control}do{Enter}");
	shellIs("t3");
	await new Promise(requestAnimationFrame);
	void goTo("t2");
	overview.set(liveWith("t1", "t2", "t3"));
	await waitFor(() => assert.ok(document.querySelector('[data-hc-tab="tab-t3"]') !== null));
	await new Promise(requestAnimationFrame);
	await page.user.keyboard("q");
	assert.deepEqual(typed, { t1: ["a"], t2: ["q"] });
	assert.ok(document.querySelector("[data-hc-dialog-failed]") !== null);
	assert.deepEqual(page.errors, []);
});

it("says why a split or a close can do nothing, and gives the next keys to no terminal", async () => {
	const { spaces, ...rest } = liveWith("t1", "t2");
	const loose: Live = { ...rest, spaces: spaces.map((space) => ({ ...space, kind: "loose" })) };
	const lost: Overview = { kind: "lost", why: "silent", since: Date.now() as EpochMs };
	for (const [state, key] of [
		[loose, "e"],
		[lost, "e"],
		[lost, "w"],
	] as const) {
		overview.set(liveWith("t1", "t2"));
		await page.user.click(page.screen.getByRole("textbox", { name: "t1" }));
		overview.set(state);
		await new Promise(requestAnimationFrame);
		await page.user.keyboard(`{Control>}{Shift>}${key}{/Shift}{/Control}go{Enter}`);
		assert.deepEqual([typed, asked], [{ t1: ["a"] }, []]);
		assert.ok(document.querySelector("[data-hc-dialog-failed]") !== null);
		assert.ok(document.querySelector("[data-hc-no-keyboard]") !== null);
	}
	assert.deepEqual(page.errors, []);
});

it("gives the program one Ctrl+B for two, both keys of a sequence that is none, and nothing of one that Escape ended", async () => {
	await page.user.keyboard("{Control>}bb{/Control}c");
	assert.deepEqual(typed, { t1: ["a", "Ctrl+b", "c"] });
	await page.user.keyboard("{Control>}b{/Control}q");
	assert.deepEqual(typed, { t1: ["a", "Ctrl+b", "c", "Ctrl+b", "q"] });
	await page.user.keyboard("{Control>}b{/Control}{Escape}d");
	assert.deepEqual(typed, { t1: ["a", "Ctrl+b", "c", "Ctrl+b", "q", "d"] });
	assert.deepEqual([asked, page.errors], [[], []]);
});

it("keeps a mouse drag selection in an unused split instead of focusing its field mid-drag", async () => {
	overview.set(gridLive());
	await waitFor(() => assert.ok(document.querySelector('[data-hc-pane="t2"] textarea') !== null));
	await waitFor(() => assert.ok(document.querySelector('[data-hc-pane="t4"] textarea') !== null));
	const field1 = document.querySelector<HTMLTextAreaElement>('[data-hc-pane="t1"] textarea')!;
	const pane2 = document.querySelector<HTMLElement>('[data-hc-pane="t2"]')!;
	const field2 = pane2.querySelector<HTMLTextAreaElement>("textarea")!;
	const pane4 = document.querySelector<HTMLElement>('[data-hc-pane="t4"]')!;
	const field4 = pane4.querySelector<HTMLTextAreaElement>("textarea")!;
	// The rows of a terminal are in a shadow root, where the test's document selects nothing.
	const screen = pane2.appendChild(document.createElement("div"));
	screen.dataset.hcTerminalScreen = "";
	const rows = screen.attachShadow({ mode: "open" });
	rows.append("SPLIT_TEXT");

	await page.user.click(field1);
	assert.ok(document.activeElement === field1, "starts with t1 focused");

	// First press in unused split t2 focuses the pane (tabIndex=-1, as mousedown does) and switches the route, without
	// focusing t2's textarea before or during the drag so selected text survives.
	pane2.dispatchEvent(
		new PointerEvent("pointerdown", {
			bubbles: true,
			cancelable: true,
			pointerId: 1,
			pointerType: "mouse",
			button: 0,
		}),
	);
	pane2.focus();
	await waitFor(() => assert.ok(document.querySelector('[data-hc-window="t2"]') !== null));
	assert.ok(document.activeElement !== field2, "unused split field is not focused on pointerdown");
	const text = rows.firstChild!;
	let selected = [new StaticRange({ startContainer: text, startOffset: 0, endContainer: text, endOffset: 10 })];
	const selection = window.getSelection()!;
	selection.getComposedRanges = (options) => (options?.shadowRoots?.includes(rows) ? selected : []);
	selection.removeAllRanges = () => {
		selected = [];
	};
	await new Promise(requestAnimationFrame);
	assert.ok(document.activeElement !== field2, "unused split field is not focused mid-drag");

	// Ending the drag with a non-collapsed selection inside t2 keeps focus off the textarea so the selection survives.
	window.dispatchEvent(
		new PointerEvent("pointerup", { bubbles: true, pointerId: 1, pointerType: "mouse", button: 0 }),
	);
	await new Promise(requestAnimationFrame);
	assert.ok(document.activeElement !== field2, "unused split field is not focused on pointerup over selected text");
	assert.equal(selected.length, 1, "the selected text survives");

	// Typing after the selection routes to t2 without needing another click.
	await page.user.keyboard("y");
	assert.deepEqual(typed.t2, ["y"]);

	// A plain click (collapsed selection) in unused split t4 focuses t4 on pointerup and routes typed keys to it.
	pane4.dispatchEvent(
		new PointerEvent("pointerdown", {
			bubbles: true,
			cancelable: true,
			pointerId: 2,
			pointerType: "mouse",
			button: 0,
		}),
	);
	await waitFor(() => assert.ok(document.querySelector('[data-hc-window="t4"]') !== null));
	window.dispatchEvent(
		new PointerEvent("pointerup", { bubbles: true, pointerId: 2, pointerType: "mouse", button: 0 }),
	);
	assert.ok(document.activeElement === field4, "plain click focuses unused split on pointerup");
	await page.user.keyboard("z");
	assert.deepEqual(typed.t4, ["z"]);
	assert.deepEqual(page.errors, []);
});
