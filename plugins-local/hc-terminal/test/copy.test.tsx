// Clipboard writes from terminal mouse selections and OSC 52 output: selection end copies wrapped lines cleanly, clicks
// and blank selections and hold expiry never touch the clipboard, OSC 52 writes only when every byte arrives live,
// focused, and visible up to 1 MB without answering reads, and browser refusals stay bound to the current selection.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { afterEach, beforeEach, it, mock } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import { slotOf } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import { CopyOnSelect } from "../copy-switch.tsx";
import { kept } from "../kept.ts";
import { CLIPBOARD_MAX } from "../osc52.ts";
import { HcTerminals } from "../own.ts";
import { INPUT_HEAD, type PageMessage, type ServerMessage } from "../socket-protocol.ts";
import { spare } from "../spare.ts";
import { TerminalPage } from "../terminal-page.tsx";
import web from "../web.tsx";

const browserSocket = globalThis.WebSocket;
const stay = () => {};
const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
const settle = () => nextFrame().then(nextFrame);

let page: PageStandIns;
let sockets: Map<string, StandInSocket[]>;
let spares: StandInSocket[];
let typed: Map<string, string>;
let clipboardWrites: string[];
let clipboardShouldRefuse: boolean;
let clipboardDescriptor: PropertyDescriptor | undefined;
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

type RowSpan = readonly [number, number, number?, number?];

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

/** Selects text across terminal rows; optionally notifies `selectionchange` immediately. */
function selectRows(address: string, [startRow, endRow, startOff = 0, endOff]: RowSpan, notify = true): void {
	const rows = screenOf(address).firstElementChild?.children;
	assert.ok(rows !== undefined && rows.length > endRow);
	const firstText = rows[startRow]!.firstChild?.firstChild ?? rows[startRow]!;
	const lastText = rows[endRow]!.firstChild?.firstChild ?? rows[endRow]!;
	const range = document.createRange();
	range.setStart(firstText, startOff);
	const maxEnd = lastText.nodeType === Node.TEXT_NODE ? (lastText.nodeValue?.length ?? 0) : lastText.childNodes.length;
	range.setEnd(lastText, endOff ?? maxEnd);
	const selection = window.getSelection()!;
	selection.removeAllRanges();
	selection.addRange(range);
	if (notify) document.dispatchEvent(new Event("selectionchange"));
}

function clearSelection(): void {
	window.getSelection()?.removeAllRanges();
	document.dispatchEvent(new Event("selectionchange"));
}

/** Runs a mouse or touch selection gesture; dispatches `selectionchange` after `mouseup` as a browser does. */
async function gesture(
	address: string,
	{
		pointerType = "mouse",
		from: [x0, y0] = [10, 10],
		to: [x1, y1] = [80, 10],
		rows,
		clearBefore = true,
		beforeSelect,
	}: {
		readonly pointerType?: "mouse" | "touch";
		readonly from?: readonly [number, number];
		readonly to?: readonly [number, number];
		readonly rows?: RowSpan;
		readonly clearBefore?: boolean;
		readonly beforeSelect?: () => Promise<void> | void;
	} = {},
): Promise<void> {
	const base = { bubbles: true, pointerId: pointerId++, pointerType };
	if (clearBefore) window.getSelection()?.removeAllRanges();
	screenOf(address).dispatchEvent(
		new PointerEvent("pointerdown", { ...base, cancelable: true, button: 0, clientX: x0, clientY: y0 }),
	);
	await beforeSelect?.();
	if (rows !== undefined) selectRows(address, rows, false);
	if (x1 !== x0 || y1 !== y0)
		window.dispatchEvent(new PointerEvent("pointermove", { ...base, clientX: x1, clientY: y1 }));
	window.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, button: 0, detail: 1, clientX: x1, clientY: y1 }));
	if (rows !== undefined) document.dispatchEvent(new Event("selectionchange"));
}

async function refuseOsc52(socket: StandInSocket, address: string, clear = true): Promise<void> {
	if (clear) clearSelection();
	if (clear) fieldOf(address).focus();
	clipboardShouldRefuse = true;
	socket.output("\x1b]52;c;b2xk\x07");
	await waitFor(() => assert.equal(noteOf(), "refused"));
}

