// The socket on Pi Roam's real server against a stand-in core: owners only, no late input, no queue without a limit, and
// whose size the terminal has.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cp, mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, afterEach, before, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, isChordError, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { WebSocket } from "@earendil-works/pi-roam/v1/server";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { ids, owner, person, testServer } from "@earendil-works/pi-roam/v1/testing";
import { quotedPath, safeName } from "../file-name.ts";
import { attachPath, HcTerminals, putPath } from "../own.ts";
import { SizeClaim } from "../size-claim.ts";
import { CLOSE_FORBIDDEN, inputFrame, type PageMessage, type ServerMessage } from "../socket-protocol.ts";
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

afterEach(() => core.stop());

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
	const page = { socket, messages: [] as ServerMessage[], bytes: 0, beat: 0, isWhole: false, screen: 0, closed: 0 };
	socket.on("message", (data: Buffer, binary: boolean) => {
		if (binary) {
			page.bytes += data.length;
			return;
		}
		const message = JSON.parse(data.toString()) as ServerMessage;
		if (message.type === "beat") Object.assign(page, { beat: message.at, isWhole: message.isWhole });
		else page.messages.push(message);
		if (message.type === "screen") page.screen = message.screen;
	});
	socket.on("close", (code: number) => {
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

/** The owner's page, attached with a sign-in of its own. */
async function ownersPage() {
	const who = (await owner(server, context)) as Person;
	const { signIn, url } = await signedIn(who);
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
