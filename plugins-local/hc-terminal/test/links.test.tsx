// Opening links in `hc-terminal` with Ctrl, Shift or Cmd (`links.ts`): Shift+click opens while a short Shift+drag
// (<=8 px) or Shift+click extending a selection selects and opens nothing, Shift on a resting pointer waits before
// showing and does not flash while typing capitals, Ctrl on a Mac opens once on `contextmenu` without showing the
// browser menu, Alt never opens, releasing one of two held keys keeps what shows, a target that did not show or that
// changes between press and click never opens, and hiding/switching a terminal clears shown links and pointer state.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { afterEach, beforeEach, it, mock } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import { waitFor } from "@testing-library/dom";
import { kept } from "../kept.ts";
import { HcTerminals } from "../own.ts";
import { INPUT_HEAD, type PageMessage, type ServerMessage } from "../socket-protocol.ts";
import { spare } from "../spare.ts";
import { TerminalPage } from "../terminal-page.tsx";
import web from "../web.tsx";

const browserSocket = globalThis.WebSocket;
const stay = () => {};

let page: PageStandIns;
let sockets: Map<string, StandInSocket[]>;
let spares: StandInSocket[];
let opened: string[];
let clipboardWrites: string[];
let clipboardDescriptor: PropertyDescriptor | undefined;
let platformDescriptor: PropertyDescriptor | undefined;
let sizeProps: (readonly [key: "clientWidth" | "clientHeight", desc: PropertyDescriptor | undefined])[];
let pointerId = 1;

class StandInSocket {
	static readonly OPEN = 1;
	readonly isSpare: boolean;
	address: string;
	readyState = 1;
	binaryType = "";
	onmessage: ((event: { readonly data: string | ArrayBuffer }) => void) | undefined;
	onclose: ((event: { readonly code: number; readonly wasClean: boolean }) => void) | undefined;
	readonly #beats: ReturnType<typeof setInterval>;

	constructor(url: string) {
		const path = new URL(url).pathname;
		this.isSpare = path === "/socket/~spare";
		this.address = this.isSpare ? "" : path.slice("/socket/".length);
		if (this.isSpare) spares.push(this);
		setTimeout(() => {
			if (this.readyState !== 1) return;
			this.tell({ type: "beat", at: 0, isWhole: true });
			if (!this.isSpare) (sockets.get(this.address) ?? sockets.set(this.address, []).get(this.address)!).push(this);
		});
		this.#beats = setInterval(() => {
			if (this.readyState === 1) this.tell({ type: "beat", at: 0, isWhole: true });
		}, 250);
	}

	tell(message: ServerMessage): void {
		this.onmessage?.({ data: JSON.stringify(message) });
	}

	output(text: string): void {
		const bytes = new TextEncoder().encode(text);
		this.onmessage?.({ data: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) });
	}

	send(data: string | Uint8Array): void {
		if (typeof data !== "string") {
			void data.subarray(INPUT_HEAD);
			return;
		}
		const message = JSON.parse(data) as PageMessage;
		if (message.type === "hello" && this.isSpare && message.address !== undefined) {
			this.address = message.address;
			(sockets.get(this.address) ?? sockets.set(this.address, []).get(this.address)!).push(this);
		} else if (message.type === "leave") setTimeout(() => this.tell({ type: "left", isWhole: true }));
	}

	close(code = 1000): void {
		clearInterval(this.#beats);
		if (this.readyState === 3) return;
		this.readyState = 3;
		setTimeout(() => this.onclose?.({ code, wasClean: code === 1000 }));
	}
}

const termEl = (address: string, sub = "") => document.querySelector(`[data-hc-terminal="${address}"]${sub}`);
const stateOf = (address: string) => termEl(address)?.getAttribute("data-hc-terminal-state");
const screenOf = (address: string) => termEl(address, " [data-hc-terminal-screen]") as HTMLElement;
const stripKind = () =>
	document.querySelector("[data-hc-terminal-link]")?.getAttribute("data-hc-terminal-link") ?? null;

