// The selection of a terminal and what writes the clipboard: the mouse selects over the whole history by Ghostty's rules,
// the selection follows its text while output goes on, typing ends it, a finger's selection in the browser is the same
// one, OSC 52 writes only when every byte arrives live in a terminal that shows, up to 1 MB without answering reads, and
// the Copy of a refused write writes that text.
// Ctrl+V gives the program a picture of the clipboard as a path, and is a key without one.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { afterEach, beforeEach, it, mock } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import { slotOf } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import { CopyOnSelect, ProgramsCopy } from "../copy-switch.tsx";
import { kept } from "../kept.ts";
import { CLIPBOARD_MAX } from "../osc52.ts";
import { HcTerminals } from "../own.ts";
import { INPUT_HEAD, type PageMessage, type ServerMessage } from "../socket-protocol.ts";
import { spare } from "../spare.ts";
import { TerminalPage } from "../terminal-page.tsx";
import web from "../web.tsx";
import { rowsOf, selectedInRows, selectInRows, standInSelection } from "./shadow-rows.ts";

const browserSocket = globalThis.WebSocket;
const stay = () => {};
const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
const settle = () => nextFrame().then(nextFrame);

let page: PageStandIns;
let sockets: Map<string, StandInSocket[]>;
let spares: StandInSocket[];
let typed: Map<string, string>;
let clipboardWrites: string[];
/** Answers the upload of a file with its place on the machine of the terminal. */
let stored: PromiseWithResolvers<void>;
let clipboardShouldRefuse: boolean;
let clipboardDescriptor: PropertyDescriptor | undefined;
let sizeProps: (readonly [key: "clientWidth" | "clientHeight", desc: PropertyDescriptor | undefined])[];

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
			typed.set(this.address, (typed.get(this.address) ?? "") + new TextDecoder().decode(data.subarray(INPUT_HEAD)));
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

class StandInClipboardEvent extends Event {
	readonly clipboardData: unknown;

	constructor(type: string, init: EventInit & { readonly clipboardData: unknown }) {
		super(type, init);
		this.clipboardData = init.clipboardData;
	}
}

function pasteAt(target: Element, text: string): void {
	const clipboardData = { types: ["text/plain"], files: [], items: [], getData: () => text };
	target.dispatchEvent(new StandInClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData }));
}

const termEl = (address: string, sub = "") => document.querySelector(`[data-hc-terminal="${address}"]${sub}`);
const stateOf = (address: string) => termEl(address)?.getAttribute("data-hc-terminal-state");
const screenOf = (address: string) => termEl(address, " [data-hc-terminal-screen]") as HTMLElement;
const fieldOf = (address: string) => termEl(address, " textarea") as HTMLTextAreaElement;
const noteOf = () =>
	document.querySelector("[data-hc-terminal-copy-note]")?.getAttribute("data-hc-terminal-copy-note") ?? null;
const clickButton = (selector: string) => page.user.click(document.querySelector<HTMLButtonElement>(selector)!);
const renderAddress = (address: string) => {
	const route = { value: address, inner: [], go: stay, replace: stay };
	page.render(<TerminalPage focus={null} path={[]} root={null} route={route} />);
};

async function openLive(address: string, initialOutput?: string): Promise<StandInSocket> {
	const before = sockets.get(address)?.length ?? 0;
	renderAddress(address);
	await waitFor(() => assert.equal(sockets.get(address)?.length ?? 0, before + 1));
	const socket = sockets.get(address)!.at(-1)!;
	socket.tell({ type: "screen", screen: 1, cols: 80, rows: 24, created: 1000 });
	if (initialOutput !== undefined) socket.output(initialOutput);
	await waitFor(() => assert.equal(stateOf(address), "live"));
	return socket;
}

/** The middle of a cell: in jsdom each is 8 by 16 pixels, and the rows start at 0, 0. A half more is its right part. */
const at = (column: number, row: number) => ({ clientX: column * 8 + 4, clientY: row * 16 + 8 });

type Mouse = { readonly shiftKey?: boolean; readonly pointerType?: "mouse" | "touch" };

function pointer(address: string, type: string, place: ReturnType<typeof at>, mouse: Mouse = {}): void {
	const buttons = type === "pointerup" ? 0 : 1;
	const init = { bubbles: true, cancelable: true, button: 0, buttons, pointerId: 1, pointerType: "mouse" };
	screenOf(address).dispatchEvent(new PointerEvent(type, { ...init, ...place, ...mouse }));
}

