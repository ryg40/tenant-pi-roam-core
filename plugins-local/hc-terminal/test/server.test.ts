// The socket on Pi Roam's real server against a stand-in core: owners only, no late input, no queue without a limit, and
// whose size the terminal has.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { subscribe, unsubscribe } from "node:diagnostics_channel";
import { EventEmitter } from "node:events";
import { cp, mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import type { Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, afterEach, before, beforeEach, describe, it, mock } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, isChordError, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { WebSocket, type WebSocketHandle } from "@earendil-works/pi-roam/v1/server";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { ids, owner, person, testServer, thingsStore } from "@earendil-works/pi-roam/v1/testing";
import { CoreLink, FRAME } from "../core-link.ts";
import { quotedPath, safeName } from "../file-name.ts";
import { attachPath, HcTerminals, putPath, SPARE_PATH } from "../own.ts";
import { servePage } from "../page-socket.ts";
import { SPARE_LIMIT } from "../server.ts";
import { SizeClaim } from "../size-claim.ts";
import {
	CLOSE_FORBIDDEN,
	CLOSE_POLICY,
	CLOSE_SPARE_IDLE,
	CLOSE_SPARE_LIMIT,
	inputFrame,
	type PageMessage,
	PROBE_ANSWER_MS,
	type ServerMessage,
	SPARE_IDLE_MS,
} from "../socket-protocol.ts";
import { OPEN_MS } from "../terminal-link.ts";
import { FIRST_CREDIT, standInCore } from "./stand-in-core.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const HELLO: PageMessage = {
	type: "hello",
	box: { cols: 80, rows: 24 },
	display: { fg: "#000000", bg: "#ffffff", cell: { width: 8, height: 16 } },
};

type Person = Extract<PiRoamPrincipal, { readonly kind: "person" }>;

const previous = process.env.HC_SOCKET;
let folder: string;
let server: Awaited<ReturnType<typeof testServer>>;
let core: Awaited<ReturnType<typeof standInCore>>;
const openSockets = new Set<WebSocket>();

before(async () => {
	folder = await mkdtemp(join(tmpdir(), "hc-terminal-"));
	// The plugin looks for the core here: never a real one.
	process.env.HC_SOCKET = join(folder, "core.sock");
	// A copy without `node_modules`: the server takes no plugin that has Pi Roam's own plugins below it.
	const plugin = join(folder, "hc-terminal");
	await cp(ROOT, plugin, { recursive: true, filter: (source) => !source.includes("node_modules") });
	server = await testServer({ plugins: [plugin] }, context);
});

after(async () => {
	await server.close(context);
	await rm(folder, { recursive: true, force: true });
	if (previous === undefined) delete process.env.HC_SOCKET;
	else process.env.HC_SOCKET = previous;
});

beforeEach(async () => {
	core = await standInCore(process.env.HC_SOCKET!);
});

afterEach(async () => {
	for (const socket of openSockets) socket.close();
	openSockets.clear();
	await core.stop();
});

/** A new sign-in of `who`, and its single-use address of `path`, made without asking the plugin. */
async function signedIn(who: Person, path = attachPath("t1")) {
	return await server.host.root(async (ctx) => {
		const signIns = await ctx.get(SignIns, {});
		const { person, name } = who;
		const { signIn } = await signIns.issue(
			{ person, name, provider: "test", subject: person, label: "test", kind: "browser" },
			ctx,
		);
		return { signIn, ...(await signIns.urlToken({ signIn, path }, ctx)) };
	}, context);
}

/** A page on the socket at `url`: what it got, and what it sends. */
async function pageAt(url: string) {
	const socket = new WebSocket(`ws://127.0.0.1:${server.port}${url}`);
	openSockets.add(socket);
	const page = {
		socket,
		messages: [] as ServerMessage[],
		/** What the person sees of it, in order: each screen, the output as its text, and how it was over. */
		shown: [] as string[],
		bytes: 0,
		beat: 0,
		isWhole: false,
		screen: 0,
		closed: 0,
	};
	socket.on("message", (data: Buffer, binary: boolean) => {
		if (binary) {
			page.bytes += data.length;
			page.shown.push(`output: ${data}`);
			return;
		}
		const message = JSON.parse(data.toString()) as ServerMessage;
		if (["screen", "ended", "gone", "lost"].includes(message.type)) page.shown.push(message.type);
		if (message.type === "marked") page.shown.push(`marked: ${message.mark}`);
		if (message.type === "beat") Object.assign(page, { beat: message.at, isWhole: message.isWhole });
		else page.messages.push(message);
		if (message.type === "screen") page.screen = message.screen;
	});
	socket.on("close", (code: number) => {
		openSockets.delete(socket);
		page.closed = code;
	});
	await new Promise((resolve, reject) => socket.once("open", resolve).once("error", reject));
	return {
		page,
		tell: (message: PageMessage) => socket.send(JSON.stringify(message)),
		type: (text: string, at = page.beat, screen = page.screen) =>
			socket.send(inputFrame("typed", at, screen, Buffer.from(text))),
		/** Sends a report of the mouse. */
		point: (at = page.beat) => socket.send(inputFrame("report", at, page.screen, Buffer.from("a report"))),
		count: (type: ServerMessage["type"]) => page.messages.filter((message) => message.type === type).length,
	};
}

/** Waits until `test` holds. */
async function eventually(what: string, test: () => boolean) {
	for (let end = Date.now() + 15_000; !test(); await new Promise((resolve) => setTimeout(resolve, 10)))
		if (Date.now() > end) assert.fail(`not in time: ${what}`);
}

/** Waits until the server knows that hc has read all that was typed so far. */
async function proved(page: Awaited<ReturnType<typeof pageAt>>["page"]) {
	const now = performance.now();
	await eventually("the proof", () => page.beat > now && page.isWhole);
}

/** A page's socket without a network, served for `address` (`undefined`: a waiting one), and what the page got. */
function bareSocket(address: string | undefined) {
	const socket = Object.assign(new EventEmitter(), {
		OPEN: 1,
		readyState: 1,
		code: 0,
		got: [] as string[],
		send(data: string | Uint8Array) {
			socket.got.push(typeof data === "string" ? (JSON.parse(data) as ServerMessage).type : "output");
		},
		close(code = 1000) {
			socket.readyState = 3;
			socket.code = code;
			socket.emit("close", code);
		},
	});
	servePage(socket as unknown as WebSocketHandle, process.env.HC_SOCKET!, address, context);
	return socket;
}

