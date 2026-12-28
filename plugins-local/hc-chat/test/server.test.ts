// The server side against a stand-in engine: owners only, no chat that looks right when it is not, no command but the
// owner's own on what they saw, and one child program for each open thread, which ends with the last page.
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { isDeepStrictEqual } from "node:util";
import {
	BACKGROUND_CONTEXT as context,
	isChordError,
	type PiRoamPrincipal,
	sleep,
	until,
} from "@earendil-works/pi-roam/v1";
import { ids, owner, person, type TestServer, within } from "@earendil-works/pi-roam/v1/testing";
import { HcInbox, HcList, HcThread, HcTimeline, type Row, turnOf } from "../own.ts";
import { Thread } from "../thread.ts";
import { chatServer, engineIn } from "./chat-server.ts";

let home: string;
let host: TestServer;

beforeEach(async () => {
	home = await mkdtemp(join(tmpdir(), "hc-chat-"));
	host = await chatServer(home, new URL("stand-in-bridge.mjs", import.meta.url));
});

afterEach(async () => {
	await host?.close(context);
	await rm(home, { recursive: true, force: true });
});

/** The commands that the stand-in got. */
const commands = async () =>
	(await readFile(join(engineIn(home), "input"), "utf8").catch(() => ""))
		.split("\n")
		.flatMap((line) => (line === "" ? [] : [JSON.parse(line)]));

/** The starts and ends of the stand-in's streams, in their order. */
const streams = async () =>
	(await readFile(join(engineIn(home), "streams"), "utf8").catch(() => ""))
		.split("\n")
		.flatMap((line) => line.split(" ")[0] || []);

describe("who may read and write", () => {
	it("is an owner, and not another person or a session's agent", async () => {
		const boss = await owner(host, context);
		await host.host.root(
			async (ctx) => {
				const { inbox } = await ctx.get(HcInbox, {});
				const list = await until(inbox, (now) => now.kind === "list", within("the list", ctx));
				assert.deepEqual(list.kind === "list" && list.agents.map(({ address }) => address), ["t1"]);
			},
			context,
			{ principal: boss },
		);
		const others: PiRoamPrincipal[] = [
			await person(host, { name: "Leo" }, context),
			{ kind: "worker", session: ids.session("s1") },
		];
		const forbidden = (error: unknown) => isChordError(error) && error.code === "forbidden";
		for (const principal of others) {
			const as = { principal };
			await assert.rejects(
				host.host.root((ctx) => ctx.get(HcInbox, {}), context, as),
				forbidden,
			);
			await assert.rejects(
				host.host.root((ctx) => ctx.get(HcList, {}), context, as),
				forbidden,
			);
			await assert.rejects(
				host.host.root((ctx) => ctx.get(HcThread, { address: "t1" }), context, as),
				forbidden,
			);
			await assert.rejects(
				host.host.root((ctx) => ctx.get(HcTimeline, { address: "t1" }), context, as),
				forbidden,
			);
		}
		assert.deepEqual(await streams(), [], "no chat was opened");
	});
});

describe("a chat that is not what it seems", () => {
	it("is lost, with no status, when its record cannot be read any more", async () => {
		await host.host.root(
			async (ctx) => {
				const { head } = await ctx.get(HcThread, { address: "unreadable" });
				await until(head, (now) => now.link === "live", within("the chat", ctx));
				const { problem, state } = await until(head, (now) => now.link !== "live", within("the loss", ctx));
				assert.deepEqual([problem?.code, state], ["read_failed", "unknown"]);
			},
			context,
			{ principal: await owner(host, context) },
		);
	});

	it("stays a guess when its session starts again", async () => {
		await host.host.root(
			async (ctx) => {
				const { head, list } = await ctx.get(HcThread, { address: "guess" });
				const again = ({ item }: Row) => item.kind === "prompt" && item.text === "Hello again";
				await until(list, ({ rows }) => rows.some(again), within("the new rows", ctx));
				const { guessed } = await until(head, (now) => now.link === "live", within("the chat", ctx));
				assert.equal(guessed, true);
			},
			context,
			{ principal: await owner(host, context) },
		);
	});
});