/** A drag from the left edge of the cell `from` to the right edge of the cell `to`. */
function drag(address: string, from: readonly [number, number], to: readonly [number, number], mouse?: Mouse): void {
	const start = at(...from);
	const end = at(...to);
	pointer(address, "pointerdown", { ...start, clientX: start.clientX - 3 }, mouse);
	pointer(address, "pointermove", { ...end, clientX: end.clientX + 3 }, mouse);
	pointer(address, "pointerup", { ...end, clientX: end.clientX + 3 }, mouse);
}

function clicks(address: string, count: number, place: ReturnType<typeof at>, mouse?: Mouse): void {
	for (let i = 0; i < count; i++) {
		pointer(address, "pointerdown", place, mouse);
		pointer(address, "pointerup", place, mouse);
	}
}

/** The browser's selection by a long press: characters of one drawn row. */
function longPress(address: string, row: number, from: number, to: number): void {
	pointer(address, "pointerdown", at(from, row), { pointerType: "touch" });
	const text = rowsOf(address)!.firstElementChild!.children[row]!.firstChild!.firstChild!;
	selectInRows(text, from, text, to);
}

/** The text that is marked as selected on the screen. */
const marked = () =>
	[...document.querySelectorAll("[data-hc-terminal-screen]")]
		.flatMap((screen) => [...screen.shadowRoot!.querySelectorAll("span")])
		.filter((span) => span.style.background.includes("--term-selection"))
		.map((span) => span.textContent)
		.join("");
const isSelected = () => marked() !== "";
/** Whether the page offers to copy what is selected. */
const offersCopy = () => document.querySelector("[data-hc-terminal-copy]") !== null;
const shows = (address: string, text: string) =>
	waitFor(() => assert.ok(rowsOf(address)?.textContent?.includes(text), text));
const copied = (...texts: readonly string[]) =>
	waitFor(() => assert.deepEqual(clipboardWrites, texts)).then(() => clipboardWrites.splice(0));

async function refuseOsc52(socket: StandInSocket, address: string): Promise<void> {
	fieldOf(address).focus();
	clipboardShouldRefuse = true;
	socket.output("\x1b]52;c;b2xk\x07");
	await waitFor(() => assert.equal(noteOf(), "refused"));
}

