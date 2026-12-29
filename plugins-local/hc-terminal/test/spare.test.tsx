// Waiting sockets (`~spare`) on the page: 1-trip opens, pop-once across simultaneous splits, fresh-beat checks, and no
// waiting socket while hidden, after owner refusal, or in a reconnect loop after idle/limit close.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { afterEach, beforeEach, it, mock } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context, deny, Me } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import { waitFor } from "@testing-library/dom";
import { kept } from "../kept.ts";
import { HcTerminals } from "../own.ts";
import {
	CLOSE_FORBIDDEN,
	CLOSE_SPARE_IDLE,
	CLOSE_SPARE_LIMIT,
	INPUT_HEAD,
	LOST_MS,
	type PageMessage,
	type ServerMessage,
} from "../socket-protocol.ts";
import { spare } from "../spare.ts";
import { TerminalPage } from "../terminal-page.tsx";
import web from "../web.tsx";
import { standInSelection } from "./shadow-rows.ts";

const browserSocket = globalThis.WebSocket;
const stay = () => {};

let page: PageStandIns;
/** Whether the server takes the person for an owner. */
let isAdmitted: boolean;
let attachCalls: string[];
let spareCalls: number;
let engineLoads: number;
let allSockets: StandInSocket[];
let byAddress: Map<string, StandInSocket[]>;
let typed: Map<string, string>;
let sizeProps: (readonly [key: "clientWidth" | "clientHeight", desc: PropertyDescriptor | undefined])[];

function pushMap<T>(map: Map<string, T[]>, key: string, value: T): void {
	const list = map.get(key);
	if (list !== undefined) list.push(value);
	else map.set(key, [value]);
}

class StandInSocket {
	static readonly OPEN = 1;
	readonly isSpare: boolean;
	address: string;
	readyState = 1;
	binaryType = "";
	onmessage: ((event: { readonly data: string | ArrayBuffer }) => void) | undefined;
	onclose: ((event: { readonly code: number; readonly wasClean: boolean }) => void) | undefined;
	beated = false;
	/** The waiting sockets that were open when this one started: a browser would let it wait for their handshake. */
	readonly behind: number;

	constructor(url: string) {
		const path = new URL(url).pathname;
		this.isSpare = path === "/socket/~spare";
		this.address = this.isSpare ? "" : path.slice("/socket/".length);
		this.behind = openSpares().length;
		allSockets.push(this);
		setTimeout(() => {
			if (this.readyState !== 1) return;
			this.beated = true;
			this.tell({ type: "beat", at: 1, isWhole: true });
			if (!this.isSpare) pushMap(byAddress, this.address, this);
		});
	}

	tell(message: ServerMessage): void {
		this.onmessage?.({ data: JSON.stringify(message) });
	}

	send(data: string | Uint8Array): void {
		if (typeof data !== "string") {
			typed.set(this.address, (typed.get(this.address) ?? "") + new TextDecoder().decode(data.subarray(INPUT_HEAD)));
			return;
		}
		const message = JSON.parse(data) as PageMessage;
		if (message.type === "hello") {
			if (this.isSpare) {
				assert.ok(message.address !== undefined, "waiting socket hello carries address");
				assert.equal(this.address, "", "waiting socket binds once only");
				this.address = message.address;
				pushMap(byAddress, this.address, this);
			} else {
				assert.equal(message.address, undefined, "fixed socket hello omits address");
			}
		} else if (message.type === "leave") {
			setTimeout(() => this.tell({ type: "left", isWhole: true }));
		}
	}

	close(code = 1000): void {
		if (this.readyState === 3) return;
		this.readyState = 3;
		setTimeout(() => this.onclose?.({ code, wasClean: code === 1000 }));
	}
}

const openSpares = () => allSockets.filter((s) => s.isSpare && s.address === "" && s.readyState === 1);
const stateOf = (address: string) =>
	document.querySelector(`[data-hc-terminal="${address}"]`)?.getAttribute("data-hc-terminal-state");