/** The owner's page, attached with a sign-in of its own. */
async function ownersPage(path = attachPath("t1")) {
	const who = (await owner(server, context)) as Person;
	const { signIn, url } = await signedIn(who, path);
	const at = await pageAt(url);
	at.tell(HELLO);
	await eventually("the screen", () => at.count("screen") === 1 && at.page.beat > 0);
	return { ...at, person: who.person, signIn };
}

describe("a terminal", () => {
	it("is for an owner: another person and a session's agent can neither attach nor type", async () => {
		const leo = (await person(server, { name: "Leo" }, context)) as Person;
		for (const principal of [leo, { kind: "worker", session: ids.session("s1") } as const])
			await assert.rejects(
				server.host.root(async (ctx) => void (await ctx.get(HcTerminals, {})), context, { principal }),
				(error) => isChordError(error) && error.code === "forbidden",
			);
		const { page, tell, type } = await pageAt((await signedIn(leo)).url);
		tell(HELLO);
		type("no", performance.now());
		await eventually("the close", () => page.closed === CLOSE_FORBIDDEN);
		assert.deepEqual([core.attached, core.typed, page.messages], [0, [], []]);
	});

	it("never gets input from the time without a link, nor late input", async () => {
		const { type, tell, count, page } = await ownersPage();
		/** Whether the server takes nothing now; then the person chooses the terminal again. */
		const isCutOff = async () => {
			const heard = count("dropped") > 0;
			page.messages.length = 0;
			tell({ type: "chosen" });
			return heard;
		};
		type("before");
		await eventually("the input", () => core.typed.length === 1);
		await proved(page);
		await core.stop();
		await eventually("the loss", () => count("lost") > 0);
		type("while lost");
		await eventually("the news", () => count("dropped") > 0);
		const old = page.screen;
		core = await standInCore(process.env.HC_SOCKET!);
		await eventually("the new link", () => count("screen") === 2);
		assert.ok(await isCutOff());
		type("late", page.beat - 4_000);
		await eventually("the news", () => count("dropped") > 0);
		assert.ok(await isCutOff());
		type("typed on the old screen", page.beat, old);
		await eventually("the news", () => count("dropped") > 0);
		assert.ok(await isCutOff());
		type("after");
		await eventually("the input", () => core.typed.length > 0);
		assert.deepEqual(core.typed, ["after"]);
		page.socket.close();
	});

	it("gets nothing of a line whose start was dropped, until the person chose it again", async () => {
		const { type, point, tell, count, page } = await ownersPage();
		point(page.beat - 4_000);
		type("a dropped report of the mouse stops nothing");
		type("echo ", page.beat - 4_000);
		type("date\r");
		await eventually("the news", () => count("dropped") > 0);
		type("date\r");
		tell({ type: "chosen" });
		type("after");
		await eventually("the input", () => core.typed.includes("after"));
		assert.deepEqual(core.typed, ["a dropped report of the mouse stops nothing", "after"]);
		page.socket.close();
	});

	it("says at the loss of its link whether hc confirmed no input before it, also while output goes on", async () => {
		const { type, tell, count, page } = await ownersPage();
		const lost = () => page.messages.filter((message) => message.type === "lost").map(({ isWhole }) => isWhole);
		type("read");
		await eventually("the input", () => core.typed.length === 1);
		await proved(page);
		await core.stop();
		await eventually("the loss", () => lost()[0] === true);
		core = await standInCore(process.env.HC_SOCKET!);
		await eventually("the new link", () => count("screen") === 2);
		core.pause();
		const output = setInterval(() => core.print(Buffer.from(".")), 100);
		type("echo ");
		await eventually("a beat", () => !page.isWhole);
		await core.stop();
		clearInterval(output);
		await eventually("the loss", () => lost().includes(false));
		core = await standInCore(process.env.HC_SOCKET!);
		await eventually("the next link", () => count("screen") === 3);
		type("date\r");
		tell({ type: "chosen" });
		type("after");
		await eventually("the input", () => core.typed.length > 0);
		assert.deepEqual(core.typed, ["after"]);
		page.socket.close();
	});

	it("hears of a line to another machine that hc lost and has again, though hc answers for the text before", async () => {
		const far = await ownersPage(attachPath("far/t1"));
		// The same words of a program are no loss, also with hc's CAN and CR elsewhere in the output.
		core.print(Buffer.from("\x18\rbuild\r\n[line to far lost; reconnecting...]\r\n"));
		far.type("echo ");
		await proved(far.page);
		assert.equal(far.count("lost"), 0);
		// Of hc 0.1.22, then of the source here.
		const notices = ["\x18\r\n[line to far lost; reconnecting...]\r\n", "\x18\r\x1b[0m\x1b[2K[line lost]"];
		for (const [at, notice] of notices.entries()) {
			core.print(Buffer.from(`output${notice}`));
			await eventually("the loss", () => far.count("lost") === at + 1);
			await eventually("the new link", () => far.count("screen") === at + 2);
		}
		far.page.socket.close();
	});

	it("takes no answer of another machine as a proof while hc can hold back its notice of a lost line", async () => {
		const far = await ownersPage(attachPath("far/t1"));
		core.print(Buffer.alloc(FIRST_CREDIT));
		await eventually("no credit", () => far.page.bytes === FIRST_CREDIT);
		far.type("echo ");
		await eventually("the input", () => core.typed.length === 1);
		far.tell({ type: "leave" });
		await eventually("the answer", () => far.count("left") === 1);
		assert.equal(far.page.messages.find((message) => message.type === "left")?.isWhole, false);
	});

	it("is closed with the sign-in that opened it, and with no other of the same person", async () => {
		const [ended, other] = [await ownersPage(), await ownersPage()];
		await server.host.root(async (ctx) => {
			await (await ctx.get(SignIns, {})).revoke({ person: ended.person, signIn: ended.signIn }, ctx);
		}, context);
		await eventually("the close", () => ended.page.closed === CLOSE_FORBIDDEN);
		other.type("still here");
		await eventually("the input", () => core.typed.length > 0);
		assert.deepEqual(core.typed, ["still here"]);
		other.page.socket.close();
	});

	it("gets a size report only for its own screen, also when another terminal took the address", async () => {
		const report = (width: number) => `\x1b[48;24;80;384;${width}t`;
		const first = await ownersPage();
		first.tell({ type: "size-report", screen: 1, report: report(640) });
		await eventually("the report", () => core.reports.length === 1);
		// A new link to the same terminal: the page has not drawn its screen when it sends the first report.
		await core.stop();
		await eventually("the loss", () => first.count("lost") > 0);
		core = await standInCore(process.env.HC_SOCKET!);
		await eventually("the new link", () => first.count("screen") === 2);
		first.tell({ type: "size-report", screen: 1, report: report(640) });
		first.tell({ type: "size-report", screen: 2, report: report(800) });
		await eventually("the report", () => core.reports.length > 0);
		assert.deepEqual(core.reports, [report(800)]);
		first.page.socket.close();
		// Another terminal takes the address, and the page comes on a new socket. It drew no screen of it yet.
		await core.stop();
		core = await standInCore(process.env.HC_SOCKET!);
		core.created = 11;
		const next = await ownersPage();
		next.tell({ type: "size-report", screen: 0, report: report(640) });
		next.type("ok");
		await eventually("the input", () => core.typed.length > 0);
		assert.deepEqual([core.typed, core.reports], [["ok"], []]);
		next.page.socket.close();
	});

	it("gets no more output from hc than its page has drawn", async () => {
		const { page, tell } = await ownersPage();
		const flood = Buffer.alloc(1024 * 1024, "x");
		for (let round = 0; round < 20; round++) core.print(flood);
		await eventually("the first credit's worth", () => page.bytes === FIRST_CREDIT);
		assert.equal(core.granted, 0, "a page that draws nothing gives no credit");
		tell({ type: "ack", screen: 1, bytes: 1000 });
		await eventually("the credit", () => core.granted === 1000);
		core.print(flood);
		await eventually("as much more", () => page.bytes === FIRST_CREDIT + 1000);
		tell({ type: "ack", screen: 0, bytes: 5000 });
		tell({ type: "ack", screen: 1, bytes: 1 });
		await eventually("the credit", () => core.granted > 1000);
		assert.equal(core.granted, 1001, "drawn output of an older link is no credit for this one");
		page.socket.close();
	});

	it("answers the newest mark only after hc answered, behind the output before the answer", async () => {
		const { page, tell, type } = await ownersPage();
		const marks = () => page.shown.filter((line) => line.startsWith("marked: "));
		const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
		const held: (() => void)[] = [];
		core.onQuestion = (answer) => void held.push(answer);
		const flood = setInterval(() => core.print(Buffer.from(".")), 5);
		try {
			type("x");
			await pause(400);
			for (const mark of [1, 2, 3]) tell({ type: "mark", mark });
			await pause(300);
			assert.deepEqual(marks(), []);
			// A mark takes several questions: each round answers those that wait, and the last round frees the mark.
			let word = "";
			for (let round = 1; !marks().includes("marked: 3"); round++) {
				await eventually("a question", () => held.length > 0);
				word = `<round ${round}>`;
				// In a flood the server holds this output for some milliseconds: the answers come right behind it.
				core.print(Buffer.from(word));
				for (const answer of held.splice(0)) answer();
				await pause(300);
			}
			const before = page.shown.slice(0, page.shown.indexOf("marked: 3"));
			const output = before.map((line) => (line.startsWith("output: ") ? line.slice(8) : "")).join("");
			assert.ok(output.includes(word));
		} finally {
			clearInterval(flood);
		}
		core.onQuestion = undefined;
		for (const answer of held.splice(0)) answer();

		// Without credit hc holds output back, and its answers go ahead of it.
		core.print(Buffer.alloc(FIRST_CREDIT));
		await eventually("no credit", () => page.bytes >= FIRST_CREDIT);
		tell({ type: "mark", mark: 4 });
		await pause(500);
		assert.ok(!marks().includes("marked: 4"));
		tell({ type: "ack", screen: page.screen, bytes: page.bytes });
		await eventually("credit again", () => marks().includes("marked: 4"));

		// No answer: the link ends, and the mark with it.
		core.onQuestion = () => {};
		tell({ type: "mark", mark: 5 });
		await eventually("the loss", () => page.shown.includes("lost"));
		assert.ok(!marks().includes("marked: 5"));
	});

	it("answers a mark, proves the input and keeps the link while hc waits for a busy disk", async (t) => {
		// The time goes on only behind an answer that the server has read since the last step, and two steps are shorter than
		// hc may be silent. So the link holds, however slow the computer is. The answer that waits for the disk is due for
		// longer than that.
		let now = performance.now();
		t.mock.method(performance, "now", () => now);
		const { page, count, tell, type } = await ownersPage();
		let waitsForDisk = false;
		core.onQuestion = (answer, needsDisk) => {
			if (needsDisk) waitsForDisk = true;
			else answer();
		};
		await eventually("the question that waits", () => waitsForDisk);
		tell({ type: "mark", mark: 1 });
		await eventually("the mark", () => page.shown.includes("marked: 1"));
		// No mark is open any more: only the link's own periodic question can prove these.
		for (const inputs of [1, 2, 3]) {
			type("x");
			await eventually("the input", () => core.typed.length === inputs);
			now += PROBE_ANSWER_MS * 0.4;
			await eventually("the proof", () => page.beat === now && page.isWhole);
		}
		assert.equal(count("lost"), 0);
	});

	it("tells the status behind the screen, also when the first size of hc comes after both attachments", async () => {
		core.status = { app: "pi", state: "idle" };
		core.onFirstSize = (send) => setTimeout(send, 100);
		const { page, count } = await ownersPage();
		await eventually("the status", () => count("status") > 0);
		const order = page.messages.map(({ type }) => type).filter((type) => type === "screen" || type === "status");
		assert.deepEqual(order, ["screen", "status"]);
	});

	it("carries the terminal start on screen and ends as gone when another terminal takes the same address", async () => {
		const { page, count, type } = await ownersPage();
		const screen = page.messages.find(
			(message): message is Extract<ServerMessage, { readonly type: "screen" }> => message.type === "screen",
		);
		assert.equal(screen?.created, 1);
		core.created = 2;
		await eventually("gone after replacement", () => count("gone") === 1);
		type("for old");
		await eventually("dropped after replacement", () => count("dropped") === 1);
		assert.deepEqual(core.typed, []);
		page.socket.close();

		// Replacement across a disconnect-reconnect also ends as gone instead of sending a screen for the new start.
		core.created = 1;
		const next = await ownersPage();
		await core.stop();
		await eventually("lost before replacement", () => next.count("lost") === 1);
		core = await standInCore(process.env.HC_SOCKET!);
		core.created = 2;
		await eventually("gone or screen on reconnect", () => next.count("gone") === 1 || next.count("screen") > 1);
		assert.equal(next.count("gone"), 1);
		assert.equal(next.count("screen"), 1);
		next.type("for old");
		await eventually("dropped after reconnect replacement", () => next.count("dropped") === 1);
		assert.deepEqual(core.typed, []);
		next.page.socket.close();

		// A core that names no start at the attachments can't be told apart from another terminal: a loss, and no screen.
		core.created = 1;
		const omitted = await ownersPage();
		await core.stop();
		await eventually("lost before the older core", () => omitted.count("lost") === 1);
		core = await standInCore(process.env.HC_SOCKET!);
		core.omitAttachCreated = true;
		const refused = () =>
			omitted.page.messages.some((message) => message.type === "lost" && message.why === "protocol");
		await eventually("the refusal of the older core", refused);
		assert.equal(omitted.count("screen"), 1);
		omitted.page.socket.close();

		// Replacement between viewer and observer attachment ends as gone before sending screen or any observer bytes.
		core.omitAttachCreated = false;
		core.created = 1;
		core.onAttach = (observe) => {
			if (observe) core.created = 2;
		};
		core.onObserved = () => core.print(Buffer.from("REPLACEMENT"));
		const who = (await owner(server, context)) as Person;
		const swap = await pageAt((await signedIn(who)).url);
		swap.tell(HELLO);
		await eventually("gone on viewer/observer mismatch", () => swap.count("gone") === 1);
		assert.equal(swap.count("screen"), 0);
		assert.equal(swap.page.bytes, 0);
		swap.page.socket.close();
	});

	it("forwards input to hc before flushing a held flood batch, bypasses holding while blocked, and preserves byte order", async () => {
		core.status = { app: "pi", state: "working" };
		let clock = performance.now();
		const nowMock = mock.method(performance, "now", () => clock);
		const order: string[] = [];
		const origCoreSend = CoreLink.prototype.send;
		const sendMock = mock.method(
			CoreLink.prototype,
			"send",
			function (this: CoreLink, channel: number, kind: number, body: Uint8Array) {
				if (channel !== 0 && kind === FRAME.data) order.push(`core:${Buffer.from(body).toString()}`);
				return origCoreSend.call(this, channel, kind, body);
			},
		);
		const made: Socket[] = [];
		const onMade = (message: unknown) => made.push((message as { readonly socket: Socket }).socket);
		subscribe("net.client.socket", onMade);
		let received = "";
		const statuses: { readonly app: string; readonly blocked: boolean }[] = [];
		let beforeInputCount = 0;
		let beatAt = 0;
		let screenNum = 0;
		const socket = Object.assign(new EventEmitter(), {
			OPEN: 1,
			readyState: 1,
			send(data: string | Uint8Array) {
				if (typeof data === "string") {
					const message = JSON.parse(data) as ServerMessage;
					if (message.type === "beat") beatAt = message.at;
					else if (message.type === "screen") screenNum = message.screen;
					else if (message.type === "status") {
						statuses.push({ app: message.app, blocked: message.blocked });
						order.push(`socket:status:${message.blocked}`);
					} else if (message.type === "before-input") {
						beforeInputCount += 1;
						order.push("socket:before-input");
					}
					return;
				}
				const text = Buffer.from(data).toString();
				received += text;
				order.push(`socket:output:${text}`);
			},
			close() {
				socket.readyState = 3;
				socket.emit("close", 1000);
			},
		});
		try {
			servePage(socket as unknown as WebSocketHandle, process.env.HC_SOCKET!, "t1", context);
			socket.emit("message", Buffer.from(JSON.stringify(HELLO)), false);
			await eventually("screen", () => screenNum === 1);
			const reader = made.find((s) => s.readyState === "open" && s.remoteAddress === undefined)!;
			await eventually("initial app status", () => statuses.length === 1);
			assert.deepEqual(
				statuses,
				[{ app: "pi", blocked: false }],
				"initial status forwards app and non-blocked state",
			);

			let expected = "FIRST\n";
			core.print(Buffer.from("FIRST\n"));
			await eventually("first output", () => received === expected);

			// Advance past the server's grace window until a chunk is held synchronously on receipt.
			let enteredHold = false;
			for (let i = 0; i < 40; i++) {
				clock += 50;
				const piece = `F${i}\n`;
				expected += piece;
				let syncHeld = false;
				let sawData = false;
				const before = received.length;
				let targetRead = Number.POSITIVE_INFINITY;
				const onData = () => {
					if (reader.bytesRead < targetRead) return;
					sawData = true;
					syncHeld = received.length === before;
				};
				reader.on("data", onData);
				core.print(Buffer.from(piece));
				targetRead = core.sent;
				await eventually(`read F${i}`, () => sawData);
				reader.off("data", onData);
				await eventually(`flush F${i}`, () => received === expected);
				if (syncHeld) {
					enteredHold = true;
					break;
				}
			}
			assert.ok(enteredHold, "flood output entered server coalescing");
			assert.equal(beforeInputCount, 0, "timer-flushed flood batches send no before-input message");

			// Deliver two chunks in one synchronous read so both sit in one held batch, then emit input synchronously.
			const readListeners = reader.listeners("data") as ((bytes: Buffer) => void)[];
			reader.removeAllListeners("data");
			let combined = Buffer.alloc(0);
			let targetRead = Number.POSITIVE_INFINITY;
			let checkedBatch = false;
			let batchOrder: string[] = [];
			let wasHeld = false;
			const onBatch = (bytes: Buffer) => {
				combined = Buffer.concat([combined, bytes]);
				if (reader.bytesRead < targetRead) return;
				const payload = combined;
				combined = Buffer.alloc(0);
				for (const listener of readListeners) listener(payload);
				wasHeld = !received.includes("HELD1\n") && !received.includes("HELD2\n");
				order.length = 0;
				socket.emit("message", Buffer.from(inputFrame("typed", beatAt, screenNum, Buffer.from("k"))), true);
				batchOrder = [...order];
				checkedBatch = true;
			};
			reader.on("data", onBatch);
			expected += "HELD1\nHELD2\n";
			core.print(Buffer.from("HELD1\n"));
			core.print(Buffer.from("HELD2\n"));
			targetRead = core.sent;
			await eventually("held batch checked", () => checkedBatch);
			reader.removeAllListeners("data");
			for (const listener of readListeners) reader.on("data", listener);
			assert.equal(wasHeld, true, "both chunks waited in one held batch before input");
			assert.deepEqual(
				batchOrder,
				["core:k", "socket:before-input", "socket:output:HELD1\nHELD2\n"],
				"input forwards to hc, then before-input marks the flushed held flood batch",
			);
			// Input with no held bytes sends no before-input message.
			order.length = 0;
			socket.emit("message", Buffer.from(inputFrame("typed", beatAt, screenNum, Buffer.from("m"))), true);
			assert.deepEqual(order, ["core:m"], "input without held bytes sends no before-input message");
			await eventually("input reached core", () => core.typed.includes("k") && core.typed.includes("m"));
			assert.equal(received, expected);

			// Transition to blocked: every chunk in a sustained burst must bypass holding synchronously.
			core.status = { app: "pi", state: "blocked", kind: "permission" };
			await eventually("blocked status forwarded", () => statuses.at(-1)?.blocked === true);
			assert.deepEqual(statuses.at(-1), { app: "pi", blocked: true });
			for (let i = 0; i < 15; i++) {
				clock += 50;
				const piece = i === 14 ? "ALLOW? [y/n]" : `B${i}\n`;
				expected += piece;
				let sawData = false;
				let immediate = false;
				let chunkTarget = Number.POSITIVE_INFINITY;
				const onData = () => {
					if (reader.bytesRead < chunkTarget) return;
					sawData = true;
					immediate = received === expected;
				};
				reader.on("data", onData);
				core.print(Buffer.from(piece));
				chunkTarget = core.sent;
				await eventually(`blocked chunk ${i}`, () => sawData);
				reader.off("data", onData);
				assert.equal(immediate, true, `chunk ${i} while blocked must not be held`);
			}
			assert.equal(received, expected);
			assert.equal(beforeInputCount, 1, "only the input-flushed held batch sent before-input");
		} finally {
			socket.close();
			unsubscribe("net.client.socket", onMade);
			sendMock.mock.restore();
			nowMock.mock.restore();
			await eventually("core disconnected", () => core.connections === 0);
		}
	});
});

