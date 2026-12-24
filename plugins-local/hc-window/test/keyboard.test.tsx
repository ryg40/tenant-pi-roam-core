// Where typed keys go in the window, with a stand-in for the page of `tenant.hc-terminal`.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context, defineFacet, type EpochMs } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, standInValue } from "@earendil-works/pi-roam/v1/testing/page";
import {
	Components,
	ConfirmSheet,
	componentOf,
	InputRow,
	RowSheet,
	TerminalIcon,
	useComponent,
} from "@earendil-works/pi-roam/v1/web";
import { fireEvent, waitFor } from "@testing-library/dom";
import { type ComponentProps, useEffect, useInsertionEffect, useRef, useState } from "react";
import { windowPath } from "../hold.ts";
import { type Arranged, HcWindow, type Live, type Order, type Overview } from "../own.ts";
import { StartDialog } from "../start-dialog.ts";
import web from "../web.tsx";
import { WindowView } from "../window-view.tsx";
import { terminal, terminals, typed } from "./stand-in-terminal.tsx";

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
		terminals: addresses.map((address) => terminal(address)),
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
				{ name: "tenant.hc-window", facet: web },
				{ name: "tenant.hc-terminal", facet: terminals },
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

afterEach(() => page.close(context));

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
	assert.deepEqual(asked, [{ kind: "close-by-key", address: "t1" }]);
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
		assert.deepEqual(asked, [{ kind: "shell", address: "t1", side }]);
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
	assert.deepEqual(orders, [{ tab: "tab-1", change: { kind: "swap", view: "t1", other: "t2" } }]);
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