/** Does `act`, and lets more time go by than the longest wait before a new attempt. */
async function pastRetry(act: () => void): Promise<void> {
	mock.timers.enable({ apis: ["setTimeout"] });
	try {
		act();
		// The close comes in a turn of its own; the attempt after it asks the server in further ones.
		for (let i = 0; i < 3; i++) {
			mock.timers.tick(10_000);
			for (let turn = 0; turn < 5; turn++) await new Promise((resolve) => setImmediate(resolve));
		}
	} finally {
		mock.timers.reset();
	}
}

function renderMany(addresses: readonly string[]): void {
	page.render(
		<div>
			{addresses.map((address) => (
				<div key={address}>
					<TerminalPage
						focus={null}
						path={[]}
						root={null}
						route={{ value: address, inner: [], go: stay, replace: stay }}
					/>
				</div>
			))}
		</div>,
	);
}

beforeEach(async () => {
	isAdmitted = true;
	attachCalls = [];
	spareCalls = 0;
	engineLoads = 0;
	allSockets = [];
	byAddress = new Map();
	typed = new Map();
	const wasm = await readFile(new URL("../engine/vendor/ghostty/ghostty-vt.wasm", import.meta.url));
	mock.method(globalThis, "fetch", async (url: string) => {
		if (url.includes("ghostty-vt")) engineLoads += 1;
		return new Response(wasm);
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
								attach: async ({ address }) => {
									attachCalls.push(address);
									return { url: `/socket/${address}` };
								},
								spare: async () => {
									spareCalls += 1;
									return { url: "/socket/~spare" };
								},
								file: async () => null,
								place: () => assert.fail("no file"),
								measured: () => assert.fail("no measuring"),
							}),
							{ admit: () => constant(isAdmitted ? allow({}) : deny("no owner")) },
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
	for (const socket of allSockets) socket.close();
	await page.close(context);
	mock.restoreAll();
	globalThis.WebSocket = browserSocket;
	for (const [key, desc] of sizeProps) if (desc !== undefined) Object.defineProperty(HTMLElement.prototype, key, desc);
});

it("opens an unkept terminal in one trip and never shares the waiting socket across simultaneous splits", async () => {
	// Warm the waiting socket via `SpareHold` before any terminal opens.
	renderMany([]);
	await waitFor(() => assert.ok(openSpares().some((s) => s.beated)));
	assert.deepEqual(attachCalls, []);

	// Opening t1 asks for no address, and another waiting socket gets ready.
	renderMany(["t1"]);
	await waitFor(() => assert.ok(byAddress.has("t1")));
	assert.deepEqual(attachCalls, [], "0 attach RPCs needed for a warm open");
	byAddress.get("t1")![0]!.tell({ type: "screen", screen: 1, cols: 80, rows: 24 });
	await waitFor(() => assert.equal(stateOf("t1"), "live"));
	await waitFor(() => assert.ok(openSpares().some((s) => s.beated)));

	// Opening two unkept terminals at once in a split: the waiting socket is there for one of them.
	renderMany(["t2", "t3"]);
	await waitFor(() => assert.ok(byAddress.has("t2") && byAddress.has("t3")));
	const t2 = byAddress.get("t2")![0]!;
	const t3 = byAddress.get("t3")![0]!;
	t2.tell({ type: "screen", screen: 1, cols: 80, rows: 24 });
	t3.tell({ type: "screen", screen: 1, cols: 80, rows: 24 });
	await waitFor(() => assert.ok(stateOf("t2") === "live" && stateOf("t3") === "live"));
	document.querySelector<HTMLTextAreaElement>('[data-hc-terminal="t2"] textarea')!.focus();
	await page.user.keyboard("two");
	document.querySelector<HTMLTextAreaElement>('[data-hc-terminal="t3"] textarea')!.focus();
	await page.user.keyboard("three");
	assert.equal(typed.get("t2"), "two");
	assert.equal(typed.get("t3"), "three");
	assert.deepEqual(page.errors, []);
});