describe("a waiting socket", () => {
	it("enforces owner status and sign-in while waiting, including live revocation", async () => {
		const leo = (await person(server, { name: "Leo" }, context)) as Person;
		for (const principal of [leo, { kind: "worker", session: ids.session("s2") } as const])
			await assert.rejects(
				server.host.root(async (ctx) => void (await (await ctx.get(HcTerminals, {})).spare({}, ctx)), context, {
					principal,
				}),
				(error) => isChordError(error) && error.code === "forbidden",
			);
		const denied = await pageAt((await signedIn(leo, SPARE_PATH)).url);
		await eventually("non-owner waiting socket closed", () => denied.page.closed === CLOSE_FORBIDDEN);
		assert.equal(core.attached, 0);

		// Revoking the sign-in of a waiting socket closes it before hello; another sign-in's waiting socket still binds.
		const who = (await owner(server, context)) as Person;
		const endedSignIn = await signedIn(who, SPARE_PATH);
		const liveSignIn = await signedIn(who, SPARE_PATH);
		const [revoked, kept] = [await pageAt(endedSignIn.url), await pageAt(liveSignIn.url)];
		await eventually("both waiting sockets beat", () => revoked.page.beat > 0 && kept.page.beat > 0);
		await server.host.root(async (ctx) => {
			await (await ctx.get(SignIns, {})).revoke({ person: who.person, signIn: endedSignIn.signIn }, ctx);
		}, context);
		await eventually("revoked waiting socket closed", () => revoked.page.closed === CLOSE_FORBIDDEN);
		kept.tell({ ...HELLO, address: "t1" });
		await eventually("kept waiting socket binds", () => kept.count("screen") === 1);
		kept.type("still owner");
		await eventually("kept waiting socket types", () => core.typed.includes("still owner"));
		kept.page.socket.close();

		// Revoking owner status while waiting closes the waiting socket before hello.
		const kim = (await person(server, { name: "Kim" }, context)) as Person;
		const things = await thingsStore(server.host, context);
		await things.setOwner({ person: kim.person, owner: true }, context);
		const kimWait = await pageAt((await signedIn(kim, SPARE_PATH)).url);
		await eventually("kim waiting socket beats", () => kimWait.page.beat > 0);
		await things.setOwner({ person: kim.person, owner: false }, context);
		await eventually("kim waiting socket closed on owner revoke", () => kimWait.page.closed === CLOSE_FORBIDDEN);
	});

	it("caps unbound waiting sockets per sign-in and releases the slot on bind", async () => {
		const who = (await owner(server, context)) as Person;
		const { signIn } = await signedIn(who, SPARE_PATH);
		const openWaiting = async () => {
			const { url } = await server.host.root(
				async (ctx) => (await ctx.get(SignIns, {})).urlToken({ signIn, path: SPARE_PATH }, ctx),
				context,
			);
			return await pageAt(url);
		};
		const held: Awaited<ReturnType<typeof pageAt>>[] = [];
		for (let i = 0; i < SPARE_LIMIT; i++) {
			const one = await openWaiting();
			await eventually(`waiting socket ${i} beats`, () => one.page.beat > 0);
			held.push(one);
		}
		const over = await openWaiting();
		await eventually("excess waiting socket closed", () => over.page.closed === CLOSE_SPARE_LIMIT);

		// Binding one waiting socket frees its unbound slot for a replacement.
		held[0]!.tell({ ...HELLO, address: "t1" });
		await eventually("bound socket gets screen", () => held[0]!.count("screen") === 1);
		const replacement = await openWaiting();
		await eventually("replacement waiting socket beats", () => replacement.page.beat > 0);
		assert.equal(replacement.page.closed, 0);
		for (const one of [...held, replacement]) one.page.socket.close();
	});

	it("requires a valid address on waiting hello, refuses it on fixed, and closes on bad or second hello", async () => {
		const who = (await owner(server, context)) as Person;
		// Waiting socket: missing address, invalid address, malformed JSON -> all close with CLOSE_POLICY and never attach.
		for (const raw of [
			JSON.stringify(HELLO),
			JSON.stringify({ ...HELLO, address: "../t1" }),
			JSON.stringify({ ...HELLO, address: "~spare" }),
			"{not-json",
		]) {
			const at = await pageAt((await signedIn(who, SPARE_PATH)).url);
			await eventually("waiting beats", () => at.page.beat > 0);
			at.page.socket.send(raw);
			await eventually(`bad hello closes (${raw})`, () => at.page.closed === CLOSE_POLICY);
		}
		assert.equal(core.attached, 0);

		// Fixed socket refuses address in hello and never attaches.
		const fixedAddr = await pageAt((await signedIn(who, attachPath("t1"))).url);
		await eventually("fixed beats", () => fixedAddr.page.beat > 0);
		fixedAddr.tell({ ...HELLO, address: "t1" });
		await eventually("fixed socket refuses hello.address", () => fixedAddr.page.closed === CLOSE_POLICY);
		assert.equal(core.attached, 0);

		// Second hello closes both a bound waiting socket and a fixed socket.
		const bound = await pageAt((await signedIn(who, SPARE_PATH)).url);
		await eventually("bound waiting beats", () => bound.page.beat > 0);
		bound.tell({ ...HELLO, address: "t1" });
		await eventually("bound waiting screen", () => bound.count("screen") === 1);
		bound.tell({ ...HELLO, address: "t1" });
		await eventually("second hello closes bound waiting socket", () => bound.page.closed === CLOSE_POLICY);

		const fixed = await ownersPage();
		fixed.tell(HELLO);
		await eventually("second hello closes fixed socket", () => fixed.page.closed === CLOSE_POLICY);
	});

	it("closes an unused waiting socket after its idle timeout and keeps one that bound in time", () => {
		mock.timers.enable({ apis: ["setTimeout", "setInterval"] });
		try {
			const [unused, bound] = [bareSocket(undefined), bareSocket(undefined)];
			mock.timers.tick(SPARE_IDLE_MS - 1);
			assert.equal(unused.code, 0);
			bound.emit("message", Buffer.from(JSON.stringify({ ...HELLO, address: "t1" })), false);
			mock.timers.tick(1);
			assert.deepEqual([unused.code, bound.code], [CLOSE_SPARE_IDLE, 0]);
			bound.close();
		} finally {
			mock.timers.reset();
		}
	});
});