beforeEach(async () => {
	sockets = new Map();
	spares = [];
	typed = new Map();
	clipboardWrites = [];
	stored = Promise.withResolvers();
	clipboardShouldRefuse = false;
	const wasm = await readFile(new URL("../engine/vendor/ghostty/ghostty-vt.wasm", import.meta.url));
	mock.method(globalThis, "fetch", async (_url: string, init?: RequestInit) => {
		if (init?.method !== "PUT") return new Response(wasm);
		await stored.promise;
		return Response.json({ kind: "put", path: "/run/hc/image.png" });
	});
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
								place: async () => ({ url: "/put" }),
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
	standInSelection();
	Object.defineProperty(document, "fonts", {
		configurable: true,
		value: Object.assign(new window.EventTarget(), { check: () => true }),
	});
	mock.method(document, "hasFocus", () => true);
	clipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, "clipboard");
	Object.defineProperty(navigator, "clipboard", {
		configurable: true,
		value: {
			writeText: async (text: string) => {
				if (clipboardShouldRefuse) throw new DOMException("refused", "NotAllowedError");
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
	for (const [key, desc] of sizeProps) if (desc !== undefined) Object.defineProperty(HTMLElement.prototype, key, desc);
});

it("copies what a drag selects over more than one screen of history, and keeps the focus in the field", async () => {
	const lines = Array.from({ length: 200 }, (_, index) => `line ${index} of the history`);
	await openLive("t1", lines.join("\r\n"));
	await shows("t1", "line 199");
	const field = fieldOf("t1");
	field.focus();

	// From the last row up over the edge: the rows go on, five at most at a time.
	pointer("t1", "pointerdown", { clientX: 21 * 8, clientY: 23 * 16 + 8 });
	pointer("t1", "pointermove", { clientX: 1, clientY: -200 });
	await shows("t1", "line 100 ");
	pointer("t1", "pointermove", { clientX: 1, clientY: 1 });
	const first = Number(/line (\d+)/.exec(rowsOf("t1")!.firstElementChild!.children[0]!.textContent!)![1]);
	pointer("t1", "pointerup", { clientX: 1, clientY: 1 });
	await copied([...lines.slice(first, 199), lines[199]!.slice(0, 21)].join("\n"));
	assert.ok(first <= 100, `${first}`);
	assert.ok(document.activeElement === field);

	assert.deepEqual(page.errors, []);
});

it("copies with a key one time and ends the selection, so the next press goes to the program", async () => {
	await openLive("t1", "HELLO WORLD");
	await shows("t1", "HELLO");
	const field = fieldOf("t1");
	field.focus();
	drag("t1", [0, 0], [4, 0]);
	await copied("HELLO");
	assert.ok(!offersCopy(), "it is copied already");

	const insert = { key: "Insert", code: "Insert", ctrlKey: true, bubbles: true, cancelable: true };
	const press = (repeat = false) => field.dispatchEvent(new KeyboardEvent("keydown", { ...insert, repeat }));
	press();
	press(true);
	field.dispatchEvent(new KeyboardEvent("keyup", insert));
	await copied("HELLO");
	await waitFor(() => assert.ok(!isSelected()));
	assert.equal(typed.get("t1") ?? "", "", "the program gets nothing of the press that copied, also while it is held");
	press();
	assert.equal(typed.get("t1"), "\x1b[2;5~");
	assert.deepEqual([clipboardWrites, page.errors], [[], []]);
});

it("selects the screen and its history when a menu selects all in the field, and copies nothing", async () => {
	const lines = Array.from({ length: 200 }, (_, index) => `line ${index} of the history`);
	await openLive("t1", lines.join("\r\n"));
	await shows("t1", "line 199");
	assert.ok(!rowsOf("t1")!.textContent!.includes(lines[0]!), "the first line is in the history only");
	assert.equal(fieldOf("t1").dispatchEvent(new Event("selectstart", { bubbles: true, cancelable: true })), false);
	await waitFor(() => assert.ok(isSelected() && offersCopy()));
	assert.deepEqual(clipboardWrites, []);
	const insert = { key: "Insert", code: "Insert", ctrlKey: true, bubbles: true, cancelable: true };
	fieldOf("t1").dispatchEvent(new KeyboardEvent("keydown", insert));
	await copied(lines.join("\n"));
	assert.deepEqual(page.errors, []);
});

it("draws output while text is selected, and the selection follows its text until the person types", async () => {
	const t1 = await openLive("t1", "first\r\nHELLO WORLD\r\nlast");
	await shows("t1", "last");
	pointer("t1", "pointerdown", { clientX: 1, clientY: 24 });
	pointer("t1", "pointermove", { clientX: 5 * 8 - 1, clientY: 24 });

	// Output goes on during the drag and after it, further than the screen.
	t1.output("\r\nduring the drag");
	await shows("t1", "during the drag");
	pointer("t1", "pointerup", { clientX: 5 * 8 - 1, clientY: 24 });
	await copied("HELLO");
	t1.output("\r\nmore".repeat(100));
	t1.output("\r\nthe end");
	await shows("t1", "the end");
	assert.ok(!rowsOf("t1")!.textContent!.includes("HELLO"));
	screenOf("t1").dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: -101 * 16 }));
	await waitFor(() => assert.equal(marked(), "HELLO"));

	fieldOf("t1").focus();
	await page.user.keyboard("x");
	assert.equal(typed.get("t1"), "x");
	await waitFor(() => assert.ok(!isSelected()));
	assert.deepEqual([clipboardWrites, page.errors], [[], []]);
});

it("takes a word with two clicks and a line with its wrapped rows with three, and moves the end with Shift", async () => {
	const long = `cd /srv/a-b_c.d; ${"W".repeat(80)}`;
	await openLive("t1", `${long}  \r\n█▀▄ │ 漢字 e\u0301\r\nnext`);
	await shows("t1", "next");

	clicks("t1", 2, at(5, 0));
	await copied("/srv/a-b_c.d");
	// The second click of the three takes the word, as it stands over the end of the row.
	clicks("t1", 3, at(5, 1));
	await copied("W".repeat(80), long);

	// Every character as the program wrote it, a wide one time.
	drag("t1", [0, 2], [11, 2]);
	await copied("█▀▄ │ 漢字 e\u0301");
	// From the second cell of the wide one: it is copied, so it is marked.
	drag("t1", [7, 2], [9, 2]);
	await copied("漢字");
	await waitFor(() => assert.equal(marked(), "漢字"));
	drag("t1", [0, 3], [1, 3]);
	await copied("ne");
	clicks("t1", 1, at(3, 3), { shiftKey: true });
	await copied("next");

	// A click ends it and copies nothing, and nor do blanks.
	clicks("t1", 1, at(1, 0));
	await waitFor(() => assert.ok(!isSelected()));
	drag("t1", [3, 10], [9, 12]);
	await settle();
	assert.deepEqual([clipboardWrites, page.errors], [[], []]);
});