it("asks for the terminals before the page knows who the person is", async () => {
	// Holds back all that the page sends: nothing here follows an answer of `Me`.
	page.frames.gate("");
	renderMany(["t1"]);
	const asked = () => page.frames.held().flatMap((frame) => (frame.kind === "hold" ? [frame.contract] : []));
	await waitFor(() => assert.ok(asked().includes(HcTerminals.name), "the terminals wait for `Me`"));
	await waitFor(() => assert.ok(asked().includes(Me.name)));
	page.frames.release();
	await waitFor(() => assert.ok(byAddress.has("t1")));
	assert.deepEqual(page.errors, []);
});

it("opens no terminal, socket or engine for who is no owner, also while the page does not know it", async () => {
	isAdmitted = false;
	// Without an answer of `Me`, only the refusal of the terminals can say that the page is not available.
	page.behavior.failHolds(Me, "no answer");
	renderMany(["t1"]);
	await waitFor(() => assert.ok(document.querySelector("[data-things-not-available]")));
	assert.deepEqual([allSockets, attachCalls, spareCalls, stateOf("t1"), engineLoads], [[], [], 0, undefined, 0]);
	assert.deepEqual(page.errors, []);
});

it("opens the terminal's own socket before a waiting one when a hidden page shows again", async () => {
	let visible: DocumentVisibilityState = "visible";
	mock.getter(document, "visibilityState", () => visible);
	const turn = (to: DocumentVisibilityState) => {
		visible = to;
		document.dispatchEvent(new Event("visibilitychange"));
	};
	renderMany(["t1"]);
	await waitFor(() => assert.ok(byAddress.has("t1")));
	byAddress.get("t1")![0]!.tell({ type: "screen", screen: 1, cols: 80, rows: 24 });
	await waitFor(() => assert.ok(stateOf("t1") === "live" && openSpares().some((s) => s.beated)));
	turn("hidden");
	await waitFor(() => assert.ok(allSockets.every((s) => s.readyState === 3)));
	const before = allSockets.length;

	turn("visible");
	const since = () => allSockets.slice(before);
	await waitFor(() => assert.ok(since().some((s) => !s.isSpare)));
	const own = since().find((s) => !s.isSpare)!;
	assert.equal(own.behind, 0, "the terminal does not wait for the handshake of a waiting socket");
	await waitFor(() => assert.ok(own.beated && openSpares().some((s) => s.beated)));
	own.tell({ type: "screen", screen: 1, cols: 80, rows: 24 });
	await waitFor(() => assert.equal(stateOf("t1"), "live"));
	document.querySelector<HTMLTextAreaElement>('[data-hc-terminal="t1"] textarea')!.focus();
	await page.user.keyboard("a");
	assert.deepEqual([...typed], [["t1", "a"]]);

	// Hidden again while the terminal's own socket is on its way: none opens or stays.
	turn("hidden");
	const attaches = attachCalls.length;
	turn("visible");
	await waitFor(() => assert.ok(attachCalls.length > attaches));
	turn("hidden");
	await new Promise((resolve) => setTimeout(resolve, 30));
	assert.ok(allSockets.every((s) => s.readyState === 3));
	turn("visible");
	await waitFor(() => assert.ok(openSpares().some((s) => s.beated)));
	assert.deepEqual(page.errors, []);
});

it("sends a key typed while a waiting socket is claimed to its terminal one time, or says that it is lost", async () => {
	renderMany([]);
	await waitFor(() => assert.ok(openSpares().some((s) => s.beated)));
	renderMany(["t1"]);
	const field = () => document.querySelector<HTMLTextAreaElement>('[data-hc-terminal="t1"] textarea');
	await waitFor(() => assert.ok(field()));
	field()!.focus();
	await page.user.keyboard("a");
	await waitFor(() => assert.ok(byAddress.has("t1")));
	byAddress.get("t1")![0]!.tell({ type: "screen", screen: 1, cols: 80, rows: 24 });
	await waitFor(() => assert.equal(stateOf("t1"), "live"));
	await page.user.keyboard("b");
	const saysLost = document.querySelector('[data-hc-terminal-notice="cut-off"]') !== null;
	assert.deepEqual([...typed], saysLost ? [] : [["t1", "ab"]]);
	assert.deepEqual(page.errors, []);
});