describe("parallel viewer and observer attach", () => {
	it("sends both attachments concurrently and holds observer frames until viewer resolves", async () => {
		const who = (await owner(server, context)) as Person;
		let releaseViewer: (() => void) | undefined;
		let observerAnswered = false;
		core.onObserved = () => core.print(Buffer.from("EARLY"));
		core.attachHandler = (observe, reply) => {
			if (!observe) releaseViewer = () => reply();
			else {
				reply();
				observerAnswered = true;
			}
		};
		const at = await pageAt((await signedIn(who)).url);
		await eventually("beat", () => at.page.beat > 0);
		at.tell(HELLO);
		// Observer arrives and answers while viewer is still pending: proves both attaches went out concurrently.
		await eventually("observer answered while viewer held", () => observerAnswered && releaseViewer !== undefined);
		await new Promise((resolve) => setTimeout(resolve, 40));
		assert.equal(at.count("screen"), 0, "no screen before viewer resolves");
		assert.equal(at.page.bytes, 0, "no observer bytes before viewer resolves");

		releaseViewer!();
		await eventually("screen and held bytes flush", () => at.count("screen") === 1 && at.page.bytes >= 5);
		at.type("ok");
		await eventually("early input reaches program", () => core.typed.includes("ok"));
		assert.equal(at.count("dropped"), 0, "no dropped input after observer-first attach");
		at.page.socket.close();
	});

	it("emits no screen or observer bytes when observer answers first and viewer is refused", async () => {
		const who = (await owner(server, context)) as Person;
		for (const [kind, expectedType] of [
			["not_found", "gone"],
			["unavailable", "lost"],
		] as const) {
			let releaseViewer: ((error?: { readonly kind: string; readonly message: string }) => void) | undefined;
			let observerAnswered = false;
			core.onObserved = () => core.print(Buffer.from("SECRET"));
			core.attachHandler = (observe, reply) => {
				if (!observe) releaseViewer = reply;
				else {
					reply();
					observerAnswered = true;
				}
			};
			const at = await pageAt((await signedIn(who)).url);
			await eventually("beat", () => at.page.beat > 0);
			at.tell(HELLO);
			await eventually(`observer answered before ${kind}`, () => observerAnswered && releaseViewer !== undefined);
			releaseViewer!({ kind, message: "refused" });
			await eventually(`${expectedType} after viewer refused`, () => at.count(expectedType) >= 1);
			assert.equal(at.count("screen"), 0, `no screen on viewer ${kind}`);
			assert.equal(at.page.bytes, 0, `no observer bytes on viewer ${kind}`);
			at.page.socket.close();
		}
	});

	it("emits no screen or observer bytes when observer answers first with a different created_ms", async () => {
		const who = (await owner(server, context)) as Person;
		let releaseViewer: (() => void) | undefined;
		let observerAnswered = false;
		core.created = 2;
		core.onObserved = () => core.print(Buffer.from("WRONG"));
		core.attachHandler = (observe, reply) => {
			if (!observe) {
				releaseViewer = () => {
					core.created = 1;
					reply();
				};
			} else {
				reply();
				observerAnswered = true;
			}
		};
		const at = await pageAt((await signedIn(who)).url);
		await eventually("beat", () => at.page.beat > 0);
		at.tell(HELLO);
		await eventually("observer answered first", () => observerAnswered && releaseViewer !== undefined);
		releaseViewer!();
		await eventually("gone on observer-first created_ms mismatch", () => at.count("gone") === 1);
		assert.equal(at.count("screen"), 0);
		assert.equal(at.page.bytes, 0);
		at.page.socket.close();
	});

	it("tells hc the look that the page has once hc opened, and only when it is another one", async () => {
		const look = (width: number) => ({ ...HELLO.display, cell: { width, height: 16 } });
		for (const [changes, told] of [
			[[8], [10, 8]],
			[[8, 10], [10]],
		] as const) {
			const replies: (() => void)[] = [];
			core.attachHandler = (_observe, reply) => replies.push(reply);
			const at = await pageAt((await signedIn((await owner(server, context)) as Person)).url);
			await eventually("beat", () => at.page.beat > 0);
			at.tell({ ...HELLO, box: null, display: look(10) });
			await eventually("both asked", () => replies.length === 2);
			for (const width of changes) at.tell({ type: "display", display: look(width) });
			// A ping is answered in order: the server has read the looks.
			at.page.socket.ping();
			await new Promise((resolve) => at.page.socket.once("pong", resolve));
			for (const reply of replies) reply();
			await eventually("the screen", () => at.count("screen") === 1);
			at.tell({ type: "take", cols: 100, rows: 25 });
			at.type("ok");
			await eventually("the input", () => core.typed.splice(0).length === 1);
			assert.deepEqual(
				core.cells.splice(0),
				told.map((width) => [width, 16]),
			);
			assert.deepEqual(core.size, { cols: 100, rows: 25 });
			at.page.socket.close();
			await eventually("the page left", () => core.connections === 0);
		}
	});

	for (const closing of ["viewer", "observer"] as const)
		for (const when of ["before", "after"] as const) {
			/**
			 * What a page shows of an opening in which the stream of `closing` closes before the other one's answer, each
			 * read for itself, or right after it, all read at once. The page hears the end of type `over`, then it leaves.
			 */
			const shownOf = async (over: "lost" | "ended", facts?: object) => {
				let answerFirst: (() => void) | undefined;
				let answerLast: (() => void) | undefined;
				core.onObserved = () => core.print(Buffer.from("last screen"));
				core.attachHandler = (observe, reply) => {
					if (observe === (closing === "observer")) answerFirst = reply;
					else answerLast = reply;
				};
				const at = await pageAt((await signedIn((await owner(server, context)) as Person)).url);
				await eventually("beat", () => at.page.beat > 0);
				// The server runs in this process: its connection to the core is made here, the only one without an address.
				const made: Socket[] = [];
				const onMade = (message: unknown) => made.push((message as { readonly socket: Socket }).socket);
				subscribe("net.client.socket", onMade);
				at.tell(HELLO);
				await eventually("both asked", () => answerFirst !== undefined && answerLast !== undefined);
				unsubscribe("net.client.socket", onMade);
				const reader = made.find((socket) => socket.readyState === "open" && socket.remoteAddress === undefined)!;
				const before = core.sent;
				await eventually("all read", () => reader.bytesRead === before);
				if (when === "before") {
					answerFirst!();
					core.endStream(closing, facts);
					const { sent } = core;
					await eventually("the first answer and the close read", () => reader.bytesRead === sent);
					answerLast!();
				} else {
					// The server gets all of it as one buffer, however the stream was read.
					const read = reader.listeners("data") as ((bytes: Buffer) => void)[];
					reader.removeAllListeners("data");
					let all = Buffer.alloc(0);
					let sent = 0;
					reader.on("data", (bytes: Buffer) => {
						all = Buffer.concat([all, bytes]);
						if (all.length < sent) return;
						for (const listener of read) listener(all);
						all = Buffer.alloc(0);
					});
					answerFirst!();
					answerLast!();
					core.endStream(closing, facts);
					sent = core.sent - before;
				}
				await eventually(`the page hears "${over}"`, () => at.count(over) > 0);
				// What comes after the end shows too: the answer to this is the last message.
				at.tell({ type: "leave" });
				await eventually("the page left", () => at.page.closed !== 0);
				return at.page.shown;
			};

			it(`shows nothing when the ${closing}'s stream closes ${when} the other answer`, async () => {
				assert.deepEqual(await shownOf("lost"), ["lost"]);
			});

			it(`shows the last screen, then the end, when the ${closing}'s stream ends ${when} the other answer`, async () => {
				const shown = await shownOf("ended", { finished_ms: 5, exit_code: 3 });
				assert.deepEqual(shown, ["screen", "output: last screen", "ended"]);
			});
		}

	it("attaches nothing for a page that is gone before hc answers the hello", async () => {
		let answer: (() => void) | undefined;
		core.onHello = (now) => {
			answer = now;
		};
		const socket = bareSocket("t1");
		socket.emit("message", Buffer.from(JSON.stringify(HELLO)), false);
		await eventually("the hello to hc", () => answer !== undefined);
		socket.close();
		answer!();
		await eventually("no connection to hc", () => core.connections === 0);
		assert.deepEqual([core.attached, core.sizes], [0, []]);
	});

	describe("while hc answers only one of them", () => {
		/** A page whose viewer never gets its answer, with the observer's stream open. The clock stands. */
		const pending = async () => {
			core.attachHandler = (observe, reply) => {
				if (observe) reply();
			};
			const socket = bareSocket("t1");
			socket.emit("message", Buffer.from(JSON.stringify(HELLO)), false);
			await turnsUntil(() => core.attached === 1);
			return socket;
		};
		/** Waits for `test` without a timer, for at most 3 s. */
		const turnsUntil = async (test: () => boolean) => {
			for (const end = performance.now() + 3_000; !test() && performance.now() < end; )
				await new Promise((resolve) => setImmediate(resolve));
		};
		/** The page heard of a loss and saw no screen, and hc has no connection of it any more. */
		const isOver = async (socket: Awaited<ReturnType<typeof pending>>) => {
			await turnsUntil(() => socket.got.includes("lost") && core.connections === 0);
			const shown = ["screen", "output", "ended", "gone", "lost"];
			assert.deepEqual(
				socket.got.filter((type) => shown.includes(type)),
				["lost"],
			);
			assert.equal(core.connections, 0);
			socket.close();
		};

		it("ends after a time, also when other frames keep coming", async () => {
			mock.timers.enable({ apis: ["setTimeout"] });
			try {
				const socket = await pending();
				// The clock of the core's own limit stands, as each frame would set it back.
				mock.timers.tick(OPEN_MS);
				await isOver(socket);
			} finally {
				mock.timers.reset();
			}
		});

		it("ends when too much is held", async () => {
			// No limit of time can end it here: the clock stands.
			mock.timers.enable({ apis: ["setTimeout"] });
			try {
				const socket = await pending();
				for (let i = 0; i < 5_000; i++) core.resize({ cols: 81 + (i % 2), rows: 24 });
				await isOver(socket);
			} finally {
				mock.timers.reset();
			}
		});

		it("ends at once when the page closes", async () => {
			const who = (await owner(server, context)) as Person;
			core.attachHandler = (observe, reply) => {
				if (observe) reply();
			};
			const at = await pageAt((await signedIn(who)).url);
			await eventually("beat", () => at.page.beat > 0);
			at.tell(HELLO);
			await eventually("the observer's answer", () => core.attached === 1);
			const closed = performance.now();
			at.page.socket.close();
			await eventually("no connection to hc", () => core.connections === 0);
			assert.ok(performance.now() - closed < 1_000, "not only at hc's own limit of 2 s");
		});
	});
});

