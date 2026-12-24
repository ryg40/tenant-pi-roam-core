// Both pages' server side on a real server, against a stand-in servr: owners only, one write for one press, no secret in
// any answer, an option's page under the policy that isolates it, and data of another version.

import assert from "node:assert/strict";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { after, before, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	isChordError,
	type PiRoamPrincipal,
	type Reference,
	until,
} from "@earendil-works/pi-roam/v1";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { ids, owner, person, type TestServer, testServer, within } from "@earendil-works/pi-roam/v1/testing";
import { TravelrOverview, TravelrPart } from "../travelr-own.ts";
import { type Act, WalkrMore, WalkrSession, WalkrSessions, WalkrWaiting } from "../walkr-own.ts";
import { SECRET, SESSION, standInServr, TOKENS } from "./stand-in-servr.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let folder: string;
let servr: Awaited<ReturnType<typeof standInServr>>;
let server: TestServer;
/** The machine's owner with a sign-in, as their browser has. */
let me: PiRoamPrincipal;
let leo: PiRoamPrincipal;

before(async () => {
	folder = await mkdtemp(join(tmpdir(), "servr-"));
	servr = await standInServr(folder);
	// A copy without `node_modules`: the Pi Roam in there holds plugins, and no plugin may lie inside another.
	const plugin = join(folder, "plugin");
	await cp(ROOT, plugin, { recursive: true, filter: (path) => basename(path) !== "node_modules" });
	server = await testServer({ plugins: [plugin] }, context);
	const named = await owner(server, context);
	const { signIn } = await server.host.root(
		async (ctx) =>
			(await ctx.get(SignIns, {})).issue(
				{ ...named, provider: "test", subject: "owner", label: "test", kind: "browser" } as never,
				ctx,
			),
		context,
	);
	me = { ...named, signIn };
	leo = await person(server, { name: "Leo" }, context);
});

after(async () => {
	await server?.close(context);
	servr?.restore();
	await rm(folder, { recursive: true, force: true });
});

beforeEach(() => servr.reset());