it("leaves the mouse to a program that uses it, and selects with Shift", async () => {
	await openLive("t1", "\x1b[?1002h\x1b[?1006hHELLO WORLD");
	await shows("t1", "HELLO");
	const reports = () => typed.get("t1") ?? "";

	drag("t1", [0, 0], [4, 0], { shiftKey: true });
	await copied("HELLO");
	assert.equal(reports(), "", "the program hears nothing of it");
	await waitFor(() => assert.ok(isSelected()));

	drag("t1", [0, 0], [4, 0]);
	await waitFor(() => assert.ok(!isSelected(), "a press of the program ends the selection"));
	assert.ok(reports().startsWith("\x1b[<0;1;1M"));
	assert.deepEqual([clipboardWrites, page.errors], [[], []]);
});

it("copies what a finger selected, also after output moved it, and a tap ends it", async () => {
	const t1 = await openLive("t1", "one\r\nHELLO WORLD");
	await shows("t1", "HELLO");
	longPress("t1", 1, 0, 5);
	await settle();
	assert.equal(selectedInRows(), "HELLO", "the browser keeps its selection and its menu");
	assert.deepEqual(clipboardWrites, []);

	t1.output("\r\nmore".repeat(40));
	await shows("t1", "more");
	await clickButton("[data-hc-terminal-copy]");
	await copied("HELLO");
	await waitFor(() => assert.ok(!offersCopy()));
	screenOf("t1").dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: -40 * 16 }));
	await waitFor(() => assert.equal(marked(), "HELLO"));
	pointer("t1", "pointerdown", at(2, 2), { pointerType: "touch" });
	await waitFor(() => assert.ok(!isSelected()));
	assert.deepEqual(page.errors, []);
});

it("gives the browser's own Copy what a long press selected over two rows, without the padding of the rows", async () => {
	await openLive("t1", "HELLO WORLD\r\nsecond line");
	await shows("t1", "second");
	pointer("t1", "pointerdown", at(6, 0), { pointerType: "touch" });
	const [first, second] = rowsOf("t1")!.firstElementChild!.children;
	selectInRows(first!.firstChild!.firstChild!, 6, second!.firstChild!.firstChild!, 6);
	const written = new Map<string, string>();
	const clipboardData = { setData: (type: string, text: string) => written.set(type, text) };
	const copy = new StandInClipboardEvent("copy", { bubbles: true, cancelable: true, clipboardData });
	document.body.dispatchEvent(copy);
	assert.deepEqual([...written], [["text/plain", "WORLD\nsecond"]]);
	assert.ok(copy.defaultPrevented);
	assert.match(selectedInRows(), /^WORLD *second$/);
	assert.deepEqual(page.errors, []);
});

it("draws the rows where no style rule of the page reaches them, all terminals with one sheet", async () => {
	await openLive("t1", "HELLO");
	await shows("t1", "HELLO");
	const sheets = rowsOf("t1")!.adoptedStyleSheets;
	assert.ok(sheets[0]);
	assert.ok(!screenOf("t1").textContent!.includes("HELLO"));
	await openLive("t2", "WORLD");
	assert.equal(rowsOf("t2")!.adoptedStyleSheets[0], sheets[0]);
	assert.deepEqual(page.errors, []);
});

