// The to-dos on a real server: owners only, two pages never lose each other's change, and an import counts once.
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	isChordError,
	type PiRoamPrincipal,
	type Reference,
	until,
} from "@earendil-works/pi-roam/v1";
import { ids, owner, person, testPlugin, within } from "@earendil-works/pi-roam/v1/testing";
import { type Todo, type TodoId, Todos } from "../own.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const PROJECT = "/srv/shop";
const DAY = "2026-12-22";

let host: Awaited<ReturnType<typeof testPlugin>>;

beforeEach(async () => {
	host = await testPlugin(ROOT, { kind: "server" }, context);
});

afterEach(() => host?.close(context));

type Held = Reference<typeof Todos>;

/** Runs `body` with the to-dos, held as `principal`: one page. */
const page = <T>(principal: PiRoamPrincipal, body: (todos: Held, ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
	host.host.root(async (ctx) => await body(await ctx.get(Todos, {}), ctx), context, { principal });

/** The to-dos of `todos` once `test` holds. */
const shown = async (todos: Held, ctx: Ctx<PiRoamPrincipal>, test: (rows: readonly Todo[]) => boolean) =>
	(await until(todos.todos, ({ rows }) => test(rows), within("the to-dos", ctx))).rows;

const id = (name: string) => name as TodoId;
const words = (text: string, due = "") => ({ text, due });
const refusedAs = (why: string) => (error: unknown) => error instanceof Error && error.message.includes(why);

describe("who may hold the to-dos", () => {
	it("is no other person and no session's agent: they can neither read nor change", async () => {
		const others: PiRoamPrincipal[] = [
			await person(host, { name: "Leo" }, context),
			{ kind: "worker", session: ids.session("s1") },
		];
		const forbidden = (error: unknown) => isChordError(error) && error.code === "forbidden";
		for (const principal of others) {
			await assert.rejects(
				page(principal, async (todos) => todos.todos.value),
				forbidden,
			);
			await assert.rejects(
				page(principal, (todos, ctx) => todos.add({ id: id("a"), project: PROJECT, words: words("Mine") }, ctx)),
				forbidden,
			);
		}
	});
});

describe("two pages on one list", () => {
	it("keep the changes of both, and none is written over", async () => {
		const me = await owner(host, context);
		await page(me, (one, oneCtx) =>
			page(me, async (two, twoCtx) => {
				await Promise.all([
					one.add({ id: id("a"), project: PROJECT, words: words("Milk") }, oneCtx),
					two.add({ id: id("b"), project: PROJECT, words: words("Bread") }, twoCtx),
				]);
				const was = words("Milk");
				// One page ticks what the other one edits: both count.
				await Promise.all([
					one.tick({ id: id("a"), done: true, day: DAY }, oneCtx),
					two.edit({ id: id("a"), was, words: words("Oat milk", DAY) }, twoCtx),
				]);
				const both = [
					{ id: "a", project: PROJECT, text: "Oat milk", due: DAY, done: true, doneOn: DAY },
					{ id: "b", project: PROJECT, text: "Bread", due: "", done: false, doneOn: "" },
				];
				for (const [todos, ctx] of [
					[one, oneCtx],
					[two, twoCtx],
				] as const)
					assert.deepEqual(await shown(todos, ctx, (rows) => rows.length === 2 && rows[0]?.due === DAY), both);
				// An edit and a deletion that come from the old words are refused, and change nothing.
				await assert.rejects(
					one.edit({ id: id("a"), was, words: words("Soy milk") }, oneCtx),
					refusedAs("changed"),
				);
				await assert.rejects(one.remove({ id: id("a"), was }, oneCtx), refusedAs("changed"));
				assert.deepEqual(await shown(one, oneCtx, () => true), both);
				// An edit of what the other page deleted says so.
				await two.remove({ id: id("b"), was: words("Bread") }, twoCtx);
				await assert.rejects(
					one.edit({ id: id("b"), was: words("Bread"), words: words("Rye") }, oneCtx),
					refusedAs("gone"),
				);
			}),
		);
	});
});

describe("an import", () => {
	it("that runs twice adds each to-do one time", async () => {
		const file = [
			"<!-- todo-panel -->",
			"<!-- project: /home/me/shop -->",
			"# Notes",
			"- [ ] Fix the test <!-- due: 2026-12-01 -->",
			"- [x] Ship it <!-- done: 2026-11-29 -->",
			"- [ ] Ship it",
		].join("\r\n");
		await page(await owner(host, context), async (todos, ctx) => {
			await todos.add({ id: id("a"), project: "/srv/other", words: words("Fix the test") }, ctx);
			assert.equal(await todos.take({ project: PROJECT, text: file }, ctx), 3);
			const rows = await shown(todos, ctx, ({ length }) => length === 4);
			const taken = rows.filter(({ project }) => project === PROJECT);
			assert.deepEqual(
				taken.map(({ text, due, done, doneOn }) => [text, due, done, doneOn]),
				[
					["Fix the test", "2026-12-01", false, ""],
					["Ship it", "", true, "2026-11-29"],
					["Ship it", "", false, ""],
				],
			);
			// One of them is ticked here since: it is still the same to-do.
			const [first] = taken;
			assert.ok(first);
			await todos.tick({ id: first.id, done: true, day: DAY }, ctx);
			assert.equal(await todos.take({ project: PROJECT, text: file }, ctx), 0);
		});
	});
});