/** Runs `body` as the owner. */
const asOwner = <T>(body: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
	server.host.root(body, context, { principal: me });

/** Runs `body` with the session, held as the owner once it is read. */
const inSession = <T>(body: (session: Reference<typeof WalkrSession>, ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
	asOwner(async (ctx) => {
		const session = await ctx.get(WalkrSession, { id: SESSION });
		await session.refresh(ctx);
		await until(session.session, (now) => now !== null, within("the session", ctx));
		return await body(session, ctx);
	});

const SUBMIT: Act = { kind: "submit", pick: "b", comments: [{ id: "b", text: "yes" }], note: "", next: null };

/** What a browser sends with the request of a frame in the Pi's page, and of a tab. */
const IN_FRAME = { "sec-fetch-dest": "iframe", "sec-fetch-site": "same-origin" };
const IN_TAB = { "sec-fetch-dest": "document", "sec-fetch-site": "none" };

/** The address of a frame for the HTML option. */
const frameUrl = () =>
	inSession(async (session, ctx) => {
		const now = session.session.value;
		const content = now?.mode === "compare" ? now.options[0]?.content : undefined;
		assert.ok(content?.kind === "html", "the page gets a name, not the HTML");
		return new URL(await session.frame(content.page, ctx), `http://127.0.0.1:${server.port}`);
	});

describe("who may read and answer", () => {
	it("gives another person and a session's agent no object", async () => {
		const holds = [
			(ctx: Ctx<PiRoamPrincipal>) => ctx.get(TravelrOverview, {}),
			(ctx: Ctx<PiRoamPrincipal>) => ctx.get(TravelrPart, { kind: "stale", id: "" }),
			(ctx: Ctx<PiRoamPrincipal>) => ctx.get(WalkrSessions, { place: "listed" }),
			(ctx: Ctx<PiRoamPrincipal>) => ctx.get(WalkrMore, { place: "listed", phase: "closed", from: 0 }),
			(ctx: Ctx<PiRoamPrincipal>) => ctx.get(WalkrSession, { id: SESSION }),
			(ctx: Ctx<PiRoamPrincipal>) => ctx.get(WalkrWaiting, {}),
		];
		for (const principal of [leo, { kind: "worker", session: ids.session("s1") } as const])
			for (const hold of holds)
				await assert.rejects(
					server.host.root(async (ctx) => void (await hold(ctx)), context, { principal }),
					(error) => isChordError(error) && error.code === "forbidden",
				);
	});

	it("gives another person and a stranger no page of an option, also with the address of an owner's", async () => {
		const { origin, pathname } = await frameUrl();
		const headers = { ...IN_FRAME, authorization: `Bearer ${server.token(leo)}` };
		assert.equal((await fetch(`${origin}${pathname}`, { headers })).status, 403);
		assert.equal((await fetch(`${origin}${pathname}`, { headers: IN_FRAME })).status, 401);
	});
});

describe("one press", () => {
	it("sends one submit", async () => {
		assert.equal(await inSession((session, ctx) => session.act(SUBMIT, ctx)), "saved");
		assert.equal((await servr.writes()).length, 1);
	});

	it("sends one submit when the answer gets lost, and says that Walkr has it", async () => {
		await servr.takes("lost-after");
		assert.equal(await inSession((session, ctx) => session.act(SUBMIT, ctx)), "saved");
		assert.equal((await servr.writes()).length, 1);
	});

	it("sends one submit when it gets lost, and says that Walkr does not have it", async () => {
		await servr.takes("lost-before");
		assert.equal(await inSession((session, ctx) => session.act(SUBMIT, ctx)), "not-held");
		assert.equal((await servr.writes()).length, 1);
	});

	it("sends one submit also when Walkr's server started again meanwhile", async () => {
		const outcome = await inSession(async (session, ctx) => {
			await servr.restart();
			return await session.act(SUBMIT, ctx);
		});
		assert.equal(outcome, "saved");
		assert.equal((await servr.writes()).length, 1);
	});

	it("does not count as saved after another answer", async () => {
		await inSession((session, ctx) => session.act(SUBMIT, ctx));
		assert.equal(await inSession((session, ctx) => session.act({ ...SUBMIT, pick: "a" }, ctx)), "other");
	});

	it("sends nothing more while the first one is on its way", async () => {
		const ends = await inSession((session, ctx) =>
			Promise.allSettled([session.act(SUBMIT, ctx), session.act(SUBMIT, ctx)]),
		);
		assert.deepEqual(ends.map(({ status }) => status).sort(), ["fulfilled", "rejected"]);
		assert.equal((await servr.writes()).length, 1);
	});
});

describe("the secrets of Walkr", () => {
	it("are in no state, no answer and no refusal", async () => {
		const told: unknown[] = [];
		const refused = (error: unknown) => void told.push(String(error), JSON.stringify(error), (error as Error).stack);
		await inSession(async (session, ctx) => {
			const list = await ctx.get(WalkrSessions, { place: "listed" });
			await until(list.groups, (groups) => groups !== null, within("the list", ctx));
			told.push(session.session.value, session.read.value, list.groups.value, list.read.value);
			await servr.takes("refuses");
			await session.act(SUBMIT, ctx).catch(refused);
			await servr.takes("lost-before");
			told.push(await session.act(SUBMIT, ctx).catch(refused));
			await servr.restart();
			await servr.takes("absent");
			await session.refresh(ctx);
			told.push(session.read.value);
		});
		const words = JSON.stringify(told);
		assert.match(words, /<secret>/, "the refusal of Walkr came through, masked");
		for (const secret of [SECRET, ...TOKENS]) assert.ok(!words.includes(secret));
	});
});

describe("the page of an option", () => {
	it("goes to a frame only, runs and loads nothing, and is good for one load", async () => {
		const [url, tab] = [await frameUrl(), await frameUrl()];
		assert.equal((await fetch(tab, { headers: IN_TAB })).status, 403);
		const answer = await fetch(url, { headers: IN_FRAME });
		const policy = (answer.headers.get("content-security-policy") ?? "").split("; ");
		assert.ok(policy.includes("sandbox"), "an origin of its own, and no script");
		assert.ok(policy.includes("default-src 'none'"), "no load and no request");
		assert.ok(policy.includes("img-src data: blob:"), "no foreign picture");
		assert.ok(policy.includes("frame-ancestors 'self'"));
		assert.match(await answer.text(), /<p>Hello<\/p>/);
		assert.notEqual((await fetch(url, { headers: IN_FRAME })).status, 200);
	});

	it("holds no element that connects without a request, and no page inside of it", async () => {
		const html = await (await fetch(await frameUrl(), { headers: IN_FRAME })).text();
		const names = [...html.matchAll(/<([a-z]+)/gi)].map(([, name = ""]) => name.toLowerCase());
		assert.deepEqual([...new Set(names)].sort(), ["basefont", "foreignobject", "img", "p", "rect", "script", "svg"]);
		assert.ok(
			html.includes("<svg><basefont>made by</basefont><rect/></svg>"),
			"the shape stands behind it, not in it",
		);
		assert.ok(html.includes('<p title="a <basefont">Text</p>'), "the value ends where it did");
	});
});

describe("Travelr's data", () => {
	it("of another version says so, without the path of its file", async () => {
		await servr.travelr({ schemaVersion: 4 });
		const read = await asOwner(async (ctx) => {
			const travelr = await ctx.get(TravelrOverview, {});
			await travelr.refresh(ctx);
			assert.equal(travelr.overview.value, null);
			return travelr.read.value;
		});
		assert.ok(read.kind === "failed" && read.failure.why === "bad-data");
		assert.match(read.failure.detail, /schemaVersion/);
		assert.ok(!read.failure.detail.includes(folder));
	});
});