async function openWith(address: string, output: string): Promise<StandInSocket> {
	const route = { value: address, inner: [], go: stay, replace: stay };
	page.render(<TerminalPage focus={null} path={[]} root={null} route={route} />);
	await waitFor(() => assert.ok((sockets.get(address)?.length ?? 0) >= 1));
	const socket = sockets.get(address)!.at(-1)!;
	socket.tell({ type: "screen", screen: 1, cols: 80, rows: 24, created: 1000 });
	socket.output(output);
	await waitFor(() =>
		assert.ok(stateOf(address) === "live" && (screenOf(address).textContent?.trim().length ?? 0) > 0),
	);
	return socket;
}

/** Cell center for column `col` and row `row` (default jsdom cell is 8x16 at origin 0,0). */
const cell = (col: number, row: number) => ({ clientX: col * 8 + 4, clientY: row * 16 + 8 });

function selectRow0(address: string, startOff: number, endOff: number): void {
	const row0 = screenOf(address).firstElementChild?.children[0];
	assert.ok(row0 !== undefined);
	const text = row0.firstChild?.firstChild ?? row0;
	const range = document.createRange();
	range.setStart(text, startOff);
	range.setEnd(text, endOff);
	const selection = window.getSelection()!;
	selection.removeAllRanges();
	selection.addRange(range);
}

beforeEach(async () => {
	sockets = new Map();
	spares = [];
	opened = [];
	clipboardWrites = [];
	pointerId = 1;
	const wasm = await readFile(new URL("../engine/vendor/ghostty/ghostty-vt.wasm", import.meta.url));
	mock.method(globalThis, "fetch", async () => new Response(wasm));
	globalThis.WebSocket = StandInSocket as unknown as typeof WebSocket;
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
			facets: [{ name: "tenant.hc-terminal", facet: web }],
		},
		context,
	);
	Object.defineProperty(document, "fonts", {
		configurable: true,
		value: Object.assign(new window.EventTarget(), { check: () => true }),
	});
	mock.method(document, "hasFocus", () => true);
	mock.method(window, "open", (url?: string | URL) => {
		if (url !== undefined) opened.push(String(url));
		return null;
	});
	platformDescriptor = Object.getOwnPropertyDescriptor(navigator, "platform");
	Object.defineProperty(navigator, "platform", { configurable: true, value: "Linux x86_64" });
	clipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, "clipboard");
	Object.defineProperty(navigator, "clipboard", {
		configurable: true,
		value: {
			writeText: async (text: string) => {
				clipboardWrites.push(text);
			},
		},
	});
	sizeProps = (["clientWidth", "clientHeight"] as const).map((key, i) => {
		const prev = Object.getOwnPropertyDescriptor(HTMLElement.prototype, key);
		Object.defineProperty(HTMLElement.prototype, key, {
			configurable: true,
			get(this: HTMLElement) {
				return this.isConnected ? (i === 0 ? 800 : 400) : 0;
			},
		});
		return [key, prev] as const;
	});
	window.history.replaceState(null, "", "/-/t1?app=tenant.hc-window.window");
});

afterEach(async () => {
	kept.clear();
	spare.clear();
	for (const list of sockets.values()) for (const socket of list) socket.close();
	for (const socket of spares) socket.close();
	await page.close(context);
	mock.restoreAll();
	globalThis.WebSocket = browserSocket;
	if (clipboardDescriptor !== undefined) Object.defineProperty(navigator, "clipboard", clipboardDescriptor);
	if (platformDescriptor !== undefined) Object.defineProperty(navigator, "platform", platformDescriptor);
	for (const [key, desc] of sizeProps) if (desc !== undefined) Object.defineProperty(HTMLElement.prototype, key, desc);
});