describe("the size of a terminal", () => {
	/** The person did nothing lately: what a page does shortly after a use is in `size-claim.test.ts`. */
	const NO_USE = () => undefined;
	/** An owner's page whose box has `cols` columns, and whether its window has the focus. */
	const pageOf = async (cols: number, focus: boolean) => {
		const who = (await owner(server, context)) as Person;
		const at = await pageAt((await signedIn(who)).url);
		const window = { focus };
		const size = new SizeClaim({ cols, rows: 24 }, at.tell, () => window.focus, NO_USE);
		at.page.socket.on("message", (data: Buffer, binary: boolean) => {
			if (binary) return;
			const message = JSON.parse(data.toString()) as ServerMessage;
			if (message.type === "screen") size.attached();
			else if (message.type === "size") size.told(message);
		});
		at.tell({ ...HELLO, box: size.wanted });
		await eventually("the screen", () => at.count("screen") === 1 && at.page.beat > 0);
		return { ...at, size, window };
	};
	/**
	 * The changes of the size so far. Each round goes from hc to each page and back, behind all that was sent before it, so
	 * a page that answers a change with another one is in it: a fight of two pages gives one more in each round.
	 */
	const changes = async (...pages: readonly Awaited<ReturnType<typeof pageOf>>[]) => {
		for (let round = 0; round < 4; round++) {
			const before = pages.map(({ page }) => page.bytes);
			core.print(Buffer.from("."));
			await eventually("the output", () => pages.every(({ page }, index) => page.bytes > before[index]!));
			const typed = core.typed.length;
			for (const page of pages) page.point();
			await eventually("the input", () => core.typed.length === typed + pages.length);
		}
		return core.sizes.splice(0);
	};

	it("goes from viewer to viewer by the person only: two pages and a Herdr window do not fight over it", async () => {
		// Two computers: the window of each page has the focus there.
		const a = await pageOf(100, true);
		assert.deepEqual(await changes(a), ["100x24"]);
		const b = await pageOf(60, true);
		assert.equal(b.page.messages.find((m) => m.type === "screen")?.cols, 60, "first paint fits the new page");
		assert.deepEqual(await changes(a, b), ["60x24"]);
		core.resize({ cols: 200, rows: 50 });
		assert.deepEqual(await changes(a, b), ["200x50"]);
		// A box that changes by itself takes nothing back, and the person's press does, once.
		a.size.resized({ cols: 90, rows: 24 });
		assert.deepEqual(await changes(a, b), []);
		a.size.used();
		assert.deepEqual(await changes(a, b), ["90x24"]);
		b.size.focused();
		assert.deepEqual(await changes(a, b), ["60x24"]);
		// The box follows in the page that has the size.
		b.size.resized({ cols: 70, rows: 24 });
		assert.deepEqual(await changes(a, b), ["70x24"]);
		// A lost link of both: each attaches anew by itself, and only the page that had the size takes it.
		await core.stop();
		core = await standInCore(process.env.HC_SOCKET!);
		await eventually("the new links", () => a.count("screen") === 2 && b.count("screen") === 2);
		await changes(a, b);
		assert.equal(core.size.cols, 70);
		for (const { page } of [a, b]) page.socket.close();
	});

	it("is not taken by a page in the background, also when no one else shows the terminal", async () => {
		const back = await pageOf(100, false);
		back.size.focused();
		assert.deepEqual(await changes(back), []);
		back.window.focus = true;
		back.size.focused();
		assert.deepEqual(await changes(back), ["100x24"]);
		back.window.focus = false;
		back.size.blurred();
		back.size.resized({ cols: 90, rows: 24 });
		assert.deepEqual(await changes(back), []);
		back.page.socket.close();
	});
});