describe("a command of the owner", () => {
	it("is not sent to a chat that is a guess", async () => {
		await host.host.root(
			async (ctx) => {
				const { head, send, stop } = await ctx.get(HcThread, { address: "guess" });
				const { session, turn, coreTurn } = await until(
					head,
					(now) => now.link === "live",
					within("the chat", ctx),
				);
				const outcomes = [await send({ session, text: "Hi" }, ctx), await stop({ session, turn, coreTurn }, ctx)];
				assert.deepEqual(
					outcomes.map(({ result }) => result),
					["refused", "refused"],
				);
			},
			context,
			{ principal: await owner(host, context) },
		);
		assert.deepEqual(await commands(), []);
	});

	it("reaches nothing when it answers a request that was replaced", async () => {
		await host.host.root(
			async (ctx) => {
				const { head, answer } = await ctx.get(HcThread, { address: "asks" });
				const asked = (arg: string) =>
					until(head, (now) => now.link === "live" && now.requests[0]?.arg === arg, within(arg, ctx));
				const reply = async ({ session, requests: [request] }: Awaited<ReturnType<typeof asked>>) => {
					assert.ok(request !== undefined);
					const { id, rev } = request;
					return answer({ session, request: id, rev, decision: "accept", answers: [] }, ctx);
				};
				const seen = await asked("make test");
				const now = await asked("make release");
				const late = await reply(seen);
				assert.deepEqual([late.result, late.why], ["refused", "gone"]);
				assert.deepEqual(await commands(), []);
				assert.equal((await reply(now)).result, "accepted");
				const [command, ...more] = await commands();
				assert.deepEqual([command.request_id, command.session, command.decision], ["r1", "s1", "accept"]);
				assert.deepEqual(more, []);
			},
			context,
			{ principal: await owner(host, context) },
		);
	});

	it("is never sent twice when the link is lost before its answer", async () => {
		await host.host.root(
			async (ctx) => {
				const { head, send } = await ctx.get(HcThread, { address: "dies" });
				const live = () => until(head, (now) => now.link === "live", within("the chat", ctx));
				const { session } = await live();
				const { result, why } = await send({ session, text: "Once" }, ctx);
				assert.deepEqual([result, why], ["unconfirmed", "lost"]);
				await until(head, (now) => now.link !== "live", within("the loss", ctx));
				await live();
			},
			context,
			{ principal: await owner(host, context) },
		);
		assert.equal((await streams()).filter((word) => word === "start").length, 2, "the chat was read again");
		assert.deepEqual(
			(await commands()).map(({ text }) => text),
			["Once"],
		);
	});
});

describe("a command whose page closed", () => {
	it("holds back the commands of the next page, and not its chat", async () => {
		const principal = await owner(host, context);
		await host.host.root(
			async (ctx) => {
				const { head, send } = await ctx.get(HcThread, { address: "slow" });
				const { session } = await until(head, (now) => now.link === "live", within("the chat", ctx));
				send({ session, text: "Once" }, ctx).catch(() => {});
				await until(head, (now) => now.commandWaits, within("the command", ctx));
			},
			context,
			{ principal },
		);
		await host.host.root(
			async (ctx) => {
				const { head, send } = await ctx.get(HcThread, { address: "slow" });
				const { session, commandWaits } = await until(head, (now) => now.link === "live", within("the chat", ctx));
				assert.equal(commandWaits, true, "the page did not wait for the command");
				const { result, why } = await send({ session, text: "Once" }, ctx);
				assert.deepEqual([result, why], ["refused", "waits"]);
				await until(head, (now) => !now.commandWaits, within("the answer", ctx));
				assert.equal((await send({ session, text: "Twice" }, ctx)).result, "accepted");
			},
			context,
			{ principal },
		);
		assert.deepEqual(
			(await commands()).map(({ text }) => text),
			["Once", "Twice"],
		);
	});
});

describe("the child program of a thread", () => {
	it("leaves no program behind when something else kills it", async () => {
		const runs = (pid: number) => {
			try {
				return process.kill(pid, 0);
			} catch {
				return false;
			}
		};
		await host.host.root(
			async (ctx) => {
				const { head } = await ctx.get(HcThread, { address: "killed" });
				await until(head, (now) => now.link === "lost", within("the loss", ctx));
				const [left] = (await readFile(join(engineIn(home), "left"), "utf8")).split("\n").map(Number);
				assert.ok(left !== undefined && left > 0);
				for (let tries = 0; runs(left) && tries < 100; tries++) await sleep(50, context);
				assert.equal(runs(left), false);
			},
			context,
			{ principal: await owner(host, context) },
		);
	});

	it("is one for two pages, gets nothing without an action of the owner, and ends when the last page closes", async () => {
		const principal = await owner(host, context);
		const page = () => {
			const closed = Promise.withResolvers<void>();
			const shown = Promise.withResolvers<void>();
			const done = host.host.root(
				async (ctx) => {
					const { head, list } = await ctx.get(HcThread, { address: "t1" });
					await until(head, (now) => now.link === "live", within("the chat", ctx));
					const { rows } = await until(list, (now) => now.rows.length === 2, within("the rows", ctx));
					assert.deepEqual(
						rows.map(({ item }) => item.kind),
						["message", "prompt"],
					);
					shown.resolve();
					await closed.promise;
				},
				context,
				{ principal },
			);
			done.catch(shown.reject);
			const close = () => {
				closed.resolve();
				return done;
			};
			return { shown: shown.promise, close };
		};
		const pages = [page(), page()] as const;
		await Promise.all(pages.map(({ shown }) => shown));
		assert.deepEqual(await streams(), ["start"]);
		await pages[0].close();
		await sleep(200, context);
		assert.deepEqual(await streams(), ["start"], "the other page still shows it");
		await pages[1].close();
		for (let tries = 0; (await streams()).length < 2 && tries < 100; tries++) await sleep(50, context);
		assert.deepEqual(await streams(), ["start", "end"]);
		assert.deepEqual(await commands(), [], "nothing was sent to the bridge");
	});
});

