// A real server: the stars are there after a new start, "Find prompts" goes through two private sessions, and both are for
// owners only.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { after, before, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	isChordError,
	type PiRoamPrincipal,
	type Reference,
	until,
} from "@earendil-works/pi-roam/v1";
import type { ModelId } from "@earendil-works/pi-roam/v1/providers";
import { Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	callAnswer,
	ids,
	owner,
	person,
	TEST_MODEL_PROVIDER,
	testModelProvider,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { type Rating, Ratings } from "../own.ts";
import { Finding } from "../own-finding.ts";

let scratch: string;
let server: Awaited<ReturnType<typeof testServer>>;

before(async () => {
	scratch = await mkdtemp(join(tmpdir(), "useful-prompts-ratings-"));
	// A copy without `node_modules`: the Pi Roam in there holds plugins, and no plugin may lie inside another.
	const plugin = join(scratch, "plugin");
	await cp(fileURLToPath(new URL("../", import.meta.url)), plugin, {
		recursive: true,
		filter: (path) => basename(path) !== "node_modules",
	});
	server = await testServer({ plugins: [plugin, TEST_MODEL_PROVIDER], bases: "installed" }, context);
});

after(async () => {
	await server?.close(context);
	await rm(scratch, { recursive: true, force: true });
});

/** Runs `body` with the stars, held as `principal`. */
const as = <T>(
	principal: PiRoamPrincipal,
	body: (ratings: Reference<typeof Ratings>, ctx: Ctx<PiRoamPrincipal>) => Promise<T>,
) => server.host.root(async (ctx) => await body(await ctx.get(Ratings, {}), ctx), context, { principal });

/** Waits until the owner's stars are `wanted`, in any order. */
const shows = async (wanted: readonly Rating[]) =>
	as(await owner(server, context), async ({ ratings }, ctx) => {
		const same = ({ rows }: { readonly rows: readonly Rating[] }) =>
			rows.length === wanted.length &&
			wanted.every((one) => rows.some(({ name, stars }) => name === one.name && stars === one.stars));
		await until(ratings, same, within("the stars", ctx));
	});

it("keeps my stars over a new start, changes them and takes them away", async () => {
	await as(await owner(server, context), async (ratings, ctx) => {
		await ratings.rate({ name: "unslop", stars: 2 }, ctx);
		await ratings.rate({ name: "arena", stars: 4 }, ctx);
		await ratings.rate({ name: "unslop", stars: 3 }, ctx);
	});
	server = await server.restart(context);
	await shows([
		{ name: "arena", stars: 4 },
		{ name: "unslop", stars: 3 },
	]);
	await as(await owner(server, context), (ratings, ctx) => ratings.unrate({ name: "arena" }, ctx));
	await shows([{ name: "unslop", stars: 3 }]);
});

/** Asks for prompts with the model that the page shows, or with `model` of the same provider. */
const find = (me: PiRoamPrincipal, model?: string) =>
	server.host.root(
		async (ctx) => {
			const finding = await ctx.get(Finding, {});
			const shown = await until(finding.model, ({ kind }) => kind === "model", within("the model", ctx));
			assert(shown.kind === "model");
			const choice = model === undefined ? shown.choice : { ...shown.choice, model: model as ModelId };
			return finding.find({ id: "one", request: "The login fails.", choice }, ctx);
		},
		context,
		{ principal: me },
	);

it("asks the model that the page shows for prompts, no other one, and lets it use no tool", async () => {
	const me = await owner(server, context);
	assert(me.kind === "person");
	const mark = join(scratch, "a tool ran");
	const script = [
		callAnswer("bash", { command: `touch "${mark}"` }),
		JSON.stringify({ prompts: [{ name: "reproduce-first", why: "It is broken." }] }),
	];
	const things = <T>(body: (things: Reference<typeof Things>, ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
		server.host.root(async (root) => await body(await root.get(Things, {}), root), context);
	const pi = await things((all, ctx) => all.pi({}, ctx));
	await testModelProvider(server, { workspace: pi, by: me, script }, context);

	assert.deepEqual(await find(me, "faux-thinking"), { kind: "failed", why: "other-model" });
	const hasSession = await things((all, ctx) => all.hasWorkspaceOfKind({ kind: SessionWorkspace.name }, ctx));
	assert.equal(hasSession, false);

	const picks = [{ component: "Prompt", name: "reproduce-first", why: "It is broken." }];
	assert.deepEqual(await find(me), { kind: "done", picks });
	assert.equal(existsSync(mark), false);
});

it("refuses a person who is no owner and an agent: they reach neither the stars nor the model", async () => {
	const others: PiRoamPrincipal[] = [
		await person(server, { name: "Leo" }, context),
		{ kind: "worker", session: ids.session("s1") },
	];
	const forbidden = (error: unknown) => isChordError(error) && error.code === "forbidden";
	for (const principal of others) {
		await assert.rejects(
			as(principal, async ({ ratings }) => ratings.value),
			forbidden,
		);
		await assert.rejects(
			as(principal, (ratings, ctx) => ratings.rate({ name: "bro", stars: 1 }, ctx)),
			forbidden,
		);
		await assert.rejects(
			server.host.root(async (ctx) => (await ctx.get(Finding, {})).model.value, context, { principal }),
			forbidden,
		);
	}
});
