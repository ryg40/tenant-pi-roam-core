// What a terminal alone on its page does with typed text around a lost link: the real page and terminal, with a stand-in
// for the socket of the server.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { afterEach, beforeEach, it, mock } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import { waitFor } from "@testing-library/dom";
import { HcTerminals } from "../own.ts";
import { INPUT_HEAD, type PageMessage, type ServerMessage } from "../socket-protocol.ts";
import { spare } from "../spare.ts";
import { TerminalPage } from "../terminal-page.tsx";
import web from "../web.tsx";

/** The program's input so far. */
let typed: string;
/** Whether the server says that all input arrived when the page leaves. */
let arrives: boolean;
/** The page's newest socket, once it got its first beat. */
let socket: StandInSocket | undefined;
let spares: StandInSocket[];
let page: PageStandIns;
const browserSocket = globalThis.WebSocket;

class StandInSocket {
	static readonly OPEN = 1;
	readonly isSpare: boolean;
	readyState = 1;
	binaryType = "";
	onmessage: ((event: { readonly data: string }) => void) | undefined;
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

	send(data: string | Uint8Array): void {
		if (typeof data !== "string") {
			typed += new TextDecoder().decode(data.subarray(INPUT_HEAD));
			return;
		}
		const message = JSON.parse(data) as PageMessage;
		if (message.type === "hello" && this.isSpare) socket = this;
		else if (message.type === "leave") setTimeout(() => this.tell({ type: "left", isWhole: arrives }));
	}

	close(): void {
		this.end(true);
	}

	end(wasClean: boolean): void {
		this.readyState = 3;
		setTimeout(() => this.onclose?.({ code: wasClean ? 1000 : 1006, wasClean }));
	}
}

const live = async () => {
	socket?.tell({ type: "screen", screen: 1, cols: 80, rows: 24 });
	await waitFor(() => assert.ok(document.querySelector('[data-hc-terminal-state="live"]') !== null));
};
const isCutOff = () => document.querySelector('[data-hc-terminal-notice="cut-off"]') !== null;

beforeEach(async () => {
	typed = "";
	arrives = true;
	socket = undefined;
	spares = [];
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
	// jsdom has no fonts.
	Object.defineProperty(document, "fonts", {
		configurable: true,
		value: Object.assign(new window.EventTarget(), { check: () => true }),
	});
	const stay = () => {};
	page.render(
		<TerminalPage focus={null} path={[]} root={null} route={{ value: "t1", inner: [], go: stay, replace: stay }} />,
	);
	await waitFor(() => assert.ok(socket !== undefined));
	await live();
});

const lose = async () => {
	socket?.tell({ type: "lost", why: "silent", isWhole: true });
	await waitFor(() => assert.ok(document.querySelector('[data-hc-terminal-state="link-lost"]') !== null));
};

afterEach(async () => {
	spare.clear();
	for (const s of spares) s.close();
	await page.close(context);
	mock.restoreAll();
	globalThis.WebSocket = browserSocket;
});

it("gets nothing after input that a lost link took, also when the link is back, until a press", async () => {
	for (const [what, input] of [
		["a key", () => page.user.keyboard("echo ")],
		["a paste", () => page.user.paste("echo ")],
		["Backspace", () => page.user.keyboard("{Backspace}")],
	] as const) {
		typed = "";
		await lose();
		await input();
		await live();
		await page.user.keyboard("date{Enter}");
		await page.user.paste("date");
		assert.equal(typed, "", what);
		assert.ok(isCutOff());
		await page.user.click(page.screen.getByRole("textbox"));
		await page.user.keyboard("c");
		assert.equal(typed, "c", what);
		assert.ok(!isCutOff());
	}
	assert.deepEqual(page.errors, []);
});

it("gets nothing after a loss shortly after typing, by whatever cause, and goes on after one without typing", async () => {
	const field = page.screen.getByRole("textbox");
	const cut = async () => {
		const old = socket!;
		old.end(false);
		await waitFor(() => assert.notEqual(socket, old), { timeout: 5_000 });
	};
	for (const [what, loss] of [
		["the link of Pi to hc", lose],
		["the link of the page to Pi", cut],
	] as const) {
		typed = "";
		// What was typed before is no fresh input any more.
		const now = performance.now.bind(performance);
		let passed = 0;
		mock.method(performance, "now", () => now() + passed);
		for (; passed < 60_000; passed += 2_000) socket!.tell({ type: "beat", at: 0, isWhole: true });
		await loss();
		await live();
		await page.user.keyboard("a");
		assert.equal(typed, "a", what);
		await loss();
		await live();
		await page.user.keyboard("date{Enter}");
		assert.equal(typed, "a", what);
		assert.ok(isCutOff(), what);
		await page.user.click(field);
		await page.user.keyboard("b");
		assert.equal(typed, "ab", what);
	}
	assert.deepEqual(page.errors, []);
});

it("gets nothing after a hidden tab when the server does not say that all input arrived, and goes on when it does", async () => {
	let shown = "visible";
	mock.getter(document, "visibilityState", () => shown);
	const show = (now: string) => {
		shown = now;
		document.dispatchEvent(new Event("visibilitychange"));
	};
	for (const [whole, expected] of [
		[true, "echo date"],
		[false, "echo "],
	] as const) {
		typed = "";
		arrives = whole;
		await page.user.click(page.screen.getByRole("textbox"));
		await page.user.keyboard("echo ");
		const old = socket;
		show("hidden");
		await waitFor(() => assert.equal(old?.readyState, 3));
		show("visible");
		await waitFor(() => assert.notEqual(socket, old));
		await live();
		await page.user.keyboard("date");
		assert.equal(typed, expected);
		assert.equal(isCutOff(), !whole);
	}
	assert.deepEqual(page.errors, []);
});
