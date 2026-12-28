// Copy on mouse selection and Ctrl, Shift or Cmd+click links in Pi Roam's shell terminals (`selection-copy.ts`,
// `links.ts`, `link-reading.ts`, `link-target.ts`, `terminal-view.tsx`): selection end copies wrapped lines joined and
// shows Copied (with a refusal notice and retry when the clipboard refuses), plain clicks, blank selections, touch and
// hold expiry never copy, typing after selecting returns focus to the field, watchers can select, copy and open links
// without sending input, and only http/https links shown before the press open (`javascript:` and hidden-host OSC 8
// links are refused).

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context, type EpochMs, ordered } from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { DESKTOP, ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, type StandIn, standInRows } from "@earendil-works/pi-roam/v1/testing/page";
import { useHeld } from "@earendil-works/pi-roam/v1/web";
import { PaneShown } from "@earendil-works/pi-roam/v1/web/layout";
import { waitFor } from "@testing-library/dom";
import type { TerminalId } from "../contract.ts";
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
			<div data-pane-body="" data-pane-kept={shown ? undefined : "terminals"} tabIndex={-1}>
				<TerminalView
					access={access}
					offerFit={stay}
					onState={stay}
					run={{ kind: "running" }}
					terminal={t1}
					terminals={hold.held.plain}
				/>
			</div>
		</PaneShown>
	);
}

