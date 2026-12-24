// The stored pages on a real server, against a stand-in store: owners only, no wrong slug past the plugin, and a page's
// content under the policy that isolates it.

import assert from "node:assert/strict";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { after, before, describe, it } from "node:test";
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
import { type Scripts, StoredPages, WalkrSessions } from "../own.ts";
import { DASHED, HTML, standInStore } from "./stand-in-store.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let folder: string;
let store: Awaited<ReturnType<typeof standInStore>>;
let server: TestServer;
/** The machine's owner with a sign-in, as their browser has. */
let me: PiRoamPrincipal;
let leo: PiRoamPrincipal;

before(async () => {
	folder = await mkdtemp(join(tmpdir(), "artifacts-"));
	store = await standInStore(folder);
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
	store?.restore();
	await rm(folder, { recursive: true, force: true });
});

/** Runs `body` with the stored pages, held as the owner once the list is there. */
const asOwner = <T>(body: (pages: Reference<typeof StoredPages>, ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
	server.host.root(
		async (ctx) => {
			const pages = await ctx.get(StoredPages, {});
			await until(pages.list, ({ kind }) => kind === "read", within("the list", ctx));
			return await body(pages, ctx);
		},
		context,
		{ principal: me },
	);

/** What a browser sends with the request of a frame in the Pi's page, and of a tab. */
const IN_FRAME = { "sec-fetch-dest": "iframe", "sec-fetch-site": "same-origin" };
const IN_TAB = { "sec-fetch-dest": "document", "sec-fetch-site": "none" };

/** The address of the HTML page's frame. */
const frameUrl = (scripts: Scripts = "off") =>
	asOwner(async (pages, ctx) => {
		const opened = await pages.open({ slug: HTML.slug, scripts }, ctx);
		assert.equal(opened.kind, "html");
		return new URL(opened.kind === "html" ? opened.url : "", `http://127.0.0.1:${server.port}`);
	});

describe("who may read the store", () => {
	it("gives another person and a session's agent neither list", async () => {
		for (const principal of [leo, { kind: "worker", session: ids.session("s1") } as const])
			for (const contract of [StoredPages, WalkrSessions])
				await assert.rejects(
					server.host.root(async (ctx) => void (await ctx.get<typeof contract>(contract, {})), context, {
						principal,
					}),
					(error) => isChordError(error) && error.code === "forbidden",
				);
	});

	it("gives another person and a stranger no content, also with the address of an owner's copy", async () => {
		const { origin, pathname } = await frameUrl();
		const headers = { ...IN_FRAME, authorization: `Bearer ${server.token(leo)}` };
		const asLeo = await fetch(`${origin}${pathname}`, { headers });
		assert.equal(asLeo.status, 403);
		assert.doesNotMatch(await asLeo.text(), /stored/);
		const stranger = await fetch(`${origin}${pathname}`, { headers: IN_FRAME });
		assert.equal(stranger.status, 401);
	});
});

describe("a wrong slug", () => {
	const wrong = ["../../../../../../../../etc/passwd", DASHED, "x".repeat(32)];
	for (const slug of wrong)
		it(`reaches no program: ${slug}`, () =>
			asOwner(async (pages, ctx) => {
				await store.ran();
				await assert.rejects(pages.open({ slug, scripts: "off" }, ctx));
				await assert.rejects(pages.setArchived({ slug, archived: true }, ctx));
				assert.deepEqual(await store.ran(), []);
			}));
});

describe("the content answer", () => {
	it("goes to a frame only, isolates the page, and is good for one load", async () => {
		const [url, tab, bare] = [await frameUrl(), await frameUrl(), await frameUrl()];
		assert.equal((await fetch(tab, { headers: IN_TAB })).status, 403);
		assert.equal((await fetch(bare)).status, 403);
		const answer = await fetch(url, { headers: IN_FRAME });
		assert.match(await answer.text(), /<p>stored<\/p>/);
		const policy = (answer.headers.get("content-security-policy") ?? "").split("; ");
		assert.ok(policy.includes("sandbox allow-popups allow-popups-to-escape-sandbox"), "an origin of its own");
		assert.ok(policy.includes("default-src 'none'"), "no load and no request");
		assert.ok(policy.includes("frame-ancestors 'self'"));
		assert.notEqual((await fetch(url, { headers: IN_FRAME })).status, 200);
	});

	it("without scripts holds nothing that connects by itself, also not in a page inside of it", async () => {
		const html = await (await fetch(await frameUrl(), { headers: IN_FRAME })).text();
		const inner = html.replaceAll(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));
		assert.doesNotMatch(inner, /<(link|meta|base|object)[\s/>]/i);
		assert.match(html, /<basefont>m<\/basefont><rect\/>/, "a drawing goes on after an element that is taken out");
		assert.match(html, /<i title="a <basefont">/, "a quote stays");
		assert.match(html, /<iframe srcdoc=&#32; +src=/, "an empty page goes before the address");
		// Of two attributes of one name, a browser takes the first.
		const links = [...html.matchAll(/<a ([^<]*)</g)].map(([, link = ""]) => ({
			address: /href=["']?([^\s"'>]*)/.exec(link)?.[1],
			tab: link.includes("target=_blank"),
		}));
		assert.deepEqual(links.slice(0, 2), [
			{ address: "https://far.invalid/", tab: true },
			{ address: "#end", tab: false },
		]);
		for (const link of [links[2], links[3]])
			assert.doesNotMatch(link?.address ?? "/", /^\//, "an address that was not read does not stay");
	});

	it("runs scripts only when the owner asked for them, and still in an origin of its own", async () => {
		const answer = await fetch(await frameUrl("on"), { headers: IN_FRAME });
		const policy = (answer.headers.get("content-security-policy") ?? "").split("; ");
		assert.ok(policy.includes("sandbox allow-scripts"));
		assert.ok(policy.includes("default-src 'none'"), "no load and no request");
	});
});