describe("Thread row indexing", () => {
	it("keeps the order, the bodies, the state of the tools, the removals and the 30 turns, also in the page", () => {
		const turnsOf = (rows: readonly Row[]) => [...new Set(rows.map(({ key }) => turnOf(key)))];
		/** The rows as a page has them: it takes the change, or all rows again. */
		let page: Row[] = [];
		/** The turns of the page after each change. */
		let published: number[][] = [];
		const thread: Thread = new Thread({
			head: () => {},
			rows: (change) => {
				if (change.kind !== "splices") page = [...thread.rows];
				else for (const { at, removed, rows } of change.splices) page.splice(at, removed, ...rows);
				published.push(turnsOf(page));
			},
		});
		const shown = (key: string) => page.find((row) => row.key === key)?.item;
		thread.connect();
		thread.take({ type: "hello", agent: "pi", can_send: true, created_ms: 1 });
		thread.take({ type: "session.snapshot", session: "s1", state: "working", turns_total: 31, turns_sent: 31 });
		for (let turn = 1; turn <= 31; turn++) {
			thread.take({ type: "turn.start", turn, at: turn * 10, user: { text: `P${turn}`, from: "owner" } });
			thread.take({
				type: "tool.start",
				turn,
				item: `c${turn}`,
				tool: "bash",
				header: "h",
				arg: "a",
				at: turn * 10,
			});
			if (turn < 31) {
				if (turn === 2) {
					// Left running until turn.end -> must become status "unknown".
				} else {
					thread.take({ type: "tool.end", turn, item: `c${turn}`, status: "ok", output: `out-${turn}` });
				}
				thread.take({ type: "turn.end", turn, at: turn * 10 + 1, reason: "idle" });
			}
		}
		thread.take({ type: "message", turn: 31, item: "drop_me", text: "temp", at: 320 });
		thread.take({ type: "item.removed", turn: 31, item: "drop_me" });
		thread.take({ type: "session.ready", session: "s1" });

		// Turn 1 was dropped (>30 turns), turn 2 tool became unknown, drop_me removed, order strictly descending by n.
		assert.equal(
			thread.rows.some((r) => r.key.startsWith("1|")),
			false,
		);
		assert.equal(thread.body("1|c1"), null);
		assert.equal(thread.body("3|c3"), "out-3");
		const t2Tool = thread.rows.find((r) => r.key === "2|c2");
		assert.equal(t2Tool?.item.kind === "tool" && t2Tool.item.status, "unknown");
		assert.equal(
			thread.rows.some((r) => r.key === "31|drop_me"),
			false,
		);
		for (let i = 1; i < thread.rows.length; i++) {
			assert.ok(thread.rows[i - 1]!.n > thread.rows[i]!.n, "rows must stay descending by n");
		}

		// Live changes: a new row, the end of a tool, a removal, the end of a turn, and a turn too many.
		thread.take({ type: "message", turn: 31, item: "m31", text: "hello", at: 325 });
		assert.equal(page[0]?.key, "31|m31");
		thread.take({ type: "tool.end", turn: 31, item: "c31", status: "ok", output: "done-31" });
		const done = shown("31|c31");
		assert.equal(done?.kind === "tool" && done.status, "ok");
		assert.equal(thread.body("31|c31"), "done-31");
		thread.take({ type: "tool.start", turn: 31, item: "c31_open", tool: "bash", header: "h", arg: "a", at: 326 });
		thread.take({ type: "item.removed", turn: 31, item: "m31" });
		assert.equal(shown("31|m31"), undefined);
		thread.take({ type: "turn.end", turn: 31, at: 327, reason: "idle" });
		const open = shown("31|c31_open");
		assert.equal(open?.kind === "tool" && open.status, "unknown");
		const before = turnsOf(page);
		published = [];
		thread.take({ type: "turn.start", turn: 32, at: 330, user: { text: "P32", from: "owner" } });
		const after = [32, ...before.slice(0, -1)];
		assert.deepEqual(published.at(-1), after);
		for (const turns of published)
			assert.ok(isDeepStrictEqual(turns, before) || isDeepStrictEqual(turns, after), `half a change: ${turns}`);
		assert.equal(page[0]?.key, "32|");
		assert.equal(shown("2|c2"), undefined, "turn 2 is dropped when turn 32 starts");
		assert.notEqual(shown("3|c3"), undefined);
		assert.deepEqual(page, thread.rows);
	});
});
