// Real page pipeline tests for flood draw pacing: after a flood the final output shows on screen with nothing missing,
// a key leaves the page before any deferred redraw, and a blocked prompt status draws immediately.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { afterEach, beforeEach, it, mock } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import { waitFor } from "@testing-library/dom";
import { FLOOD_DRAW_MS, FLOOD_SETTLE_MS } from "../engine/draw-pace.ts";
import { kept } from "../kept.ts";
import { HcTerminals } from "../own.ts";
import { INPUT_HEAD, type PageMessage, type ServerMessage } from "../socket-protocol.ts";
import { spare } from "../spare.ts";
import { measure, pendingKeyOf, wayTo } from "../speed.ts";
import type { SpeedRecord } from "../speed-record.ts";
import { TerminalPage } from "../terminal-page.tsx";
import web from "../web.tsx";

let socket: StandInSocket | undefined;
let spares: StandInSocket[];
let page: PageStandIns;
let onSend: ((text: string) => void) | undefined;
let widthProp: PropertyDescriptor | undefined;
let heightProp: PropertyDescriptor | undefined;
const browserSocket = globalThis.WebSocket;

class StandInSocket {
	static readonly OPEN = 1;
	readonly isSpare: boolean;
	readyState = 1;
	binaryType = "";
	onmessage: ((event: { readonly data: string | ArrayBuffer }) => void) | undefined;
	onclose: ((event: { readonly code: number; readonly wasClean: boolean }) => void) | undefined;

	constructor(url: string) {
		this.isSpare = new URL(url).pathname === "/socket/~spare";
		if (this.isSpare) spares.push(this);
		setTimeout(() => {
			if (this.readyState !== 1) return;
			this.tell({ type: "beat", at: 0, isWhole: true });
			if (!this.isSpare) socket = this;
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
		if (typeof data !== "string") {
			onSend?.(new TextDecoder().decode(data.subarray(INPUT_HEAD)));
			return;
		}
		const message = JSON.parse(data) as PageMessage;
		if (message.type === "hello" && this.isSpare) socket = this;
		else if (message.type === "leave") setTimeout(() => this.tell({ type: "left", isWhole: true }));
	}

	close(): void {
		this.readyState = 3;
		setTimeout(() => this.onclose?.({ code: 1000, wasClean: true }));
	}
}

const screenText = () => document.querySelector("[data-hc-terminal-screen]")?.textContent ?? "";

const screenRows = () =>
	[...(document.querySelector("[data-hc-terminal-screen]")?.firstElementChild?.children ?? [])].map((row) =>
		(row.textContent ?? "").trimEnd(),
	);

/** Runs `body` under a controlled clock (`performance.now`, `setTimeout`, and `requestAnimationFrame`). */
async function withControlledClock(
	body: (clock: {
		readonly now: () => number;
		readonly tick: (ms: number) => void;
		readonly flushFrames: () => Promise<void>;
		readonly advance: (ms: number) => Promise<void>;
		readonly driveIntoDeferral: (prefix: string) => Promise<{
			readonly count: number;
			readonly marker: string;
			readonly lastDrawAt: number;
		}>;
	}) => Promise<void>,
): Promise<void> {
	let now = Math.ceil(performance.now());
	let nextRaf = 1;
	const rafs = new Map<number, FrameRequestCallback>();
	const rafMock = mock.method(window, "requestAnimationFrame", (cb: FrameRequestCallback) => {
		const id = nextRaf++;
		rafs.set(id, cb);
		return id;
	});
	const cancelMock = mock.method(window, "cancelAnimationFrame", (id: number) => {
		rafs.delete(id);
	});
	const nowMock = mock.method(performance, "now", () => now);
	mock.timers.enable({ apis: ["setTimeout"] });
	const flushMicrotasks = async () => {
		await Promise.resolve();
		await Promise.resolve();
	};
	const tick = (ms: number) => {
		now += ms;
		mock.timers.tick(ms);
	};
	const flushFrames = async () => {
		await flushMicrotasks();
		const batch = [...rafs.entries()];
		rafs.clear();
		for (const [, cb] of batch) cb(now);
		await flushMicrotasks();
	};
	const advance = async (ms: number) => {
		tick(ms);
		await flushFrames();
	};
	const driveIntoDeferral = async (prefix: string) => {
		let lastDrawAt = now;
		for (let i = 1; i <= 500; i++) {
			tick(10);
			if (i % 50 === 0) socket!.tell({ type: "beat", at: 0, isWhole: true });
			const marker = `${prefix}-${String(i).padStart(3, "0")}`;
			socket!.output(`${marker}\r\n`);
			await flushFrames();
			if (!screenText().includes(marker)) return { count: i, marker, lastDrawAt };
			lastDrawAt = now;
		}
		assert.fail(`flood output for ${prefix} never deferred`);
	};
	try {
		// Refresh beat at `now` so the link stays live while the controlled clock advances.
		socket!.tell({ type: "beat", at: 0, isWhole: true });
		await body({ now: () => now, tick, flushFrames, advance, driveIntoDeferral });
	} finally {
		mock.timers.reset();
		nowMock.mock.restore();
		rafMock.mock.restore();
		cancelMock.mock.restore();
	}
}

beforeEach(async () => {
	socket = undefined;
	spares = [];
	onSend = undefined;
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
								list: () => assert.fail("no picker"),
								attach: async () => ({ url: "/socket" }),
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
	widthProp = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientWidth");
	heightProp = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientHeight");
	Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 800 });
	Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, get: () => 400 });
	const stay = () => {};
	page.render(
		<TerminalPage focus={null} path={[]} root={null} route={{ value: "t1", inner: [], go: stay, replace: stay }} />,
	);
	await waitFor(() => assert.ok(socket !== undefined));
	socket!.tell({ type: "screen", screen: 1, cols: 80, rows: 10 });
	await waitFor(() => assert.ok(document.querySelector('[data-hc-terminal-state="live"]') !== null));
});