beforeEach(async () => {
	sockets = new Map();
	spares = [];
	typed = new Map();
	clipboardWrites = [];
	clipboardShouldRefuse = false;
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

it("copies selected output during competing output, skips touch and off setting, and keeps Copy on the current selection", async () => {
	const t1 = await openLive("t1");
	const wrapped = `${"W".repeat(80)}TAIL`;
	t1.output(wrapped);
	await waitFor(() => assert.ok(screenOf("t1").textContent?.includes("TAIL")));

	// Drag across the wrapped line while competing output arrives mid-drag; trailing selectionchange keeps Copied.
	await gesture("t1", {
		rows: [0, 1, 0, 4],
		to: [80, 26],
		beforeSelect: () => {
			t1.output("\x1b[2J\x1b[HHELLO WORLD\r\n");
			return settle();
		},
	});
	await waitFor(() => assert.equal(clipboardWrites.length, 1));
	assert.equal(clipboardWrites[0], wrapped, "drag hold keeps original rows during output");
	await settle();
	assert.ok(document.querySelector("[data-hc-terminal-copied]") !== null, "trailing selectionchange keeps Copied");

	// Release selection so "HELLO WORLD" draws; touch runs while copy-on-select is known to be on and never auto-copies.
	clearSelection();
	await waitFor(() => assert.ok(screenOf("t1").textContent?.includes("HELLO WORLD")));
	await gesture("t1", { pointerType: "touch", rows: [0, 0, 0, 5], to: [50, 10] });
	await settle();
	assert.equal(clipboardWrites.length, 1, "touch never auto-copies");

	// Browser refusal offers a retry Copy button that writes refused text inside its own press.
	clipboardShouldRefuse = true;
	await gesture("t1", { rows: [0, 0, 0, 5], to: [50, 10] });
	await waitFor(() => assert.equal(noteOf(), "refused"));
	assert.equal(clipboardWrites.length, 1, "refused write does not reach clipboard");
	clearSelection();
	clipboardShouldRefuse = false;
	await clickButton("[data-hc-terminal-copy-retry]");
	await waitFor(() => assert.deepEqual([clipboardWrites, noteOf()], [[wrapped, "HELLO"], null]));

	// Setting off skips auto-copy; retry prefers an active selection over a refused OSC 52 write.
	slotOf(page.host, CopyOnSelect).set(false);
	await waitFor(() => assert.equal(slotOf(page.host, CopyOnSelect).read(), false));
	fieldOf("t1").focus();
	await gesture("t1", { rows: [0, 0, 0, 3], to: [40, 10] });
	await settle();
	assert.equal(clipboardWrites.length, 2, "setting off skips automatic selection copy");
	await refuseOsc52(t1, "t1", false);
	clipboardShouldRefuse = false;
	await clickButton("[data-hc-terminal-copy-retry]");
	await waitFor(() => assert.equal(clipboardWrites.length, 3));
	assert.equal(clipboardWrites[2], "HEL", "retry prefers current selection");
	// A new selection clears a stale OSC 52 refusal so Copy copies the new selection.
	await refuseOsc52(t1, "t1");
	clipboardShouldRefuse = false;
	await gesture("t1", { rows: [0, 0, 0, 5], to: [50, 10] });
	await settle();
	assert.equal(noteOf(), null, "new selection clears stale refused notice");
	await clickButton("[data-hc-terminal-copy]");
	await waitFor(() => assert.equal(clipboardWrites.length, 4));
	assert.equal(clipboardWrites[3], "HELLO", "Copy uses selection");

	// Hiding the tab clears a refused write and its button so returning leaves no stale Copy button.
	await refuseOsc52(t1, "t1");
	let visible: DocumentVisibilityState = "hidden";
	mock.getter(document, "visibilityState", () => visible);
	for (const next of ["hidden", "visible"] as const) {
		visible = next;
		document.dispatchEvent(new Event("visibilitychange"));
		await settle();
	}
	assert.ok(document.querySelector("[data-hc-terminal-copy-retry]") === null, "tab hide clears stale retry button");
	assert.deepEqual(page.errors, []);
});

it("never overwrites the clipboard on a click, a blank-only selection, or the 15 s end of the hold", async () => {
	const t1 = await openLive("t1");
	t1.output("HELLO WORLD\r\n\r\nNEXT\r\n");
	await waitFor(() => assert.ok(screenOf("t1").textContent?.includes("NEXT")));

	// Plain click and click inside an existing selection never write.
	await gesture("t1", { from: [12, 10], to: [12, 10] });
	assert.deepEqual(clipboardWrites, [], "plain click never writes");
	selectRows("t1", [0, 0, 0, 5]);
	await gesture("t1", { clearBefore: false, from: [12, 10], to: [12, 10] });
	assert.deepEqual(clipboardWrites, [], "click inside existing selection never writes");

	// Single and multi-row blank padding selections never auto-copy, while manual Copy still copies and inner empty lines stay.
	await gesture("t1", { rows: [4, 4, 0, 10], from: [10, 60], to: [90, 60] });
	await gesture("t1", { rows: [4, 5, 0, 5], from: [10, 60], to: [60, 76] });
	await settle();
	assert.deepEqual(clipboardWrites, [], "blank padding selection never auto-copies");
	await clickButton("[data-hc-terminal-copy]");
	await waitFor(() => assert.deepEqual(clipboardWrites, ["\n"]));
	await gesture("t1", { rows: [0, 2, 0, 4], from: [10, 10], to: [60, 42] });
	await waitFor(() => assert.deepEqual(clipboardWrites, ["\n", "HELLO WORLD\n\nNEXT"]));

	// 15 s hold expiry redraws rows without writing to the clipboard.
	mock.timers.enable({ apis: ["setTimeout"] });
	try {
		selectRows("t1", [0, 0, 0, 5]);
		mock.timers.tick(16_000);
		assert.deepEqual(clipboardWrites, ["\n", "HELLO WORLD\n\nNEXT"], "15 s hold expiry never writes");
	} finally {
		mock.timers.reset();
	}
	assert.deepEqual(page.errors, []);
});

it("handles live OSC 52 writes only when every byte arrives focused and visible, never answers reads, and drops invalid payloads", async () => {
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
	const expected = ["hello", "world", "\ufeffhi"];
	t1.output("\x1b]52;c;77u/aGk=\x07");
	await waitFor(() => assert.equal(clipboardWrites.length, 3));
	assert.equal(clipboardWrites[2], "\ufeffhi", "leading UTF-8 BOM stays in decoded OSC 52 text");
	// OSC 52 read (`?`) is never answered; invalid payloads are silently dropped.
	typed.set("t1", "");
	t1.output(
		"\x1b]52;c;?\x07\x1b]52;;?\x1b\\\x1b]52;c;not!base64\x07\x1b]52;c;//4=\x07\x1b]52;z;aGk=\x07\x1b]52;c;\x07",
	);
	await settle();
	assert.equal(typed.get("t1"), "", "OSC 52 read sends zero bytes to the program");
	assert.deepEqual([clipboardWrites, noteOf()], [expected, null]);
	// Over 1 MB: nothing written, short line explains why.
	t1.output(`\x1b]52;c;${"YWFh".repeat(Math.ceil((CLIPBOARD_MAX + 1) / 3))}\x07`);
	await waitFor(() => assert.equal(noteOf(), "large"));

	// Blurred before draw, or unfocused at receipt (whole, payload, or ST `\`): blocked with "unfocused", never writes.
	const wrong = "\x1b]52;c;d3Jvbmc=";
	t1.output(`${wrong}\x07`);
	field.blur();
	await settle();
	assert.deepEqual([clipboardWrites, noteOf()], [expected, "unfocused"], "blur before draw blocks OSC 52 write");
	t1.output(`${wrong}\x07`);
	field.focus();
	await settle();
	assert.deepEqual([clipboardWrites, noteOf()], [expected, "unfocused"], "unfocused at receipt never writes");
	field.blur();
	t1.output(wrong);
	await settle();
	field.focus();
	t1.output("\x07");
	await settle();
	assert.deepEqual(clipboardWrites, expected, "unfocused payload never writes after focus");
	t1.output(`${wrong}\x1b`);
	await settle();
	field.blur();
	t1.output("\\");
	field.focus();
	await settle();
	assert.deepEqual(clipboardWrites, expected, "unfocused ST backslash never writes after focus");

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
	await waitFor(() => assert.ok(screenOf("t1").textContent?.includes("AFTER")));
	assert.deepEqual(clipboardWrites.splice(0), ["right"], "live write behind repaint in one frame copies");

	// Kept terminal receiving OSC 52, or opening ESC before returning, or ST `\` after parking, writes nothing silently.
	await openLive("t2");
	t1.output("\x1b]52;c;a2VwdA==\x07BACK\x1b");
	renderAddress("t1");
	await waitFor(() => assert.ok(stateOf("t1") === "live" && screenOf("t1").textContent?.includes("BACK")));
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
