// The chats for the phone: a text goes to the agent one time only and its receipt is true, the rows that the phone gets
// add up to the rows of the chat, and nobody but an owner reads or writes.

import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { cp, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { type Ctx, BACKGROUND_CONTEXT as context, type EpochMs, withAbortSignal } from "@earendil-works/pi-roam/v1";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { owner, person, type TestServer, testServer } from "@earendil-works/pi-roam/v1/testing";
import { type ChatActStore, ChatActs, type StoredAct } from "../chat-acts.ts";
import { ACT_ROUTE, CHAT_ROUTE, CHATS_ROUTE } from "../chat-routes.ts";
import { RowLog } from "../chat-rows.ts";
import type { ChatSource, ListSnap } from "../chat-source.ts";
import {
	ACT_TEXT_BYTES,
	ACTS_OPEN_MAX,
	type ActBody,
	type ActWord,
	CHAT_ROWS_BYTES,
	type ChatRowWord,
	type ChatWord,
	parseAct,
	rowWordOf,
} from "../chat-wire.ts";
import { chatsOf, PhoneChats } from "../chats.ts";
import { dialogQuestionId } from "../dialog-protocol.ts";
import type { ThreadEvent } from "../dialogs.ts";
import type { HcChatHead, HcChatListed, HcChatOutcome, HcChatRow } from "../joints.ts";
import { FakeClock } from "./stand-in.ts";

const ACCEPTED: HcChatOutcome = { result: "accepted", why: "bridge", reason: "" };
const LOST: HcChatOutcome = { result: "unconfirmed", why: "lost", reason: "" };
const HEAD: HcChatHead = {
	link: "live",
	problem: null,
	program: "pi",
	terminal: "1",
	model: "",
	level: "",
	session: "s1",
	turn: 3,
	coreTurn: 7,
	commandWaits: false,
	write: "yes",
	state: "idle",
	waitsFor: "",
	note: "",
	guessed: false,
	confirmed: true,
	earlierTurns: 0,
	requests: [],
	screen: null,
};
const rowOf = (n: number, text = `row ${n}`, turn = n): HcChatRow => ({
	key: `${turn}|`,
	n,
	at: (1000 + n) as EpochMs,
	cut: false,
	item: { kind: "prompt", text, from: "" },
});

/** A chat that a test drives, with what went to its agent. */
class FakeChat implements ChatSource {
	readonly sent: string[] = [];
	readonly stopped: { readonly session: string; readonly turn: number; readonly coreTurn: number | null }[] = [];
	head: HcChatHead = HEAD;
	rows: readonly HcChatRow[] = [rowOf(1), rowOf(0)];
	onSend: () => Promise<HcChatOutcome> = async () => ACCEPTED;
	onStop: () => Promise<HcChatOutcome> = async () => ({ ...ACCEPTED, reason: "stopped" });
	readonly #told = new Set<(event: ThreadEvent) => void>();

	show(change: { readonly head?: Partial<HcChatHead>; readonly rows?: readonly HcChatRow[] }): void {
		this.head = { ...this.head, ...change.head };
		this.rows = change.rows ?? this.rows;
		for (const told of this.#told) told({ kind: "snap", snap: { head: this.head, rows: this.rows } });
	}
	async followList(on: Parameters<ChatSource["followList"]>[0], signal: AbortSignal): Promise<void> {
		on({ kind: "snap", snap: { meta: { kind: "reading" }, agents: [], inbox: { kind: "reading" } } });
		await ended(signal);
	}
	async followThread(_address: string, on: (event: ThreadEvent) => void, signal: AbortSignal): Promise<void> {
		this.#told.add(on);
		on({ kind: "snap", snap: { head: this.head, rows: this.rows } });
		await ended(signal);
		this.#told.delete(on);
	}
	async send(_address: string, _session: string, text: string): Promise<HcChatOutcome> {
		this.sent.push(text);
		return await this.onSend();
	}
	async stop(_address: string, stopped: FakeChat["stopped"][number]): Promise<HcChatOutcome> {
		this.stopped.push(stopped);
		return await this.onStop();
	}
}
const ended = (signal: AbortSignal) =>
	new Promise<void>((resolve) => {
		if (signal.aborted) resolve();
		else signal.addEventListener("abort", () => resolve(), { once: true });
	});

/** The store as a map. Only the test of the routes has the real one, with SQLite and a restart. */
const storeOn = (rows: Map<string, StoredAct>): ChatActStore => ({
	get: async ({ act }) => rows.get(act) ?? null,
	recent: async () => [...rows.values()],
	take: async (row) => {
		const found = rows.get(row.act);
		if (found === undefined) {
			rows.set(row.act, row);
			return { kind: "created", row };
		}
		return found.hash === row.hash ? { kind: "existing", row: found } : { kind: "conflict" };
	},
	write: async (row) => {
		rows.set(row.act, row);
		return null;
	},
	prune: async () => null,
});

const actId = () => `a_${randomUUID()}`;
const textOf = (text: string, act = actId()): ActBody => ({
	pi: "pi_1",
	act,
	kind: "send",
	address: "t1",
	session: "s1",
	text,
	turn: -1,
	coreTurn: -1,
});

const stopOf = (): ActBody => ({ ...textOf(""), kind: "stop", turn: 3, coreTurn: 7 });

/** Runs the chats of one server for `work`. */
async function withChats(
	source: ChatSource,
	rows: Map<string, StoredAct>,
	work: (chats: PhoneChats, clock: FakeClock) => Promise<void>,
	clock = new FakeClock(),
	store: Partial<ChatActStore> = {},
): Promise<void> {
	const stop = new AbortController();
	const live = withAbortSignal(stop.signal, context);
	const chats = new PhoneChats({
		store: { ...storeOn(rows), ...store },
		source,
		pi: async () => "pi_1",
		runScoped: (signal, fn) => fn(withAbortSignal(signal, live) as unknown as Ctx),
		clock,
	});
	const run = chats.start(live);
	try {
		await work(chats, clock);
	} finally {
		stop.abort();
		await run;
	}
}
const stateOf = async (chats: PhoneChats, clock: FakeClock, act: string): Promise<ActWord | undefined> => {
	await clock.settle();
	const word = await chats.chat("phone", { address: "t1", since: "", limit: 60, older: undefined }, 0, 4, context);
	return word?.acts.find((each) => each.act === act);
};

describe("a text from the phone", () => {
	it("goes out one time when the phone sends it twice at once, and its name says nothing of another act", async () => {
		const chat = new FakeChat();
		const body = textOf("Hello");
		await withChats(chat, new Map(), async (chats, clock) => {
			await Promise.all([chats.act(body, "phone", context), chats.act(body, "phone", context)]);
			assert.equal((await stateOf(chats, clock, body.act))?.state, "arrived");
			assert.equal((await chats.act(body, "phone", context))?.state, "arrived");
			const other = await chats.act({ ...body, text: "Another text" }, "phone", context);
			assert.deepEqual([other?.state, other?.why], ["unsure", "name_used"]);
		});
		assert.deepEqual(chat.sent, ["Hello"]);
	});

	it("is not known, and not sent again, when the server ended while it was on its way", async () => {
		const chat = new FakeChat();
		const rows = new Map<string, StoredAct>();
		// What a crash in the moment of sending leaves on the disk.
		let left = new Map<string, StoredAct>();
		chat.onSend = () => {
			left = new Map(rows);
			return new Promise(() => {});
		};
		const body = textOf("Hello");
		await withChats(chat, rows, async (chats, clock) => {
			await chats.act(body, "phone", context);
			await clock.settle();
		});
		await withChats(chat, left, async (chats, clock) => {
			const word = await stateOf(chats, clock, body.act);
			assert.deepEqual([word?.state, word?.why], ["unsure", "restart"]);
		});
		assert.deepEqual(chat.sent, ["Hello"]);
	});

	it("with a lost receipt is only shown by the chat, and one prompt there stands for one text", async () => {
		const chat = new FakeChat();
		chat.onSend = async () => LOST;
		await withChats(chat, new Map(), async (chats, clock) => {
			chat.show({ rows: [rowOf(2, "Hello"), ...chat.rows] });
			const first = textOf("Hello");
			await chats.act(first, "phone", context);
			await clock.advance(11_000);
			assert.equal((await stateOf(chats, clock, first.act))?.state, "unsure", "an earlier prompt proves nothing");
			chat.show({ rows: [{ ...rowOf(4, "Hello\n"), at: clock.now() as EpochMs }, ...chat.rows] });
			const late = await stateOf(chats, clock, first.act);
			assert.deepEqual([late?.state, late?.why], ["arrived", "shown"]);

			// The chat shows both without the blanks.
			const twice = [textOf("Same"), textOf("Same ")] as const;
			for (const body of twice) {
				await chats.act(body, "phone", context);
				await clock.advance(11_000);
			}
			const states = async () =>
				Promise.all(twice.map(async ({ act }) => (await stateOf(chats, clock, act))?.state));
			chat.show({ rows: [{ ...rowOf(5, "Same"), at: clock.now() as EpochMs }, ...chat.rows] });
			assert.deepEqual((await states()).sort(), ["arrived", "unsure"]);
			chat.show({ rows: [rowOf(6, "Another"), ...chat.rows] });
			assert.deepEqual((await states()).sort(), ["arrived", "unsure"], "the same prompt counts once");
			chat.show({ rows: [{ ...rowOf(7, "Same"), at: clock.now() as EpochMs }, ...chat.rows] });
			assert.deepEqual(await states(), ["arrived", "arrived"]);
		});
	});

	it("is refused, and reaches no agent, in another session, in a guess and in a chat that is not live", async () => {
		const cases: readonly (readonly [Partial<HcChatHead>, string])[] = [
			[{ session: "s2" }, "other_session"],
			[{ guessed: true }, "guessed"],
			[{ write: "other_machine" }, "read_only"],
			[{ link: "ended" }, "not_live"],
			[{ link: "lost" }, "not_live"],
		];
		for (const [head, why] of cases) {
			const chat = new FakeChat();
			chat.head = { ...HEAD, ...head };
			await withChats(chat, new Map(), async (chats, clock) => {
				const body = textOf("Hello");
				await chats.act(body, "phone", context);
				await clock.advance(31_000);
				const word = await stateOf(chats, clock, body.act);
				assert.deepEqual([word?.state, word?.why], ["refused", why]);
			});
			assert.deepEqual(chat.sent, []);
		}
	});

	it("tries again after a refusal that passes, and says the engine's words for another one", async () => {
		const chat = new FakeChat();
		const outcomes: HcChatOutcome[] = [
			{ result: "refused", why: "waits", reason: "" },
			ACCEPTED,
			{ result: "refused", why: "bridge", reason: "the agent is blocked" },
		];
		chat.onSend = async () => outcomes.shift()!;
		await withChats(chat, new Map(), async (chats, clock) => {
			const first = textOf("One");
			await chats.act(first, "phone", context);
			await clock.advance(30_000);
			assert.equal((await stateOf(chats, clock, first.act))?.state, "arrived");
			const second = textOf("Two");
			await chats.act(second, "phone", context);
			const word = await stateOf(chats, clock, second.act);
			assert.deepEqual([word?.state, word?.reason], ["refused", "the agent is blocked"]);
		});
	});

	it("goes to no agent when its time ended behind another text or on a slow disk", async () => {
		const chat = new FakeChat();
		const engine = Promise.withResolvers<HcChatOutcome>();
		chat.onSend = () => engine.promise;
		await withChats(chat, new Map(), async (chats, clock) => {
			await chats.act(textOf("One"), "phone", context);
			const second = textOf("Two");
			await chats.act(second, "phone", context);
			await clock.advance(121_000);
			engine.resolve(ACCEPTED);
			const word = await stateOf(chats, clock, second.act);
			assert.deepEqual([word?.state, word?.why], ["refused", "late"]);
		});
		assert.deepEqual(chat.sent, ["One"]);

		const slow = new FakeChat();
		const rows = new Map<string, StoredAct>();
		const clock = new FakeClock();
		const disk = Promise.withResolvers<void>();
		const store = storeOn(rows);
		const write: ChatActStore["write"] = async (row, ctx) => {
			if (row.step === "sent") await disk.promise;
			return store.write(row, ctx);
		};
		await withChats(
			slow,
			rows,
			async (chats) => {
				const stop = stopOf();
				await chats.act(stop, "phone", context);
				await clock.advance(11_000);
				disk.resolve();
				assert.equal((await stateOf(chats, clock, stop.act))?.why, "late");
			},
			clock,
			{ write },
		);
		assert.deepEqual(slow.stopped, []);
	});

	it("is one of at most eight that wait, also when they all come at once", async () => {
		const chat = new FakeChat();
		chat.onSend = () => new Promise(() => {});
		await withChats(chat, new Map(), async (chats) => {
			const bodies = Array.from({ length: ACTS_OPEN_MAX + 1 }, (_, count) => textOf(`${count}`));
			// Each one comes two times: a repeat takes no place.
			const words = await Promise.all(
				bodies.flatMap((body) => [body, body]).map((body) => chats.act(body, "phone", context)),
			);
			assert.equal(words.filter((word) => word !== undefined).length, ACTS_OPEN_MAX * 2);
		});
	});

	it("is not taken above the pace, and then nothing is stored under its ID", async () => {
		const rows = new Map<string, StoredAct>();
		await withChats(new FakeChat(), rows, async (chats, clock) => {
			for (let count = 0; count < 20; count++) {
				assert.notEqual(await chats.act(textOf(`${count}`), "phone", context), undefined);
				await clock.settle();
			}
			const late = textOf("late");
			assert.equal(await chats.act(late, "phone", context), undefined);
			assert.equal(rows.has(late.act), false);
			await clock.advance(61_000);
			assert.equal((await chats.act(late, "phone", context))?.state, "taken");
		});
	});
});

describe("a stop from the phone", () => {
	it("stops only the turn that the owner saw, also while a text is on its way", async () => {
		const chat = new FakeChat();
		chat.head = { ...HEAD, state: "working" };
		chat.onSend = () => new Promise(() => {});
		await withChats(chat, new Map(), async (chats, clock) => {
			await chats.act(textOf("Hello"), "phone", context);
			const seen = stopOf();
			await chats.act(seen, "phone", context);
			assert.equal((await stateOf(chats, clock, seen.act))?.state, "arrived");
			// The next turn of the same chat, which only the counter of hc tells.
			chat.show({ head: { coreTurn: 8 } });
			const old = stopOf();
			await chats.act(old, "phone", context);
			assert.equal((await stateOf(chats, clock, old.act))?.why, "other_turn");
			assert.deepEqual(chat.stopped, [{ session: "s1", turn: 3, coreTurn: 7 }]);
		});
	});

	it("says that the turn stopped only when hc says so", async () => {
		const chat = new FakeChat();
		chat.head = { ...HEAD, state: "working" };
		await withChats(chat, new Map(), async (chats, clock) => {
			for (const [reason, why] of [
				["stopped", "stopped"],
				["still_working", "still_working"],
				["unknown", "unknown"],
				["", "unknown"],
			] as const) {
				chat.onStop = async () => ({ ...ACCEPTED, reason });
				const stop = stopOf();
				await chats.act(stop, "phone", context);
				assert.equal((await stateOf(chats, clock, stop.act))?.why, why);
			}
		});
	});
});

describe("the rows of a chat", () => {
	/** The rows as the app has them after `word`. */
	const taken = (had: ReadonlyMap<string, ChatRowWord>, word: Pick<ChatWord, "kind" | "rows" | "gone">) => {
		const now = new Map(word.kind === "reset" ? [] : had);
		for (const key of word.gone) now.delete(key);
		for (const row of word.rows) now.set(row.key, row);
		return now;
	};
	/** `rows` in the order of their numbers: the contract gives no other one. */
	const byNumber = (rows: Iterable<ChatRowWord>) => [...rows].sort((a, b) => a.n - b.n);
	const wanted = (rows: readonly HcChatRow[]) => byNumber(rows.map(rowWordOf));
	const ask = async (chats: PhoneChats, since: string, hold = 0, limit = 60) =>
		(await chats.chat("phone", { address: "t1", since, limit, older: undefined }, hold, 4, context))!;

	it("reach the phone by the long poll, and add up to the chat after changes, removals and a new session", async () => {
		const chat = new FakeChat();
		await withChats(chat, new Map(), async (chats, clock) => {
			const first = await ask(chats, "");
			let had = taken(new Map(), first);
			const held = ask(chats, first.cursor, 600);
			await clock.settle();
			chat.show({ rows: [rowOf(2), { ...rowOf(1), cut: true }] });
			await clock.advance(1_000);
			const change = await held;
			had = taken(had, change);
			assert.deepEqual(byNumber(had.values()), wanted(chat.rows));
			// A row that goes and comes back between two answers is there.
			const both = chat.rows;
			chat.show({ rows: both.slice(1) });
			chat.show({ rows: both });
			const back = await ask(chats, change.cursor);
			assert.deepEqual(back.gone, [], "one key has one change in an answer");
			had = taken(had, back);
			assert.deepEqual(byNumber(had.values()), wanted(chat.rows));
			// The same chat read anew counts its rows from 0: old numbers must not mix with new ones.
			chat.show({ head: { session: "s2" }, rows: [rowOf(1, "row 2", 2), rowOf(0, "row 1", 1)] });
			const anew = await ask(chats, back.cursor);
			assert.equal(anew.head.session, "s2");
			assert.deepEqual(byNumber(taken(had, anew).values()), wanted(chat.rows));
		});
	});

	it("name the request of an open question as the desk does", async () => {
		const chat = new FakeChat();
		const request = { id: "req_1", rev: 1, item: "i9", digest: "d", kind: "question", questions: [], decisions: [] };
		const requests = [request, { ...request, item: "i10", digest: "e" }] as unknown as HcChatHead["requests"];
		chat.head = { ...HEAD, state: "blocked", requests };
		await withChats(chat, new Map(), async (chats) => {
			const { asks } = (await ask(chats, "")).head;
			assert.deepEqual(
				asks,
				requests.map((each) => ({ item: each.item, q: dialogQuestionId("t1", "1", "s1", each) })),
			);
		});
	});

	it("come in pages without a gap, and a page of another numbering is a new start", async () => {
		const chat = new FakeChat();
		chat.rows = Array.from({ length: 150 }, (_, index) => rowOf(149 - index));
		await withChats(chat, new Map(), async (chats) => {
			const first = await ask(chats, "");
			let seen = taken(new Map(), first);
			let { more } = first;
			while (more) {
				const older = { run: first.run, before: Math.min(...[...seen.values()].map(({ n }) => n)) };
				const query = { address: "t1", since: first.cursor, limit: 60, older };
				const page = (await chats.chat("phone", query, 0, 4, context))!;
				assert.equal(page.kind, "older");
				seen = taken(seen, page);
				more = page.more;
			}
			assert.deepEqual(byNumber(seen.values()), wanted(chat.rows));
			const query = { address: "t1", since: "", limit: 60, older: { run: "x", before: 5 } };
			assert.equal((await chats.chat("phone", query, 0, 4, context))?.kind, "reset");
		});
	});

	it("that do not fit into one answer come in the next ones", () => {
		const log = new RowLog();
		log.update([rowOf(0)]);
		const from = log.seq;
		const long = "x".repeat(300_000);
		log.update([rowOf(5, long), rowOf(4, long), rowOf(3, long), rowOf(2, long), rowOf(1, long), rowOf(0)]);
		let seen = taken(new Map(), { kind: "reset", rows: [rowWordOf(rowOf(0))], gone: [] });
		let seq = from;
		for (let tries = 0; seq < log.seq && tries < 10; tries++) {
			const change = log.since(seq)!;
			const bytes = change.rows.reduce((sum, row) => sum + Buffer.byteLength(JSON.stringify(row)), 0);
			assert.ok(change.rows.length === 1 || bytes <= CHAT_ROWS_BYTES);
			seen = taken(seen, { kind: "change", ...change });
			seq = change.seq;
		}
		assert.deepEqual(byNumber(seen.values()), wanted(log.rows));
		assert.equal(log.page(60).more, true);
	});
});

describe("the list of chats", () => {
	it("has Commandr first and only coordinators with a chat", () => {
		const agent = (address: string, part: Partial<HcChatListed>): HcChatListed => ({
			address,
			name: address,
			title: "",
			role: "coordinator",
			space: "demo",
			machine: "",
			program: "pi",
			takesText: true,
			state: "idle",
			waitsFor: "",
			order: 1,
			updatedAt: null,
			waitingSince: null,
			coordinator: "",
			question: null,
			...part,
		});
		const agents = [
			agent("t1", {}),
			agent("t2", { role: "worker", space: "commandr" }),
			agent("t3", { state: "blocked" }),
			agent("far/t4", { machine: "far", space: "commandr", state: "blocked" }),
			agent("t5", { space: "commandr" }),
			agent("t6", {}),
		];
		const inbox = { kind: "list", at: 1, agents: agents.slice(0, 5), problem: null } as unknown as ListSnap["inbox"];
		assert.deepEqual(
			chatsOf({ agents, inbox }).map(({ address, commandr }) => [address, commandr]),
			[
				["t5", true],
				["t3", false],
				["t1", false],
				["far/t4", false],
			],
		);
	});
});

describe("the routes", () => {
	const KEY = "__phoneDeskTestChat";
	let folder: string;
	let plugin: string;
	let server: TestServer;
	let token: string;
	let chat: FakeChat;
	const issue = async (who: Awaited<ReturnType<typeof owner>>) => {
		if (who.kind !== "person") throw new Error("no person");
		const { name } = who;
		const input = {
			person: who.person,
			name,
			provider: "test",
			subject: who.person,
			label: "p",
			kind: "device" as const,
		};
		return await server.host.root(async (ctx) => (await ctx.get(SignIns, {})).issue(input, ctx), context);
	};
	const call = async (path: string, as: string, body?: unknown) => {
		const headers = { authorization: `Bearer ${as}`, "content-type": "application/json" };
		const init = body === undefined ? { headers } : { method: "POST", headers, body: JSON.stringify(body) };
		const res = await fetch(`http://127.0.0.1:${server.port}${path}`, init);
		const text = await res.text();
		return { status: res.status, body: text.startsWith("{") ? JSON.parse(text) : null };
	};

	before(async () => {
		folder = await mkdtemp(join(tmpdir(), "phone-chats-"));
		plugin = join(folder, "phone-desk");
		const root = fileURLToPath(new URL("../", import.meta.url));
		await cp(root, plugin, { recursive: true, filter: (from) => !/\/(?:node_modules|test)$/.test(from) });
		await writeFile(
			join(plugin, "chat-source.ts"),
			`export const serveChatList = () => {};\nexport const createChatSource = () => globalThis[${JSON.stringify(KEY)}];\n`,
		);
		chat = new FakeChat();
		(globalThis as Record<string, unknown>)[KEY] = chat;
		server = await testServer({ plugins: [plugin], bases: "installed" }, context);
		token = (await issue(await owner(server, context))).token;
	});
	after(async () => {
		const dataDir = server?.dataDir;
		await server?.close(context);
		if (dataDir !== undefined) await rm(dataDir, { recursive: true, force: true });
		await rm(folder, { recursive: true, force: true });
	});

	it("give nothing to another person, and take nothing from them", async () => {
		const leo = (await issue(await person(server, { name: "Leo" }, context))).token;
		const { pi } = (await call(CHATS_ROUTE, token)).body;
		const body = { v: 1, ...textOf("Hello"), pi };
		for (const as of [leo, "none"]) {
			assert.equal((await call(CHATS_ROUTE, as)).status, 401);
			assert.equal((await call(`${CHAT_ROUTE}?address=t1`, as)).status, 401);
			assert.equal((await call(ACT_ROUTE, as, body)).status, 401);
		}
		const stored = await server.host.root(
			async (ctx) => (await ctx.get(ChatActs, {})).get({ act: body.act }, ctx),
			context,
		);
		assert.equal(stored, null);
		assert.deepEqual(chat.sent, []);
	});

	it("send an act one time, also after a restart of the store and from a new sign-in; wrong words are refused", async () => {
		const { body: list } = await call(CHATS_ROUTE, token);
		const body = { v: 1, ...textOf("Hello"), pi: list.pi };
		assert.equal((await call(ACT_ROUTE, token, body)).status, 200);
		let state = "";
		for (let tries = 0; tries < 100 && state !== "arrived"; tries++) {
			state = (await call(ACT_ROUTE, token, body)).body.state;
			await new Promise((resolve) => setTimeout(resolve, 20));
		}
		assert.equal(state, "arrived");
		assert.deepEqual(chat.sent, ["Hello"]);

		const { dataDir } = server;
		await server.stop(context);
		server = await testServer({ plugins: [plugin], bases: "installed", dataDir }, context);
		assert.equal((await call(ACT_ROUTE, token, body)).body.state, "arrived");
		const { token: later } = await issue(await owner(server, context));
		const { body: again } = await call(ACT_ROUTE, later, body);
		assert.deepEqual([again.state, again.why], ["unsure", "name_used"], "it does not say that nothing was sent");
		assert.deepEqual(chat.sent, ["Hello"]);

		const { body: other } = await call(ACT_ROUTE, token, { ...body, act: actId(), pi: "pi_other" });
		assert.equal(other.why, "other_pi");
		for (const wrong of [
			{ text: " " },
			{ text: "a\0" },
			{ address: "--x" },
			{ act: "a_1" },
			{ kind: "run" },
			{ v: 2 },
		])
			assert.equal((await call(ACT_ROUTE, token, { ...body, act: actId(), ...wrong })).status, 400);
		assert.equal(parseAct({ ...body, text: "é".repeat(ACT_TEXT_BYTES / 2 + 1) }), undefined);
		assert.equal((await call(`${CHAT_ROUTE}?address=--x`, token)).status, 400);
		assert.deepEqual(chat.sent, ["Hello"]);
	});
});