afterEach(async () => {
	kept.clear();
	spare.clear();
	for (const s of spares) s.close();
	if (widthProp !== undefined) Object.defineProperty(HTMLElement.prototype, "clientWidth", widthProp);
	if (heightProp !== undefined) Object.defineProperty(HTMLElement.prototype, "clientHeight", heightProp);
	await page.close(context);
	mock.restoreAll();
	globalThis.WebSocket = browserSocket;
});

it("shows the last output after a paced flood via settle and keeps earlier lines intact in scrollback", async () => {
	await withControlledClock(async ({ now, tick, flushFrames, advance, driveIntoDeferral }) => {
		const { count, lastDrawAt } = await driveIntoDeferral("LINE");

		// Send the final lines while already deferred; let time pass between receipt and the frame that parses them.
		const total = count + 10;
		let tail = "";
		for (let i = count + 1; i <= total; i++) tail += `LINE-${String(i).padStart(3, "0")}\r\n`;
		tail += "END-OF-FLOOD";
		const receivedAt = now();
		socket!.output(tail);
		const parseDelay = 20;
		tick(parseDelay);
		await flushFrames();
		assert.ok(!screenText().includes("END-OF-FLOOD"), "final flood chunk should wait for the settle draw");

		// Settle counts quiet time from receipt (receivedAt + FLOOD_SETTLE_MS), not from the later parse frame.
		await advance(FLOOD_SETTLE_MS - parseDelay - 1);
		assert.ok(!screenText().includes("END-OF-FLOOD"), "settle must not fire before receipt quiet deadline");
		await advance(1);
		assert.equal(now() - receivedAt, FLOOD_SETTLE_MS);
		assert.ok(now() - lastDrawAt < FLOOD_DRAW_MS, "drawn by settle timer, not periodic cadence");

		const expectedLines = [
			...Array.from({ length: total }, (_, i) => `LINE-${String(i + 1).padStart(3, "0")}`),
			"END-OF-FLOOD",
		];
		let collected = screenRows();
		assert.deepEqual(collected, expectedLines.slice(-10), "tail rows at end of flood match as a whole");

		// Scroll back to the top in overlapping wheel steps and compare all numbered lines through END-OF-FLOOD.
		const area = document.querySelector<HTMLElement>("[data-hc-terminal-screen]")!.parentElement!;
		for (let step = 0; step < Math.ceil(total / 4) + 2; step++) {
			area.dispatchEvent(new window.WheelEvent("wheel", { deltaY: -80, bubbles: true, cancelable: true }));
			await flushFrames();
			const rows = screenRows();
			const overlap = rows.indexOf(collected[0]!);
			if (overlap > 0) collected = [...rows.slice(0, overlap), ...collected];
			if (collected[0] === expectedLines[0]) break;
		}
		assert.deepEqual(collected, expectedLines, "every numbered flood line survives in scrollback");
	});
	assert.deepEqual(page.errors, []);
});