it("offers Copy when the browser refuses a write, for the refused text", async () => {
	const t1 = await openLive("t1", "HELLO WORLD");
	await shows("t1", "HELLO");
	clipboardShouldRefuse = true;
	drag("t1", [6, 0], [10, 0]);
	await waitFor(() => assert.equal(noteOf(), "refused"));
	clipboardShouldRefuse = false;
	await clickButton("[data-hc-terminal-copy-retry]");
	await copied("WORLD");
	assert.equal(noteOf(), null);

	// With copying off a selection alone writes nothing, and Copy of the note writes the text of the program.
	slotOf(page.host, CopyOnSelect).set(false);
	await waitFor(() => assert.equal(slotOf(page.host, CopyOnSelect).read(), false));
	drag("t1", [0, 0], [2, 0]);
	await settle();
	assert.deepEqual(clipboardWrites, []);
	assert.ok(offersCopy());
	await refuseOsc52(t1, "t1");
	clipboardShouldRefuse = false;
	await clickButton("[data-hc-terminal-copy-retry]");
	await copied("old");
	// A new selection takes the place of the refused text.
	await refuseOsc52(t1, "t1");
	clipboardShouldRefuse = false;
	drag("t1", [8, 0], [10, 0]);
	await waitFor(() => assert.equal(noteOf(), null));

	// Hiding the tab forgets the refused text.
	await refuseOsc52(t1, "t1");
	let visible: DocumentVisibilityState = "hidden";
	mock.getter(document, "visibilityState", () => visible);
	for (const next of ["hidden", "visible"] as const) {
		visible = next;
		document.dispatchEvent(new Event("visibilitychange"));
		await settle();
	}
	assert.ok(document.querySelector("[data-hc-terminal-copy-retry]") === null);
	assert.deepEqual(page.errors, []);
});

/** Ctrl+V in the field, and the paste that a browser gives with it. Answers whether the browser was left to paste. */
function pressCtrlV(
	field: HTMLTextAreaElement,
	clipboard: { readonly text?: string; readonly files?: readonly File[] },
) {
	const press = { key: "v", code: "KeyV", ctrlKey: true, bubbles: true, cancelable: true };
	const pastes = field.dispatchEvent(new KeyboardEvent("keydown", press));
	const { text = "", files = [] } = clipboard;
	const types = [...(text === "" ? [] : ["text/plain"]), ...(files.length === 0 ? [] : ["Files"])];
	const clipboardData = { types, files, items: [], getData: () => text };
	if (pastes)
		field.dispatchEvent(new StandInClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData }));
	return pastes;
}

const pressKey = (field: HTMLTextAreaElement, key: string) =>
	field.dispatchEvent(new KeyboardEvent("keydown", { key, code: key, bubbles: true, cancelable: true }));

it("gives a picture on Ctrl+V to the program as a path before the keys that follow, and is a key without one", async () => {
	await openLive("t1");
	const field = fieldOf("t1");
	field.focus();
	typed.set("t1", "");
	assert.equal(pressCtrlV(field, { text: "words" }), true);
	pressKey(field, "Enter");
	assert.equal(typed.get("t1"), "\x16\r", "with a text it is a key, and nothing of the text is typed");

	typed.set("t1", "");
	pressCtrlV(field, { files: [new File(["png"], "image.png", { type: "image/png" })] });
	pressKey(field, "Enter");
	await settle();
	assert.equal(typed.get("t1"), "", "the key after it waits for the path");
	stored.resolve();
	await waitFor(() => assert.equal(typed.get("t1"), "/run/hc/image.png \r"));

	// A browser that gives no paste at all.
	typed.set("t1", "");
	field.dispatchEvent(new KeyboardEvent("keydown", { key: "v", code: "KeyV", ctrlKey: true, cancelable: true }));
	await waitFor(() => assert.equal(typed.get("t1"), "\x16"));
	assert.deepEqual(page.errors, []);
});

it("types a line end of Windows as one Enter", async () => {
	await openLive("t1");
	fieldOf("t1").focus();
	typed.set("t1", "");
	pasteAt(fieldOf("t1"), "one\r\ntwo\nthree");
	assert.equal(typed.get("t1"), "one\rtwo\rthree");
});