describe("terminal copy on select and links", () => {
	const browserSocket = globalThis.WebSocket;
	let page: PageStandIns;
	let sockets: StandInSocket[];
	let sentBytes: Uint8Array[];
	let clipboardWrites: string[];
	let clipboardShouldRefuse: boolean;
	let opened: string[];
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
		target.dispatchEvent(new PointerEvent("pointerdown", { ...init, pointerId: pointerId++, pointerType: "mouse" }));
		window.dispatchEvent(new MouseEvent("mouseup", init));
		target.dispatchEvent(new MouseEvent("click", init));
	}

	function selectRows([startRow, endRow, startOff = 0, endOff]: readonly [number, number, number?, number?]): void {
		const rows = screenEl().firstElementChild?.children;
		assert.ok(rows !== undefined && rows.length > endRow);
		const firstText = rows[startRow]!.firstChild?.firstChild ?? rows[startRow]!;
		const lastText = rows[endRow]!.firstChild?.firstChild ?? rows[endRow]!;
		const range = document.createRange();
		range.setStart(firstText, startOff);
		const maxEnd =
			lastText.nodeType === Node.TEXT_NODE ? (lastText.nodeValue?.length ?? 0) : lastText.childNodes.length;
		range.setEnd(lastText, endOff ?? maxEnd);
		const selection = window.getSelection()!;
		selection.removeAllRanges();
		selection.addRange(range);
	}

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
		page = await pageStandIns(
			{
				tree: { workspace: pi, kind: ids.kind("pi.things.pi"), name: "Root" },
				serve: [rows, screens, served],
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

	async function dragSelect({
		pointerType = "mouse",
		shiftKey = false,
		from = [10, 10] as const,
		to = [80, 10] as const,
		rows,
		clearBefore = true,
	}: {
		readonly pointerType?: "mouse" | "touch";
		readonly shiftKey?: boolean;
		readonly from?: readonly [number, number];
		readonly to?: readonly [number, number];
		readonly rows?: readonly [number, number, number?, number?];
		readonly clearBefore?: boolean;
	}): Promise<void> {
		const base = { bubbles: true, pointerId: pointerId++, pointerType, shiftKey };
		if (clearBefore) window.getSelection()?.removeAllRanges();
		screenEl().dispatchEvent(
			new PointerEvent("pointerdown", { ...base, cancelable: true, button: 0, clientX: from[0], clientY: from[1] }),
		);
		if (pointerType === "mouse") document.querySelector<HTMLElement>("[data-pane-body]")?.focus();
		if (rows !== undefined) selectRows(rows);
		if (to[0] !== from[0] || to[1] !== from[1])
			screenEl().dispatchEvent(new PointerEvent("pointermove", { ...base, clientX: to[0], clientY: to[1] }));
		window.dispatchEvent(new PointerEvent("pointerup", { ...base, button: 0, clientX: to[0], clientY: to[1] }));
		window.dispatchEvent(
			new MouseEvent("mouseup", { bubbles: true, button: 0, detail: 1, shiftKey, clientX: to[0], clientY: to[1] }),
		);
		if (rows !== undefined) document.dispatchEvent(new Event("selectionchange"));
	}

	beforeEach(async () => {
		sockets = [];
		sentBytes = [];
		clipboardWrites = [];
		clipboardShouldRefuse = false;
		opened = [];
		pointerId = 1;
		const wasm = await wasmPromise;
		mock.method(globalThis, "fetch", async () => new Response(wasm));
		globalThis.WebSocket = StandInSocket as unknown as typeof WebSocket;
	});

	afterEach(async () => {
		for (const socket of sockets) socket.close();
		await page?.close(context);
		mock.restoreAll();
		globalThis.WebSocket = browserSocket;
		if (clipboardDescriptor !== undefined) Object.defineProperty(navigator, "clipboard", clipboardDescriptor);
		if (platformDescriptor !== undefined) Object.defineProperty(navigator, "platform", platformDescriptor);
		for (const [key, desc] of sizeProps ?? [])
			if (desc !== undefined) Object.defineProperty(HTMLElement.prototype, key, desc);
	});

	it("copies wrapped selections, ignores clicks, blanks, touch and hold expiry, handles refusal, and restores focus on key", async () => {
		const wrapped = `${"W".repeat(80)}TAIL`;
		await openTerminal("use", `${wrapped}\r\n\r\nHELLO\r\n`);

		// Wrapped mouse selection copies as one line and shows Copied.
		await dragSelect({ rows: [0, 1, 0, 4], to: [80, 26] });
		await waitFor(() => assert.deepEqual(clipboardWrites, [wrapped]));
		await waitFor(() =>
			assert.ok(document.querySelector("[data-terminal-copied]") !== null, "Copied indicator shows"),
		);

		// Typing while the pane body holds focus after selection returns focus to the field and sends the key.
		const body = document.querySelector<HTMLElement>("[data-pane-body]")!;
		assert.ok(document.activeElement === body);
		sentBytes.length = 0;
		body.dispatchEvent(
			new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "Enter", code: "Enter" }),
		);
		assert.ok(document.activeElement === fieldEl(), "typing restores focus to the terminal input field");
		await waitFor(() => assert.ok(sentBytes.length > 0, "the key reaches the terminal"));

		// Plain click, blank selection, touch and 15 s hold expiry never write to the clipboard.
		await dragSelect({ from: [12, 10], to: [12, 10] });
		await dragSelect({ rows: [5, 5, 0, 10], from: [10, 80], to: [90, 80] });
		await dragSelect({ pointerType: "touch", rows: [3, 3, 0, 5], from: [10, 50], to: [60, 50] });
		await settle();
		assert.deepEqual(clipboardWrites, [wrapped], "click, blank selection and touch never auto-copy");

		mock.timers.enable({ apis: ["setTimeout"] });
		try {
			selectRows([3, 3, 0, 5]);
			document.dispatchEvent(new Event("selectionchange"));
			mock.timers.tick(16_000);
			assert.deepEqual(clipboardWrites, [wrapped], "15 s hold expiry never writes to the clipboard");
		} finally {
			mock.timers.reset();
		}

		// Browser refusal shows a notice with Copy retry that writes inside its own press.
		clipboardShouldRefuse = true;
		await dragSelect({ rows: [3, 3, 0, 5], from: [10, 50], to: [60, 50] });
		await waitFor(() => assert.equal(noteOf(), "refused"));
		assert.deepEqual(clipboardWrites, [wrapped]);
		clipboardShouldRefuse = false;
		await page.user.click(document.querySelector<HTMLButtonElement>("[data-terminal-copy-retry]")!);
		await waitFor(() => assert.deepEqual([clipboardWrites, noteOf()], [[wrapped, "HELLO"], null]));
		assert.deepEqual(page.errors, []);
	});

	it("opens links only with a key and only when shown, refuses javascript: and hidden hosts, and works for watchers", async () => {
		const oscHidden = "\x1b]8;;https://evil.example/a\x07https://bank.example/login\x1b]8;;\x07";
		const oscJs = "\x1b]8;;javascript:alert(1)\x07run\x1b]8;;\x07";
		await openTerminal("read", `https://pi.example/ok\r\n${oscHidden}\r\n${oscJs}\r\n`);
		const screen = screenEl();
		const onWeb = cell(4, 0);
		const onHidden = cell(4, 1);
		const onJs = cell(1, 2);

		// Watcher can select and copy without sending any input.
		await dragSelect({ rows: [0, 0, 0, 18], from: [4, 8], to: [120, 8] });
		await waitFor(() => assert.deepEqual(clipboardWrites, ["https://pi.example"]));
		window.getSelection()?.removeAllRanges();
		document.dispatchEvent(new Event("selectionchange"));
		assert.deepEqual(sentBytes, [], "watcher sends no input");

		// Plain click and click before the link showed open nothing.
		clickAt(screen, onWeb);
		clickAt(screen, onWeb, { ctrlKey: true });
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
		await dragSelect({
			shiftKey: true,
			rows: [0, 0, 0, 4],
			from: [onWeb.clientX, onWeb.clientY],
			to: [onWeb.clientX + 6, onWeb.clientY],
		});
		screen.dispatchEvent(
			new MouseEvent("click", {
				bubbles: true,
				cancelable: true,
				button: 0,
				shiftKey: true,
				clientX: onWeb.clientX + 6,
				clientY: onWeb.clientY,
			}),
		);
		await waitFor(() => assert.equal(clipboardWrites.length, 2));
		assert.equal(clipboardWrites[1], "http");
		assert.equal(opened.length, 2, "short Shift drag does not open the link");
		window.getSelection()?.removeAllRanges();
		document.dispatchEvent(new Event("selectionchange"));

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

		// A mouse selection drag cut off by hide neither stays held nor copies when mouseup arrives after return.
		const dragPid = pointerId++;
		screen.dispatchEvent(
			new PointerEvent("pointerdown", {
				bubbles: true,
				cancelable: true,
				pointerId: dragPid,
				pointerType: "mouse",
				button: 0,
				...onLink,
			}),
		);
		selectRows([0, 0, 0, 8]);
		screen.dispatchEvent(
			new PointerEvent("pointermove", {
				bubbles: true,
				pointerId: dragPid,
				pointerType: "mouse",
				clientX: onLink.clientX + 40,
				clientY: onLink.clientY,
			}),
		);
		page.render(<HostedTerminal access="use" shown={false} />);
		await waitFor(() => assert.ok(document.querySelector("[data-pane-kept]") !== null));
		await settle();
		page.render(<HostedTerminal access="use" shown={true} />);
		await waitFor(() => assert.ok(document.querySelector("[data-pane-kept]") === null));
		await settle();
		socket.output("\x1b[H\x1b[2KAFTER_HIDE");
		await waitFor(() => assert.ok(screen.textContent?.includes("AFTER_HIDE"), "drag hold was released on hide"));
		window.dispatchEvent(
			new MouseEvent("mouseup", {
				bubbles: true,
				button: 0,
				clientX: onLink.clientX + 40,
				clientY: onLink.clientY,
			}),
		);
		await settle();
		assert.deepEqual(clipboardWrites, [], "drag cut off by hide does not copy after return");
		assert.deepEqual(page.errors, []);
	});
});