it("opens on Shift click (also within slop), selects and copies without opening on Shift drag, and never opens what did not show", async () => {
	await openWith("t1", "https://pi.example/path\r\n");
	const screen = screenOf("t1");
	const onLink = cell(4, 0);

	// Pressing before a link shows opens nothing, even with Ctrl or Shift held.
	screen.dispatchEvent(
		new PointerEvent("pointerdown", { bubbles: true, cancelable: true, button: 0, ctrlKey: true, ...onLink }),
	);
	window.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, button: 0, ctrlKey: true, ...onLink }));
	screen.dispatchEvent(
		new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ctrlKey: true, ...onLink }),
	);
	assert.deepEqual(opened, [], "a target that did not show never opens");

	// Moving with Shift held shows the link at once; small pointer jitter within slop still opens at click.
	screen.dispatchEvent(
		new PointerEvent("pointermove", { bubbles: true, pointerType: "mouse", shiftKey: true, ...onLink }),
	);
	await waitFor(() => assert.equal(stripKind(), "web"));
	const pid1 = pointerId++;
	screen.dispatchEvent(
		new PointerEvent("pointerdown", {
			bubbles: true,
			cancelable: true,
			pointerId: pid1,
			pointerType: "mouse",
			button: 0,
			shiftKey: true,
			...onLink,
		}),
	);
	screen.dispatchEvent(
		new PointerEvent("pointermove", {
			bubbles: true,
			pointerId: pid1,
			pointerType: "mouse",
			shiftKey: true,
			clientX: onLink.clientX + 3,
			clientY: onLink.clientY,
		}),
	);
	window.dispatchEvent(
		new MouseEvent("mouseup", {
			bubbles: true,
			button: 0,
			shiftKey: true,
			clientX: onLink.clientX + 3,
			clientY: onLink.clientY,
		}),
	);
	screen.dispatchEvent(
		new MouseEvent("click", {
			bubbles: true,
			cancelable: true,
			button: 0,
			shiftKey: true,
			clientX: onLink.clientX + 3,
			clientY: onLink.clientY,
		}),
	);
	assert.deepEqual(opened, ["https://pi.example/path"]);
	assert.deepEqual(clipboardWrites, []);

	// Short Shift drag (<=8 px slop) starting on the link selects and copies text without opening the link.
	const shortDrag = { clientX: onLink.clientX + 6, clientY: onLink.clientY };
	const pid2 = pointerId++;
	screen.dispatchEvent(
		new PointerEvent("pointermove", { bubbles: true, pointerType: "mouse", shiftKey: true, ...onLink }),
	);
	await waitFor(() => assert.equal(stripKind(), "web"));
	screen.dispatchEvent(
		new PointerEvent("pointerdown", {
			bubbles: true,
			cancelable: true,
			pointerId: pid2,
			pointerType: "mouse",
			button: 0,
			shiftKey: true,
			...onLink,
		}),
	);
	selectRow0("t1", 0, 4);
	screen.dispatchEvent(
		new PointerEvent("pointermove", {
			bubbles: true,
			pointerId: pid2,
			pointerType: "mouse",
			shiftKey: true,
			...shortDrag,
		}),
	);
	window.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, button: 0, shiftKey: true, ...shortDrag }));
	screen.dispatchEvent(
		new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, shiftKey: true, ...shortDrag }),
	);
	await waitFor(() => assert.equal(clipboardWrites.length, 1));
	assert.equal(clipboardWrites[0], "http");
	assert.deepEqual(opened, ["https://pi.example/path"], "short Shift drag opens nothing");

	// Stationary Shift+click extending a selection after the 15 s hold expires copies without opening.
	mock.timers.enable({ apis: ["setTimeout"] });
	try {
		document.dispatchEvent(new Event("selectionchange"));
		mock.timers.tick(16_000);
	} finally {
		mock.timers.reset();
	}
	screen.dispatchEvent(
		new PointerEvent("pointermove", { bubbles: true, pointerType: "mouse", shiftKey: true, ...onLink }),
	);
	await waitFor(() => assert.equal(stripKind(), "web"));
	const pid3 = pointerId++;
	screen.dispatchEvent(
		new PointerEvent("pointerdown", {
			bubbles: true,
			cancelable: true,
			pointerId: pid3,
			pointerType: "mouse",
			button: 0,
			shiftKey: true,
			...onLink,
		}),
	);
	selectRow0("t1", 0, 18);
	window.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, button: 0, shiftKey: true, ...onLink }));
	screen.dispatchEvent(
		new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, shiftKey: true, ...onLink }),
	);
	await waitFor(() => assert.equal(clipboardWrites.length, 2));
	assert.equal(clipboardWrites[1], "https://pi.example");
	assert.deepEqual(opened, ["https://pi.example/path"], "Shift click extending a selection opens nothing");
	window.getSelection()?.removeAllRanges();
	document.dispatchEvent(new Event("selectionchange"));
	assert.deepEqual(page.errors, []);
});

