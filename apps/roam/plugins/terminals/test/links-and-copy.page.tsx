// The selection of a terminal, what writes the clipboard, its pastes, and its links, in a page (`selection-copy.ts`,
// `selection-input.ts`, `clipboard-write.ts`, `osc52.ts`, `sent-files.tsx`, `links.ts`, `terminal-view.tsx`): the mouse
// selects over the whole history by Ghostty's rules, the selection follows its text while output goes on, typing ends it,
// a finger's selection in the browser is the same one, a program writes only live output from the page that types, and
// what is typed behind a file on its way or a read of the clipboard waits for it, and goes with a lost connection. Watchers select, copy and open links without sending input, and
// only http/https links shown before the press open (`javascript:` and hidden-host OSC 8 links are refused).

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context, type EpochMs, ordered } from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { Files } from "@earendil-works/pi-roam/v1/files";
import { DESKTOP, ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, type StandIn, standInRows } from "@earendil-works/pi-roam/v1/testing/page";
import { slotOf, useHeld } from "@earendil-works/pi-roam/v1/web";
import { PaneShown } from "@earendil-works/pi-roam/v1/web/layout";
import { waitFor } from "@testing-library/dom";
import type { TerminalId } from "../contract.ts";
import { CopyOnSelect, ProgramsCopy } from "../copy-switch.ts";
import { type TerminalAccess, TerminalRow, TerminalScreenOrder, Terminals } from "../own.ts";
import type { ServerMessage } from "../socket-protocol.ts";
import { TerminalView } from "../terminal-view.tsx";

const pi = ids.workspace("pi");
const session = ids.session("s1");
const t1 = "t1" as TerminalId;
const m1 = "m1" as MachineId;
const TerminalOrder = ordered(TerminalRow, { key: ["terminal"], order: ["number"] });
const stay = () => {};
const NO_READ = [] as const;
const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
const settle = () => nextFrame().then(nextFrame);
const flush = () =>
	new Promise<void>((resolve) => setImmediate(resolve)).then(
		() => new Promise<void>((resolve) => setImmediate(resolve)),
	);
const wasmPromise = readFile(new URL("../vendor/ghostty/ghostty-vt.wasm", import.meta.url));

function HostedTerminal({ access, shown = true }: { readonly access: TerminalAccess; readonly shown?: boolean }) {
	const hold = useHeld(Terminals, { session }, NO_READ);
	if (hold.kind !== "ready") return null;
	return (
		<PaneShown value={shown}>
			{/* A press focuses the pane's body first, as in the page's layout. */}
			<div
				data-pane-body=""
				data-pane-kept={shown ? undefined : "terminals"}
				onPointerDownCapture={(event) => event.button === 0 && event.currentTarget.focus()}
				tabIndex={-1}
			>
				<TerminalView
					access={access}
					machine={m1}
					offerFit={stay}
					onState={stay}
					run={{ kind: "running" }}
					session={session}
					terminal={t1}
					terminals={hold.held.plain}
				/>
			</div>
		</PaneShown>
	);
}