it("handles live OSC 52 writes of a terminal that shows, never answers reads, and drops invalid payloads", async () => {
	const t1 = await openLive("t1");
	const field = fieldOf("t1");
	field.focus();

	// Live BEL, frame-separated split ST, and leading BOM write cleanly and show "Copied".
	t1.output("\x1b]52;c;aGVsbG8=\x07");
	await waitFor(() =>
		assert.ok(clipboardWrites[0] === "hello" && document.querySelector("[data-hc-terminal-copied]") !== null),
	);
	t1.output("\x1b]52;;d29y");
	await nextFrame();
	t1.output("bGQ=\x1b\\");
	await waitFor(() => assert.deepEqual(clipboardWrites, ["hello", "world"]));
	// A write without a text, after others in one stream, empties the clipboard.
	const expected = ["hello", "world", "", "\ufeffhi"];
	t1.output("\x1b]52;c;\x07");
	await waitFor(() => assert.equal(clipboardWrites.length, 3));
	t1.output("\x1b]52;c;77u/aGk=\x07");
	await waitFor(() => assert.equal(clipboardWrites.length, 4));
	assert.equal(clipboardWrites[3], "\ufeffhi", "leading UTF-8 BOM stays in decoded OSC 52 text");
	// OSC 52 read (`?`) is never answered; invalid payloads are silently dropped.
	typed.set("t1", "");
	t1.output("\x1b]52;c;?\x07\x1b]52;;?\x1b\\\x1b]52;c;not!base64\x07\x1b]52;c;//4=\x07\x1b]52;z;aGk=\x07");
	await settle();
	assert.equal(typed.get("t1"), "", "OSC 52 read sends zero bytes to the program");
	assert.deepEqual([clipboardWrites, noteOf()], [expected, null]);
	// Over 1 MB: nothing written, short line explains why.
	t1.output(`\x1b]52;c;${"YWFh".repeat(Math.ceil((CLIPBOARD_MAX + 1) / 3))}\x07`);
	await waitFor(() => assert.equal(noteOf(), "large"));

	// Shown without the focus: it writes too.
	field.blur();
	t1.output("\x1b]52;c;c2hvd24=\x07");
	expected.push("shown");
	await waitFor(() => assert.deepEqual(clipboardWrites, expected));

	// Covered by another view: nothing, also when it has the focus.
	field.focus();
	const wrong = "\x1b]52;c;d3Jvbmc=\x07";
	const covered = mock.getter(HTMLElement.prototype, "clientWidth", () => 0);
	t1.output(wrong);
	await settle();
	covered.mock.restore();
	assert.deepEqual(clipboardWrites, expected);

	// Turned off by the person.
	slotOf(page.host, ProgramsCopy).set(false);
	await waitFor(() => assert.equal(slotOf(page.host, ProgramsCopy).read(), false));
	await settle();
	t1.output(wrong);
	await settle();
	assert.deepEqual(clipboardWrites, expected);
	slotOf(page.host, ProgramsCopy).set(true);
	await settle();

	// Hidden page: nothing written, short line explains why.
	mock.getter(document, "visibilityState", () => "hidden");
	t1.output("\x1b]52;c;aGlkZGVu\x07");
	await waitFor(() => assert.equal(noteOf(), "hidden"));
	assert.deepEqual(clipboardWrites, expected);
	assert.deepEqual(page.errors, []);
});

it("ignores replayed output across attach and kept switches, and copies a live write after a repaint", async () => {
	// Initial connection replay writes nothing; a live write behind a repaint in one frame copies.
	const t1 = await openLive("t1", "INIT\x1b]52;c;cmVwbGF5MQ==\x07");
	fieldOf("t1").focus();
	await settle();
	assert.deepEqual(clipboardWrites, [], "initial connection replay never writes");

	t1.output("\x18\x1b[!p\x1b[HAFTER\x1b[?9001l\x1b]52;c;cmlnaHQ=\x07");
	await waitFor(() => assert.ok(rowsOf("t1")?.textContent?.includes("AFTER")));
	assert.deepEqual(clipboardWrites.splice(0), ["right"], "live write behind repaint in one frame copies");

	// Kept terminal receiving OSC 52, or opening ESC before returning, or ST `\` after parking, writes nothing silently.
	await openLive("t2");
	t1.output("\x1b]52;c;a2VwdA==\x07BACK\x1b");
	renderAddress("t1");
	await waitFor(() => assert.ok(stateOf("t1") === "live" && rowsOf("t1")?.textContent?.includes("BACK")));
	fieldOf("t1").focus();
	t1.output("]52;c;d3Jvbmc=\x07");
	await settle();
	assert.deepEqual([clipboardWrites, noteOf()], [[], null], "replayed OSC 52 and ESC before switch never write");
	t1.output("\x1b]52;c;d3Jvbmc=\x1b");
	await settle();
	await openLive("t3");
	t1.output("\\");
	renderAddress("t1");
	await waitFor(() => assert.equal(stateOf("t1"), "live"));
	await settle();
	assert.deepEqual([clipboardWrites, noteOf()], [[], null], "replayed ST terminator never writes");

	// Live OSC 52 after return still writes cleanly.
	fieldOf("t1").focus();
	t1.output("\x1b]52;c;bGl2ZQ==\x07");
	await waitFor(() => assert.deepEqual(clipboardWrites, ["live"]));
	assert.deepEqual(page.errors, []);
});