it("waits on Shift alone so typing capitals flashes nothing, keeps the link when one of two keys lifts, and ignores Alt", async () => {
	await openWith("t1", "https://pi.example/a\r\n");
	const screen = screenOf("t1");
	const onLink = cell(4, 0);

	// Rest pointer on the link without a modifier.
	screen.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, pointerType: "mouse", ...onLink }));
	assert.equal(stripKind(), null);

	// Typing capitals while resting on the link never flashes the strip; holding Shift alone long enough shows it.
	mock.timers.enable({ apis: ["setTimeout"] });
	try {
		document.dispatchEvent(new KeyboardEvent("keydown", { key: "Shift", shiftKey: true }));
		mock.timers.tick(100);
		assert.equal(stripKind(), null, "Shift alone waits before showing");
		document.dispatchEvent(new KeyboardEvent("keydown", { key: "A", shiftKey: true }));
		screen.dispatchEvent(
			new PointerEvent("pointermove", { bubbles: true, pointerType: "mouse", shiftKey: true, ...onLink }),
		);
		mock.timers.tick(500);
		assert.equal(
			stripKind(),
			null,
			"typing a capital cancels the Shift hold even if the browser emits a stationary pointermove",
		);
		document.dispatchEvent(new KeyboardEvent("keyup", { key: "A", shiftKey: true }));
		document.dispatchEvent(new KeyboardEvent("keyup", { key: "Shift" }));

		document.dispatchEvent(new KeyboardEvent("keydown", { key: "Shift", shiftKey: true }));
		mock.timers.tick(500);
	} finally {
		mock.timers.reset();
	}
	await waitFor(() => assert.equal(stripKind(), "web"));

	// Another key hides what shows; Alt never shows.
	document.dispatchEvent(new KeyboardEvent("keydown", { key: "Alt", altKey: true, shiftKey: true }));
	await waitFor(() => assert.equal(stripKind(), null));
	screen.dispatchEvent(
		new PointerEvent("pointermove", { bubbles: true, pointerType: "mouse", altKey: true, ctrlKey: true, ...onLink }),
	);
	assert.equal(stripKind(), null, "Alt disqualifies link opening");

	// Holding Ctrl and Cmd shows at once, and lifting Ctrl keeps the link while Cmd stays held; Cmd click opens on Linux too.
	document.dispatchEvent(new KeyboardEvent("keydown", { key: "Control", ctrlKey: true }));
	await waitFor(() => assert.equal(stripKind(), "web"));
	document.dispatchEvent(new KeyboardEvent("keydown", { key: "Meta", ctrlKey: true, metaKey: true }));
	document.dispatchEvent(new KeyboardEvent("keyup", { key: "Control", ctrlKey: false, metaKey: true }));
	assert.equal(stripKind(), "web", "lifting one of two held keys keeps what shows");
	screen.dispatchEvent(
		new PointerEvent("pointerdown", { bubbles: true, cancelable: true, button: 0, metaKey: true, ...onLink }),
	);
	window.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, button: 0, metaKey: true, ...onLink }));
	screen.dispatchEvent(
		new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, metaKey: true, ...onLink }),
	);
	assert.deepEqual(opened, ["https://pi.example/a"]);
	assert.deepEqual(page.errors, []);
});