describe("terminal copy on select and links", () => {
	const browserSocket = globalThis.WebSocket;
	const browserClipboardEvent = globalThis.ClipboardEvent;
	let page: PageStandIns;
	let sockets: StandInSocket[];
	let sentBytes: Uint8Array[];
	let clipboardWrites: string[];
	let clipboardShouldRefuse: boolean;
	let opened: string[];
	/** The uploads asked for, each answered by the test. */
	let uploads: (PromiseWithResolvers<Response> & { readonly signal: AbortSignal })[];
	let filesHeld: boolean;
	let clipboardDescriptor: PropertyDescriptor | undefined;
	let platformDescriptor: PropertyDescriptor | undefined;
	let sizeProps: (readonly [key: "clientWidth" | "clientHeight", desc: PropertyDescriptor | undefined])[];
	let pointerId = 1;

	class StandInSocket {
		static readonly OPEN = 1;
		readyState = 1;
		binaryType = "";
		opened = false;
		onopen: (() => void) | undefined;
		onmessage: ((event: { readonly data: string | ArrayBuffer }) => void) | undefined;
		onclose: ((event: { readonly code: number }) => void) | undefined;

		constructor(_url: string) {
			sockets.push(this);
			setTimeout(() => {
				if (this.readyState !== 1) return;
				this.opened = true;
				this.onopen?.();
			});
		}

		tell(message: ServerMessage): void {
			this.onmessage?.({ data: JSON.stringify(message) });
		}

		output(text: string): void {
			const bytes = new TextEncoder().encode(text);
			this.onmessage?.({ data: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) });
		}

		send(data: string | Uint8Array): void {
			if (data instanceof Uint8Array) sentBytes.push(data.slice());
		}

		close(code = 1000): void {
			if (this.readyState === 3) return;
			this.readyState = 3;
			setTimeout(() => this.onclose?.({ code }));
		}
	}

	class StandInClipboardEvent extends Event {
		readonly clipboardData: unknown;

		constructor(type: string, init: EventInit & { readonly clipboardData: unknown }) {
			super(type, init);
			this.clipboardData = init.clipboardData;
		}
	}

	/** A paste at `target`, as a browser gives it there; jsdom has no `ClipboardEvent` and no `DataTransfer`. */
	function pasteAt(target: Element, text: string, files: readonly File[] = []): void {
		const clipboardData = { types: ["text/plain"], files, items: [], getData: () => text };
		target.dispatchEvent(new StandInClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData }));
	}

	const screenEl = () => document.querySelector("[data-terminal-screen]") as HTMLElement;
	const fieldEl = () => document.querySelector("[data-terminal-input]") as HTMLTextAreaElement;
	const stateOf = () => document.querySelector("[data-terminal]")?.getAttribute("data-terminal-state");
	const linkKind = () => document.querySelector("[data-terminal-link]")?.getAttribute("data-terminal-link") ?? null;
	const noteOf = () =>
		document.querySelector("[data-terminal-copy-note]")?.getAttribute("data-terminal-copy-note") ?? null;
	const cell = (col: number, row: number) => ({ clientX: col * 8 + 4, clientY: row * 16 + 8 });

	function clickAt(
		target: Element,
		point: { readonly clientX: number; readonly clientY: number },
		mods: { readonly ctrlKey?: boolean; readonly shiftKey?: boolean; readonly metaKey?: boolean } = {},
	): void {
		const init = { bubbles: true, cancelable: true, button: 0, ...mods, ...point };
		const pressed = { ...init, pointerId: pointerId++, pointerType: "mouse" };
		target.dispatchEvent(new PointerEvent("pointerdown", { ...pressed, buttons: 1 }));
		target.dispatchEvent(new PointerEvent("pointerup", pressed));
		target.dispatchEvent(new MouseEvent("click", init));
	}

	type Mouse = {
		readonly shiftKey?: boolean;
		readonly button?: number;
		readonly pointerType?: "mouse" | "touch";
	};

	function pointer(type: string, place: ReturnType<typeof cell>, mouse: Mouse = {}): void {
		const buttons = type === "pointerup" ? 0 : 1;
		const init = { bubbles: true, cancelable: true, button: 0, buttons, pointerId, pointerType: "mouse" };
		screenEl().dispatchEvent(new PointerEvent(type, { ...init, ...place, ...mouse }));
	}

	/** A drag from the left edge of the cell `from` to the right edge of the cell `to`. */
	function drag(from: readonly [number, number], to: readonly [number, number], mouse?: Mouse): void {
		const [start, end] = [cell(...from), cell(...to)];
		pointer("pointerdown", { ...start, clientX: start.clientX - 3 }, mouse);
		pointer("pointermove", { ...end, clientX: end.clientX + 3 }, mouse);
		pointer("pointerup", { ...end, clientX: end.clientX + 3 }, mouse);
	}

	function clicks(count: number, place: ReturnType<typeof cell>, mouse?: Mouse): void {
		for (let i = 0; i < count; i++) {
			pointer("pointerdown", place, mouse);
			pointer("pointerup", place, mouse);
		}
	}

	/** A key in the field; whether the browser may go on with it. */
	const press = (init: KeyboardEventInit) =>
		fieldEl().dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }));
	const typedNow = () => sentBytes.map((bytes) => new TextDecoder().decode(bytes)).join("");
	/** What the program got since the last call. */
	const got = () => {
		const text = typedNow();
		sentBytes.length = 0;
		return text;
	};
	/** Waits until the program got `text`, and nothing else: the first input waits for the terminal's size. */
	const gets = (text: string) => waitFor(() => assert.equal(typedNow(), text)).then(got);
	/** The text that is marked as selected on the screen. */
	const marked = () =>
		[...screenEl().querySelectorAll("span")]
			.filter((span) => span.style.background.includes("--term-selection"))
			.map((span) => span.textContent)
			.join("");
	const offersCopy = () => document.querySelector("[data-terminal-copy]") !== null;
	const shows = (text: string) => waitFor(() => assert.ok(screenEl().textContent?.includes(text), text));
	const copied = (...texts: readonly string[]) =>
		waitFor(() => assert.deepEqual(clipboardWrites, texts)).then(() => clipboardWrites.splice(0));

	async function openTerminal(access: TerminalAccess, initial: string): Promise<StandInSocket> {
		const rows = standInRows("terminals", TerminalOrder, [
			{
				terminal: t1,
				number: 1,
				name: "",
				location: { machine: m1, folder: "/home/ada" as never },
				opener: { kind: "server" },
				openedAt: 1000 as EpochMs,
				run: { kind: "running" },
			},
		]);
		const screens = standInRows("screens", TerminalScreenOrder, [
			{ terminal: t1, title: "sh", reachable: true, outputAt: 2000 as EpochMs },
		]);
		const served: StandIn = {
			serve: (host) =>
				host.serve(
					Terminals,
					(_params, _principal, _admitted, self) => ({
						terminals: rows.list(self, "terminals").value as never,
						screens: screens.list(self, "screens").value as never,
						open: async () => assert.fail("unexpected open"),
						attach: async () => ({ url: "/attach/t1" }),
						close: async () => assert.fail("unexpected close"),
						rename: async () => assert.fail("unexpected rename"),
						resize: async () => null,
						theme: async () => null,
					}),
					{ admit: () => constant(allow({})) },
				),
		};
		const files: StandIn = {
			serve: (host) =>
				host.serve(
					Files,
					() => {
						filesHeld = true;
						// The page calls `attach` alone.
						const unused = async () => assert.fail("unexpected call of Files");
						const names = ["refresh", "folder", "makeFolder", "nearestFolder", "info", "search", "complete"];
						const others = [...names, "read", "download", "page", "upload", "entry"].map((name) => [
							name,
							unused,
						]);
						return {
							...Object.fromEntries(others),
							home: constant({ kind: "failed" }),
							access: constant({ kind: "use" }),
							attach: async ({ name }: { readonly name: string }) => ({
								url: "/put",
								path: `/uploads/1-${name}`,
							}),
						} as never;
					},
					{ admit: () => constant(allow({ access: "use" })) },
				),
		};
		page = await pageStandIns(
			{
				tree: { workspace: pi, kind: ids.kind("pi.things.pi"), name: "Root" },
				serve: [rows, screens, served, files],
				viewport: DESKTOP,
			},
			context,
		);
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
		platformDescriptor = Object.getOwnPropertyDescriptor(navigator, "platform");
		Object.defineProperty(navigator, "platform", { configurable: true, value: "Linux x86_64" });
		// jsdom has no fonts.
		Object.defineProperty(document, "fonts", { configurable: true, value: { load: async () => [] } });
		mock.method(window, "open", (url?: string | URL) => {
			if (url !== undefined) opened.push(String(url));
			return null;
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
		page.render(<HostedTerminal access={access} />);
		await waitFor(() => assert.equal(sockets.length, 1));
		const socket = sockets[0]!;
		await waitFor(() => assert.equal(socket.opened, true));
		socket.tell({ type: "snapshot", cols: 80, rows: 24 });
		socket.output(initial);
		await waitFor(() => assert.ok(stateOf() === "connected" && (screenEl().textContent?.trim().length ?? 0) > 0));
		return socket;
	}

	beforeEach(async () => {
		sockets = [];
		sentBytes = [];
		clipboardWrites = [];
		clipboardShouldRefuse = false;
		opened = [];
		uploads = [];
		filesHeld = false;
		pointerId = 1;
		const wasm = await wasmPromise;
		mock.method(globalThis, "fetch", async (_url: string, init?: RequestInit) => {
			if (init?.method !== "PUT") return new Response(wasm);
			const upload = { ...Promise.withResolvers<Response>(), signal: init.signal! };
			uploads.push(upload);
			return await upload.promise;
		});
		globalThis.WebSocket = StandInSocket as unknown as typeof WebSocket;
		globalThis.ClipboardEvent = StandInClipboardEvent as unknown as typeof ClipboardEvent;
	});

	afterEach(async () => {
		for (const socket of sockets) socket.close();
		await page?.close(context);
		mock.restoreAll();
		globalThis.WebSocket = browserSocket;
		globalThis.ClipboardEvent = browserClipboardEvent;
		if (clipboardDescriptor !== undefined) Object.defineProperty(navigator, "clipboard", clipboardDescriptor);
		if (platformDescriptor !== undefined) Object.defineProperty(navigator, "platform", platformDescriptor);
		for (const [key, desc] of sizeProps ?? [])
			if (desc !== undefined) Object.defineProperty(HTMLElement.prototype, key, desc);
	});

	it("copies what a drag selects over more than one screen of history, and keeps the focus in the field", async () => {
		const lines = Array.from({ length: 200 }, (_, index) => `line ${index} of the history`);
		await openTerminal("use", lines.join("\r\n"));
		await shows("line 199");

		// From the last row up over the edge: the rows go on.
		pointer("pointerdown", { clientX: 21 * 8, clientY: 23 * 16 + 8 });
		pointer("pointermove", { clientX: 1, clientY: -200 });
		await shows("line 100 ");
		pointer("pointermove", { clientX: 1, clientY: 1 });
		const first = Number(/line (\d+)/.exec(screenEl().firstElementChild!.children[0]!.textContent!)![1]);
		pointer("pointerup", { clientX: 1, clientY: 1 });
		await copied([...lines.slice(first, 199), lines[199]!.slice(0, 21)].join("\n"));
		assert.ok(first <= 100, `${first}`);
		assert.ok(document.activeElement === fieldEl());

		// A key copies it one time and ends it: the next press goes to the program, a repeat of the first does not.
		const copy = { key: "Insert", code: "Insert", ctrlKey: true };
		press(copy);
		press({ ...copy, repeat: true });
		await copied([...lines.slice(first, 199), lines[199]!.slice(0, 21)].join("\n"));
		assert.equal(got(), "");
		press(copy);
		await gets("\x1b[2;5~");
		assert.deepEqual([clipboardWrites, page.errors], [[], []]);
	});

	it("draws output while text is selected, and the selection follows its text until the person types", async () => {
		const socket = await openTerminal("use", "first\r\nHELLO WORLD\r\nlast");
		pointer("pointerdown", { clientX: 1, clientY: 24 });
		pointer("pointermove", { clientX: 5 * 8 - 1, clientY: 24 });

		// Output goes on during the drag and after it, further than the screen.
		socket.output("\r\nduring the drag");
		await shows("during the drag");
		pointer("pointerup", { clientX: 5 * 8 - 1, clientY: 24 });
		await copied("HELLO");
		socket.output(`${"\r\nmore".repeat(100)}\r\nthe end`);
		await shows("the end");
		assert.ok(!screenEl().textContent?.includes("HELLO"));
		screenEl().dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: -101 * 16 }));
		for (let i = 0; i < 12; i++)
			screenEl().dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: -160 }));
		await waitFor(() => assert.equal(marked(), "HELLO"));

		// The key that ends it is typed.
		await page.user.keyboard("x");
		await gets("x");
		await waitFor(() => assert.equal(marked(), ""));
		assert.deepEqual([clipboardWrites, page.errors], [[], []]);
	});

	it("takes a word with two clicks and a line with its wrapped rows with three, and moves the end with Shift", async () => {
		const long = `cd /srv/a-b_c.d; ${"W".repeat(80)}`;
		await openTerminal("use", `${long}  \r\n█▀▄ │ 漢字 e\u0301\r\nnext`);

		clicks(2, cell(5, 0));
		await copied("/srv/a-b_c.d");
		// The second click of the three takes the word, as it stands over the end of the row.
		clicks(3, cell(5, 1));
		await copied("W".repeat(80), long);

		// Every character as the program wrote it, a wide one time.
		drag([0, 2], [11, 2]);
		await copied("█▀▄ │ 漢字 e\u0301");
		// From the second cell of the wide one: it is copied, so it is marked.
		drag([7, 2], [9, 2]);
		await copied("漢字");
		await waitFor(() => assert.equal(marked(), "漢字"));
		drag([0, 3], [1, 3]);
		await copied("ne");
		clicks(1, cell(3, 3), { shiftKey: true });
		await copied("next");

		// A click ends it and copies nothing, and nor do blanks.
		clicks(1, cell(1, 0));
		drag([3, 10], [9, 12]);
		await settle();
		assert.deepEqual([clipboardWrites, page.errors], [[], []]);
	});

	it("leaves the mouse to a program that uses it, and selects with Shift; the right button opens the menu", async () => {
		await openTerminal("use", "\x1b[?1003h\x1b[?1006hHELLO WORLD");
		drag([0, 0], [4, 0], { shiftKey: true });
		await copied("HELLO");
		assert.equal(got(), "", "the program hears nothing of it");

		pointer("pointerdown", cell(8, 0), { button: 2 });
		const asked = new PointerEvent("contextmenu", { bubbles: true, cancelable: true, button: 2, ...cell(8, 0) });
		screenEl().dispatchEvent(asked);
		pointer("pointerup", cell(8, 0), { button: 2 });
		assert.ok(asked.defaultPrevented);
		const item = () => document.querySelector<HTMLElement>('[data-terminal-act="copy"]')!;
		await waitFor(() => assert.ok(item() !== null));
		assert.equal(got(), "", "nor of the right button");
		await page.user.click(item());
		await copied("HELLO");

		drag([0, 0], [4, 0]);
		assert.ok(got().startsWith("\x1b[<0;1;1M"));
		assert.deepEqual([clipboardWrites, page.errors], [[], []], "a press of the program copies nothing");
	});

	it("copies what a finger selected, also after output moved it, and a tap ends it", async () => {
		const socket = await openTerminal("use", "one\r\nHELLO WORLD");
		/** What the browser's own Copy gets; `undefined`: the page leaves it alone. */
		const browserCopy = () => {
			const given: string[] = [];
			const clipboardData = { setData: (_type: string, text: string) => given.push(text) };
			document.dispatchEvent(new StandInClipboardEvent("copy", { cancelable: true, clipboardData }));
			return given[0];
		};
		fieldEl().focus();
		pointer("pointerdown", cell(0, 1), { pointerType: "touch" });
		const text = screenEl().firstElementChild!.children[1]!.firstChild!.firstChild!;
		window.getSelection()!.setBaseAndExtent(text, 0, text, 5);
		document.dispatchEvent(new Event("selectionchange"));
		await settle();
		assert.equal(window.getSelection()!.toString(), "HELLO", "the browser keeps its selection and its menu");
		assert.ok(offersCopy());
		assert.deepEqual([clipboardWrites, browserCopy()], [[], "HELLO"]);
		await waitFor(() => assert.ok(!offersCopy(), "it is copied already"));

		socket.output("\r\nmore".repeat(40));
		await shows("more");
		await settle();
		assert.equal(browserCopy(), "HELLO");
		pointer("pointerdown", cell(2, 2), { pointerType: "touch" });
		assert.equal(browserCopy(), undefined);
		assert.deepEqual([clipboardWrites, page.errors], [[], []]);
	});

	it("offers Copy of a refused text, and with copying off of the selection, which then writes nothing by itself", async () => {
		const socket = await openTerminal("use", "HELLO WORLD");
		clipboardShouldRefuse = true;
		drag([6, 0], [10, 0]);
		await waitFor(() => assert.equal(noteOf(), "refused"));
		clipboardShouldRefuse = false;
		await page.user.click(document.querySelector<HTMLButtonElement>("[data-terminal-copy-retry]")!);
		await copied("WORLD");
		assert.equal(noteOf(), null);

		slotOf(page.host, CopyOnSelect).set(false);
		drag([0, 0], [2, 0]);
		await settle();
		assert.deepEqual([clipboardWrites, offersCopy()], [[], true]);
		// The notice of a program's text copies that text, not the selection.
		socket.tell({ type: "driving", drive: 1 });
		clipboardShouldRefuse = true;
		socket.output(`\x1b]52;c;${Buffer.from("old").toString("base64")}\x07`);
		await waitFor(() => assert.equal(noteOf(), "refused"));
		clipboardShouldRefuse = false;
		await page.user.click(document.querySelector<HTMLButtonElement>("[data-terminal-copy-retry]")!);
		await copied("old");
		assert.deepEqual(page.errors, []);
	});

	it("writes what a program copies only as it comes, to the page that types, while it shows and the switch is on", async () => {
		const osc = (text: string) => `\x1b]52;c;${Buffer.from(text).toString("base64")}\x07`;
		const socket = await openTerminal("use", `${osc("replayed")}HELLO`);
		socket.output(osc("another page types"));
		await settle();
		assert.deepEqual(clipboardWrites, []);

		socket.tell({ type: "driving", drive: 1 });
		socket.output(osc("live"));
		await copied("live");
		slotOf(page.host, ProgramsCopy).set(false);
		socket.output(osc("switched off"));
		slotOf(page.host, ProgramsCopy).set(true);
		page.render(<HostedTerminal access="use" shown={false} />);
		await waitFor(() => assert.ok(document.querySelector("[data-pane-kept]") !== null));
		socket.output(osc("hidden"));
		await settle();
		assert.deepEqual([clipboardWrites, page.errors], [[], []]);
	});

	it("types a paste, a line end one time, and leaves one elsewhere on the page alone", async () => {
		const socket = await openTerminal("use", "HELLO\r\n");
		pasteAt(fieldEl(), "one\r\ntwo\nthree");
		await gets("one\rtwo\rthree");
		socket.output("\x1b[?2004hready");
		await shows("ready");
		pasteAt(fieldEl(), "one\r\ntwo");
		await gets("\x1b[200~one\r\ntwo\x1b[201~");

		// Another field of the page keeps its paste.
		const other = document.body.appendChild(document.createElement("input"));
		other.focus();
		pasteAt(other, "two");
		assert.deepEqual([got(), document.activeElement === other], ["", true]);
		other.remove();
		assert.deepEqual(page.errors, []);
	});

	it("types the path of a pasted picture before what is typed meanwhile, and nothing when it doesn't arrive", async () => {
		await openTerminal("use", "HELLO");
		const picture = new File(["png"], "it's.png", { type: "image/png" });
		const ctrlV = { key: "v", code: "KeyV", ctrlKey: true };
		fieldEl().focus();
		/** Ctrl+V, and the paste a browser gives with it. */
		const pressCtrlV = (text: string, files: readonly File[]) => {
			assert.ok(press(ctrlV), "left to the browser");
			pasteAt(fieldEl(), text, files);
			fieldEl().dispatchEvent(new KeyboardEvent("keyup", ctrlV));
		};

		pressCtrlV("text", []);
		// Without a picture it is a key.
		await gets("\x16");
		await waitFor(() => assert.ok(filesHeld));
		pressCtrlV("", [picture]);
		await page.user.keyboard("x");
		press({ key: "Enter", code: "Enter" });
		await waitFor(() => assert.equal(uploads.length, 1));
		assert.equal(got(), "");
		uploads[0]!.resolve(new Response());
		await gets("'/uploads/1-it'\\''s.png' x\r");

		pressCtrlV("", [picture]);
		await page.user.keyboard("rm");
		press({ key: "Enter", code: "Enter" });
		await waitFor(() => assert.equal(uploads.length, 2));
		uploads[1]!.resolve(new Response(null, { status: 403 }));
		await waitFor(() => assert.ok(document.querySelector('[data-terminal-files="failed"]') !== null));
		await page.user.keyboard("y");
		assert.deepEqual([got(), page.errors], ["y", []]);
	});

	it("keeps the place of Paste in the menu while the browser reads the clipboard, and drops it with a refused read", async () => {
		await openTerminal("use", "HELLO");
		let read = Promise.withResolvers<string>();
		Object.assign(navigator.clipboard, { readText: () => read.promise });
		const paste = async () => {
			read = Promise.withResolvers();
			const asked = new PointerEvent("contextmenu", { bubbles: true, cancelable: true, button: 2, ...cell(8, 0) });
			screenEl().dispatchEvent(asked);
			const item = () => document.querySelector<HTMLElement>('[data-terminal-act="paste"]')!;
			await waitFor(() => assert.ok(item() !== null));
			await page.user.click(item());
			await waitFor(() => assert.ok(item() === null));
			press({ key: "Enter", code: "Enter" });
			await settle();
			assert.equal(got(), "", "Enter waits");
		};
		await paste();
		read.resolve("a1b2c3");
		await gets("a1b2c3\r");

		await paste();
		read.reject(new DOMException("refused", "NotAllowedError"));
		await waitFor(() => assert.ok(document.querySelector("[data-terminal-paste-note]") !== null));
		fieldEl().focus();
		await page.user.keyboard("y");
		assert.deepEqual([got(), page.errors], ["y", []]);
	});

	it("drops the path of a file and what waits behind it with a lost connection, and tells it", async () => {
		const socket = await openTerminal("use", "HELLO");
		fieldEl().focus();
		// The page gets the files of the session once the terminal shows.
		await waitFor(() => assert.ok(filesHeld));
		await settle();
		pasteAt(fieldEl(), "", [new File(["png"], "a.png", { type: "image/png" })]);
		await page.user.keyboard(" /srv");
		await waitFor(() => assert.equal(uploads.length, 1));
		socket.close(1006);
		await waitFor(() => assert.ok(uploads[0]!.signal.aborted));
		uploads[0]!.resolve(new Response());
		await waitFor(() => assert.equal(sockets[1]?.opened, true));
		sockets[1]!.tell({ type: "snapshot", cols: 80, rows: 24 });
		sockets[1]!.output("again");
		await shows("again");
		await waitFor(() => assert.ok(document.querySelector('[data-terminal-files="failed"]') !== null));
		await page.user.keyboard("y");
		assert.deepEqual([got(), page.errors], ["y", []]);
	});

	it("types nothing of a watcher, who can select and copy", async () => {
		await openTerminal("read", "HELLO\r\n");
		drag([0, 0], [4, 0]);
		await copied("HELLO");
		pasteAt(screenEl().firstElementChild!.children[0]!, "one");
		press({ key: "Enter", code: "Enter" });
		await settle();
		assert.deepEqual([sentBytes, page.errors], [[], []]);
	});

	it("opens links only with a key and only when shown, refuses javascript: and hidden hosts, and works for watchers", async () => {
		const oscHidden = "\x1b]8;;https://evil.example/a\x07https://bank.example/login\x1b]8;;\x07";
		const oscJs = "\x1b]8;;javascript:alert(1)\x07run\x1b]8;;\x07";
		await openTerminal("read", `https://pi.example/ok\r\n${oscHidden}\r\n${oscJs}\r\n`);
		const screen = screenEl();
		const onWeb = cell(4, 0);
		const onHidden = cell(4, 1);
		const onJs = cell(1, 2);

		// Plain click and click before the link showed open nothing.
		clickAt(screen, onWeb);
		// Elsewhere between two clicks: they are no double click.
		clickAt(screen, cell(40, 9));
		clickAt(screen, onWeb, { ctrlKey: true });
		clickAt(screen, cell(40, 9));
		assert.deepEqual(opened, [], "a link does not open without a key or before showing");

		// Alt never opens; Ctrl, Shift and Cmd each open once shown; Shift drag selects without opening.
		screen.dispatchEvent(
			new PointerEvent("pointermove", { bubbles: true, pointerType: "mouse", altKey: true, ...onWeb }),
		);
		assert.equal(linkKind(), null);
		screen.dispatchEvent(
			new PointerEvent("pointermove", { bubbles: true, pointerType: "mouse", ctrlKey: true, ...onWeb }),
		);
		await waitFor(() => assert.equal(linkKind(), "web"));
		clickAt(screen, onWeb, { ctrlKey: true });
		assert.deepEqual(opened, ["https://pi.example/ok"]);

		// Shift click opens, while a short Shift drag (<=8 px slop) selects and copies without opening.
		screen.dispatchEvent(
			new PointerEvent("pointermove", { bubbles: true, pointerType: "mouse", shiftKey: true, ...onWeb }),
		);
		await waitFor(() => assert.equal(linkKind(), "web"));
		clickAt(screen, onWeb, { shiftKey: true });
		assert.deepEqual(opened, ["https://pi.example/ok", "https://pi.example/ok"]);
		const from = cell(9, 0);
		const near = { ...from, clientX: from.clientX + 6 };
		pointer("pointermove", from, { shiftKey: true });
		await waitFor(() => assert.equal(linkKind(), "web"));
		pointer("pointerdown", from, { shiftKey: true });
		pointer("pointermove", near, { shiftKey: true });
		pointer("pointerup", near, { shiftKey: true });
		screen.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, shiftKey: true, ...near }));
		await waitFor(() => assert.equal(clipboardWrites.length, 1));
		assert.equal(opened.length, 2, "short Shift drag does not open the link");

		// javascript: and hidden-host OSC 8 links show as refused and never open.
		for (const at of [onHidden, onJs]) {
			screen.dispatchEvent(
				new PointerEvent("pointermove", { bubbles: true, pointerType: "mouse", metaKey: true, ...at }),
			);
			await waitFor(() => assert.equal(linkKind(), "refused"));
			clickAt(screen, at, { metaKey: true });
		}
		assert.equal(opened.length, 2, "javascript: and hidden host never open");

		// Ctrl on a Mac opens once on contextmenu without showing the menu.
		Object.defineProperty(navigator, "platform", { configurable: true, value: "MacIntel" });
		screen.dispatchEvent(
			new PointerEvent("pointermove", { bubbles: true, pointerType: "mouse", ctrlKey: true, ...onWeb }),
		);
		await waitFor(() => assert.equal(linkKind(), "web"));
		screen.dispatchEvent(
			new PointerEvent("pointerdown", { bubbles: true, cancelable: true, button: 0, ctrlKey: true, ...onWeb }),
		);
		const menu = new MouseEvent("contextmenu", {
			bubbles: true,
			cancelable: true,
			button: 2,
			ctrlKey: true,
			...onWeb,
		});
		screen.dispatchEvent(menu);
		window.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, button: 0, ctrlKey: true, ...onWeb }));
		screen.dispatchEvent(
			new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ctrlKey: true, ...onWeb }),
		);
		assert.equal(menu.defaultPrevented, true);
		assert.equal(opened.length, 3);
		assert.deepEqual(sentBytes, [], "watcher still sends no input");
		assert.deepEqual(page.errors, []);
	});

	it("forgets pointer, pending touch and in-flight drag on kept-pane hide, and opens nothing if target changes mid-click", async () => {
		const socket = await openTerminal("use", "https://pi.example/first\r\n");
		const screen = screenEl();
		const onLink = cell(4, 0);

		// Target changes between pointerdown and click: neither old nor new target opens.
		screen.dispatchEvent(
			new PointerEvent("pointermove", { bubbles: true, pointerType: "mouse", ctrlKey: true, ...onLink }),
		);
		await waitFor(() => assert.equal(linkKind(), "web"));
		screen.dispatchEvent(
			new PointerEvent("pointerdown", { bubbles: true, cancelable: true, button: 0, ctrlKey: true, ...onLink }),
		);
		socket.output("\x1b[H\x1b[2Khttps://evil.example/second");
		await waitFor(() => assert.ok(screen.textContent?.includes("https://evil.example/second")));
		window.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, button: 0, ctrlKey: true, ...onLink }));
		screen.dispatchEvent(
			new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ctrlKey: true, ...onLink }),
		);
		assert.deepEqual(opened, [], "changing target between press and click opens nothing");
		document.dispatchEvent(new KeyboardEvent("keyup", { key: "Control" }));
		await waitFor(() => assert.equal(linkKind(), null));

		// Hover without modifier and start a touch long-press, then hide the kept pane before it fires.
		screen.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, pointerType: "mouse", ...onLink }));
		mock.timers.enable({ apis: ["setTimeout"] });
		try {
			screen.dispatchEvent(
				new PointerEvent("pointerdown", {
					bubbles: true,
					cancelable: true,
					pointerId: pointerId++,
					pointerType: "touch",
					isPrimary: true,
					...onLink,
				}),
			);
			page.render(<HostedTerminal access="use" shown={false} />);
			await flush();
			assert.ok(document.querySelector("[data-pane-kept]") !== null, "pane is hidden");
			mock.timers.tick(500);
			page.render(<HostedTerminal access="use" shown={true} />);
			await flush();
			assert.ok(document.querySelector("[data-pane-kept]") === null, "pane is shown again");
			assert.equal(linkKind(), null, "cut-off touch timer did not fire across hide");
			// Pressing Ctrl, Cmd or holding Shift after returning must not react at the stale mouse position.
			document.dispatchEvent(new KeyboardEvent("keydown", { key: "Control", ctrlKey: true }));
			await flush();
			assert.equal(linkKind(), null, "Ctrl after hide/show does not react at the old pointer");
			document.dispatchEvent(new KeyboardEvent("keyup", { key: "Control" }));
			document.dispatchEvent(new KeyboardEvent("keydown", { key: "Meta", metaKey: true }));
			await flush();
			assert.equal(linkKind(), null, "Cmd after hide/show does not react at the old pointer");
			document.dispatchEvent(new KeyboardEvent("keyup", { key: "Meta" }));
			document.dispatchEvent(new KeyboardEvent("keydown", { key: "Shift", shiftKey: true }));
			mock.timers.tick(500);
			await flush();
			assert.equal(linkKind(), null, "Shift hold after hide/show does not react at the old pointer");
			document.dispatchEvent(new KeyboardEvent("keyup", { key: "Shift" }));
		} finally {
			mock.timers.reset();
		}

		// A drag cut off by hide copies nothing when the button comes up after the return.
		pointer("pointerdown", onLink);
		pointer("pointermove", cell(12, 0));
		page.render(<HostedTerminal access="use" shown={false} />);
		await waitFor(() => assert.ok(document.querySelector("[data-pane-kept]") !== null));
		page.render(<HostedTerminal access="use" shown={true} />);
		await waitFor(() => assert.ok(document.querySelector("[data-pane-kept]") === null));
		pointer("pointerup", cell(12, 0));
		await settle();
		assert.deepEqual([clipboardWrites, page.errors], [[], []]);
	});
});