describe("a file for a terminal", () => {
	const put = (url: string, body: string) =>
		fetch(`http://127.0.0.1:${server.port}${url}`, { method: "PUT", body, signal: AbortSignal.timeout(15_000) });

	it("goes to hc under a harmless name, and its path is one word of a shell that runs nothing", async () => {
		const who = (await owner(server, context)) as Person;
		for (const name of ["-rf 'x' \"$(touch hit)\".png", "a\nrm -r b;`id`.txt", "../../etc/passwd", "🙂 Übung.pdf"]) {
			const safe = safeName(name);
			const { url } = await signedIn(who, putPath("t1", safe));
			const answer = await put(url, "bytes");
			const { kind, path } = (await answer.json()) as { readonly kind: string; readonly path: string };
			assert.equal(kind, "put");
			assert.deepEqual(core.put.splice(0), [{ terminal: "t1", name: safe, text: "bytes" }]);
			const word = quotedPath(path)!;
			const read = execFileSync("/bin/sh", ["-c", `printf '%s\\n' ${word}`]).toString();
			assert.equal(read, `${path}\n`);
			assert.match(safe, /^[^-/\n'"`$;][^/\n'"`$;]*$/);
		}
	});

	it("is taken from an owner only, by the name that the page asked for", async () => {
		const leo = (await person(server, { name: "Leo" }, context)) as Person;
		assert.equal((await put((await signedIn(leo, putPath("t1", "a.txt"))).url, "no")).status, 403);
		assert.equal((await put(putPath("t1", "a.txt"), "no")).status, 401);
		const who = (await owner(server, context)) as Person;
		assert.equal((await put((await signedIn(who, putPath("t1", "-a"))).url, "no")).status, 404);
		assert.equal((await put((await signedIn(who, putPath("t1", "a"))).url, "x".repeat(8_000_001))).status, 413);
		assert.deepEqual(core.put, []);
	});
});

describe("a name in a terminal", () => {
	it("is a file only inside the terminal's folder on this machine", async () => {
		const root = join(folder, "work");
		await mkdir(join(root, ".git"), { recursive: true });
		await mkdir(join(root, "src"));
		await writeFile(join(root, "src/a.ts"), "");
		await writeFile(join(folder, "outside.txt"), "");
		await symlink(join(folder, "outside.txt"), join(root, "src/link.txt"));
		core.cwd = join(root, "src");
		const find = (address: string, ...names: string[]) =>
			server.host.root(async (ctx) => (await ctx.get(HcTerminals, {})).file({ address, names }, ctx), context, {
				principal: who,
			});
		const who = (await owner(server, context)) as Person;
		const at = (line: number | null) => ({ path: "src/a.ts", folder: false, line });
		assert.deepEqual(await find("t1", "a.ts"), at(null));
		assert.deepEqual(await find("t1", "a.ts:12:5"), at(12));
		assert.deepEqual(await find("t1", "none", `file://${root}/src/a.ts#L3`), at(3));
		assert.deepEqual(await find("t1", ".."), { path: "", folder: true, line: null });
		for (const name of ["link.txt", "../../outside.txt", "/etc/passwd", "file://elsewhere.example/etc/passwd"])
			assert.equal(await find("t1", name), null, name);
		assert.equal(await find("laptop/t1", "a.ts"), null);
	});
});