it("opens once on contextmenu for Ctrl+click on a Mac and leaves the menu alone off a link", async () => {
	Object.defineProperty(navigator, "platform", { configurable: true, value: "MacIntel" });
	await openWith("t1", "https://pi.example/mac\r\n");
	const screen = screenOf("t1");
	const onLink = cell(4, 0);
	const offLink = cell(40, 0);

	// Off a link: Ctrl+contextmenu is not prevented, so the browser menu comes as before.
	screen.dispatchEvent(
		new PointerEvent("pointermove", { bubbles: true, pointerType: "mouse", ctrlKey: true, ...offLink }),
	);
	screen.dispatchEvent(
		new PointerEvent("pointerdown", { bubbles: true, cancelable: true, button: 0, ctrlKey: true, ...offLink }),
	);
	const offMenu = new MouseEvent("contextmenu", {
		bubbles: true,
		cancelable: true,
		button: 2,
		ctrlKey: true,
		...offLink,
	});
	screen.dispatchEvent(offMenu);
	window.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, button: 0, ctrlKey: true, ...offLink }));
	assert.equal(offMenu.defaultPrevented, false, "contextmenu off a link stays untouched");
	assert.deepEqual(opened, []);

	// On a shown link: Ctrl+contextmenu suppresses the menu and opens once, even if a click follows.
	screen.dispatchEvent(
		new PointerEvent("pointermove", { bubbles: true, pointerType: "mouse", ctrlKey: true, ...onLink }),
	);
	await waitFor(() => assert.equal(stripKind(), "web"));
	screen.dispatchEvent(
		new PointerEvent("pointerdown", { bubbles: true, cancelable: true, button: 0, ctrlKey: true, ...onLink }),
	);
	const onMenu = new MouseEvent("contextmenu", {
		bubbles: true,
		cancelable: true,
		button: 2,
		ctrlKey: true,
		...onLink,
	});
	screen.dispatchEvent(onMenu);
	window.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, button: 0, ctrlKey: true, ...onLink }));
	assert.equal(onMenu.defaultPrevented, true, "contextmenu on a shown link suppresses the browser menu");
	screen.dispatchEvent(
		new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ctrlKey: true, ...onLink }),
	);
	assert.deepEqual(opened, ["https://pi.example/mac"], "Mac Ctrl+click opens once only");
	assert.deepEqual(page.errors, []);
});

it("opens nothing when the target changes between press and click, and clears link state across switch/hide", async () => {
	const socket = await openWith("t1", "https://pi.example/first\r\n");
	const screen = screenOf("t1");
	const onLink = cell(4, 0);

	// Target changes between pointerdown and click: neither old nor new link opens.
	screen.dispatchEvent(
		new PointerEvent("pointermove", { bubbles: true, pointerType: "mouse", ctrlKey: true, ...onLink }),
	);
	await waitFor(() => assert.equal(stripKind(), "web"));
	screen.dispatchEvent(
		new PointerEvent("pointerdown", { bubbles: true, cancelable: true, button: 0, ctrlKey: true, ...onLink }),
	);
	socket.output("\x1b[H\x1b[2Khttps://evil.example/second");
	await waitFor(() => assert.ok(screen.textContent?.includes("https://evil.example/second")));
	window.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, button: 0, ctrlKey: true, ...onLink }));
	screen.dispatchEvent(
		new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ctrlKey: true, ...onLink }),
	);
	assert.deepEqual(opened, [], "a target that changes between press and click opens nothing");

	// Hiding the browser tab while a link strip shows clears the strip on the staying TerminalView.
	assert.equal(stripKind(), "web");
	let vis = "visible";
	mock.getter(document, "visibilityState", () => vis);
	vis = "hidden";
	document.dispatchEvent(new Event("visibilitychange"));
	await waitFor(() => assert.equal(stripKind(), null, "tab hide clears the shown link strip"));
	vis = "visible";
	document.dispatchEvent(new Event("visibilitychange"));
	await waitFor(() => assert.equal(sockets.get("t1")?.length, 2));
	const reattached = sockets.get("t1")!.at(-1)!;
	reattached.tell({ type: "screen", screen: 1, cols: 80, rows: 24, created: 1000 });
	reattached.output("https://pi.example/after\r\n");
	await waitFor(() => assert.ok(stateOf("t1") === "live" && screenOf("t1").textContent?.includes("pi.example/after")));

	// Switching away with a hovered mouse and returning to the kept session forgets the old pointer position.
	screenOf("t1").dispatchEvent(new PointerEvent("pointermove", { bubbles: true, pointerType: "mouse", ...onLink }));
	await openWith("t2", "plain text\r\n");
	const backRoute = { value: "t1", inner: [], go: stay, replace: stay };
	page.render(<TerminalPage focus={null} path={[]} root={null} route={backRoute} />);
	await waitFor(() => assert.equal(stateOf("t1"), "live"));
	assert.equal(sockets.get("t1")?.length, 2, "returned to the kept session without reattaching");
	document.dispatchEvent(new KeyboardEvent("keydown", { key: "Control", ctrlKey: true }));
	await new Promise<void>((resolve) => setImmediate(resolve));
	await new Promise<void>((resolve) => setImmediate(resolve));
	assert.equal(stripKind(), null, "returning to a kept terminal forgets the old pointer position");
	document.dispatchEvent(new KeyboardEvent("keyup", { key: "Control" }));
	assert.deepEqual(page.errors, []);
});