it("sends a key before drawing deferred flood output and draws a blocked prompt immediately", async () => {
	await withControlledClock(async ({ flushFrames, driveIntoDeferral }) => {
		const deferred = await driveIntoDeferral("F");
		assert.ok(!screenText().includes(deferred.marker), "chunk should be deferred before key");

		let sentText: string | undefined;
		let drawnDuringSend: boolean | undefined;
		onSend = (text) => {
			sentText = text;
			drawnDuringSend = screenText().includes(deferred.marker);
		};

		const field = document.querySelector<HTMLTextAreaElement>("textarea")!;
		field.focus();
		field.value = "k";
		field.dispatchEvent(new window.InputEvent("input", { bubbles: true, data: "k", inputType: "insertText" }));
		assert.equal(sentText, "k");
		assert.equal(drawnDuringSend, false, "deferred output must not draw before key leaves the page");

		await flushFrames();
		assert.ok(screenText().includes(deferred.marker), "deferred output draws after key leaves");

		// Re-enter flood pacing after active input expires, defer a permission prompt, then deliver blocked status.
		await driveIntoDeferral("G");
		socket!.output("ALLOW TOOL? [y/n]");
		await flushFrames();
		assert.ok(!screenText().includes("ALLOW TOOL?"), "prompt should be deferred before blocked status");

		socket!.tell({ type: "status", blocked: true });
		assert.ok(screenText().includes("ALLOW TOOL?"), "blocked status must draw buffered prompt synchronously");
	});
	assert.deepEqual(page.errors, []);
});

it("records no key echo for a server-held batch marked before-input and records a real reply after it", async () => {
	const records: SpeedRecord[] = [];
	const stopMeasure = measure((record) => records.push(record));
	try {
		await withControlledClock(async ({ now, tick, flushFrames, advance }) => {
			wayTo("t1", "known", now());
			const field = document.querySelector<HTMLTextAreaElement>("textarea")!;
			field.focus();
			const pressKey = (char: string) => {
				const down = new window.KeyboardEvent("keydown", { key: char, bubbles: true, cancelable: true });
				Object.defineProperty(down, "timeStamp", { value: now() });
				field.dispatchEvent(down);
				field.value += char;
				field.dispatchEvent(new window.InputEvent("input", { bubbles: true, data: char, inputType: "insertText" }));
			};

			// A silent key followed by a server-held batch marked `before-input` records no echo.
			pressKey("s");
			assert.notEqual(pendingKeyOf("t1"), undefined);
			await advance(30);
			socket!.tell({ type: "before-input" });
			socket!.output("HELD-SILENT\r\n");
			await flushFrames();
			await advance(20);
			await flushFrames();
			assert.ok(screenText().includes("HELD-SILENT"), "held batch still draws on screen");
			assert.notEqual(pendingKeyOf("t1"), undefined, "before-input batch must not consume the pending key");

			window.dispatchEvent(new window.Event("visibilitychange"));
			assert.equal(records.length, 1);
			assert.equal(records[0]!.keys, 1);
			assert.equal(records[0]!.keyMedian, null);
			assert.equal(records[0]!.keyP95, null);

			// A key followed by a `before-input` held batch and then a real reply records the real reply's echo time.
			wayTo("t1", "known", now());
			pressKey("r");
			const keyAt = now();
			await advance(30);
			socket!.tell({ type: "before-input" });
			socket!.output("HELD-OLD\r\n");
			await flushFrames();
			assert.ok(screenText().includes("HELD-OLD"));

			await advance(90);
			socket!.output("REAL-ECHO\r\n");
			await flushFrames();
			tick(16);
			await flushFrames();
			assert.ok(screenText().includes("REAL-ECHO"));
			assert.equal(pendingKeyOf("t1"), undefined, "real reply consumed the pending key");

			window.dispatchEvent(new window.Event("visibilitychange"));
			assert.equal(records.length, 2);
			assert.equal(records[1]!.keys, 1);
			assert.equal(records[1]!.keyMedian, now() - keyAt);
			assert.equal(records[1]!.keyP95, now() - keyAt);
			assert.ok(records[1]!.keyMedian! >= 120, "echo reflects the real reply, not the earlier held batch");
		});
	} finally {
		stopMeasure();
	}
	assert.deepEqual(page.errors, []);
});