it("rejects a waiting socket whose beat expired (monotonic or wall clock) and falls back to a fixed socket", async () => {
	let monoShift = 0;
	let wallShift = 0;
	const realNow = performance.now.bind(performance);
	const realWall = Date.now.bind(Date);
	mock.method(performance, "now", () => realNow() + monoShift);
	mock.method(Date, "now", () => realWall() + wallShift);

	renderMany([]);
	await waitFor(() => assert.ok(openSpares().some((s) => s.beated)));
	const staleMono = openSpares()[0]!;
	monoShift += LOST_MS + 100;
	renderMany(["t1"]);
	await waitFor(() => assert.ok(byAddress.has("t1")));
	assert.notEqual(byAddress.get("t1")![0], staleMono, "a stale waiting socket serves no terminal");
	byAddress.get("t1")![0]!.tell({ type: "screen", screen: 1, cols: 80, rows: 24 });
	await waitFor(() => assert.equal(stateOf("t1"), "live"));

	// Simulate OS sleep where wall clock jumps >= LOST_MS while performance.now does not advance.
	await waitFor(() => assert.ok(openSpares().some((s) => s.beated)));
	const staleWall = openSpares()[0]!;
	wallShift += LOST_MS + 100;
	renderMany(["t2"]);
	await waitFor(() => assert.ok(byAddress.has("t2")));
	assert.notEqual(byAddress.get("t2")![0], staleWall, "a stale waiting socket serves no terminal after a sleep");
	assert.deepEqual(page.errors, []);
});

it("keeps no waiting socket while hidden, stops on forbidden, and waits for activity after idle or limit", async () => {
	let visible: DocumentVisibilityState = "visible";
	mock.getter(document, "visibilityState", () => visible);
	renderMany([]);
	await waitFor(() => assert.ok(openSpares().some((s) => s.beated)));
	const first = openSpares()[0]!;

	// Hiding closes the waiting socket and opens none while hidden.
	const callsBeforeHide = spareCalls;
	visible = "hidden";
	document.dispatchEvent(new Event("visibilitychange"));
	assert.equal(first.readyState, 3, "waiting socket closed when tab hid");
	assert.equal(spare.take(), undefined, "never claims a waiting socket while hidden");
	await new Promise((resolve) => setTimeout(resolve, 30));
	assert.equal(spareCalls, callsBeforeHide, "no waiting socket opened while hidden");

	// Showing warms a waiting socket again.
	visible = "visible";
	document.dispatchEvent(new Event("visibilitychange"));
	await waitFor(() => assert.ok(openSpares().some((s) => s.beated)));

	// Idle and limit closes do not loop; next user press wakes a fresh waiting socket.
	for (const code of [CLOSE_SPARE_IDLE, CLOSE_SPARE_LIMIT]) {
		const current = openSpares()[0]!;
		const calls = spareCalls;
		await pastRetry(() => current.close(code));
		assert.equal(spareCalls, calls, `close ${code} does not loop reconnecting`);
		window.dispatchEvent(new Event("pointerdown"));
		await waitFor(() => assert.ok(spareCalls > calls && openSpares().some((s) => s.beated)));
	}

	// Owner/sign-in refusal stops warming completely, even on activity or visibility return.
	const last = openSpares()[0]!;
	const callsBeforeForbid = spareCalls;
	await pastRetry(() => last.close(CLOSE_FORBIDDEN));
	await pastRetry(() => {
		window.dispatchEvent(new Event("pointerdown"));
		document.dispatchEvent(new Event("visibilitychange"));
	});
	assert.equal(spareCalls, callsBeforeForbid, "forbidden stops further waiting sockets");
	assert.deepEqual(page.errors, []);
});
