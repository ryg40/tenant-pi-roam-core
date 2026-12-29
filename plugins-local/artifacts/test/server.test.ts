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
import {
	type ChangeAction,
	type Scripts,
	StoredList,
	StoredPageEntry,
	StoredPages,
	UnopenedPages,
	WalkrSessions,
} from "../own.ts";
import { thumbPath } from "../page-route.ts";
import { Pictures } from "../server.ts";
import { defaultListQuery } from "../servr-page.ts";
import { DASHED, HTML, NO_MARKS, standInStore, VERSION } from "./stand-in-store.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const PEER = "peerpeerpeerpeerpeerpeerpeerpeer";
const GONE = "x".repeat(32);

let folder: string;
let store: Awaited<ReturnType<typeof standInStore>>;
let server: TestServer;
/** The machine's owner with a sign-in, as their browser has. */
let me: PiRoamPrincipal;
let leo: PiRoamPrincipal;

/** Gives the cases of one `describe` a store and a server of their own: a page that is opened stays opened there. */
function ownStore(pictures?: Parameters<typeof standInStore>[1]): void {
	before(async () => {
		folder = await mkdtemp(join(tmpdir(), "artifacts-"));
		store = await standInStore(folder, pictures);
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
}

/** Runs `body` with the stored pages, held as the owner once the list is there. */
const asOwner = <T>(body: (pages: Reference<typeof StoredPages>, ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
	server.host.root(
		async (ctx) => {
			const pages = await ctx.get(StoredPages, {});
			await until(pages.summary, ({ kind }) => kind === "read", within("the list", ctx));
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
		const opened = await pages.open({ slug: HTML.slug, version: VERSION, scripts }, ctx);
		assert.equal(opened.kind, "html");
		return new URL(opened.kind === "html" ? opened.url : "", `http://127.0.0.1:${server.port}`);
	});

describe("the pages that the owner has not opened", () => {
	ownStore();

	it("are those of servr's own module, and a page that an owner opens is marked for each name there", () =>
		server.host.root(
			async (ctx) => {
				const unopened = await ctx.get(UnopenedPages, {});
				await until(unopened.slugs, (slugs) => slugs?.join() === HTML.slug, within("the count", ctx));
				const pages = await ctx.get(StoredPages, {});
				await until(pages.summary, ({ kind }) => kind === "read", within("the list", ctx));
				await assert.rejects(pages.open({ slug: GONE, version: VERSION, scripts: "off" }, ctx));
				assert.deepEqual(await store.marks(), NO_MARKS);
				await store.loseOne();
				const open = () => pages.open({ slug: HTML.slug, version: VERSION, scripts: "off" }, ctx);
				await Promise.all([open(), open()]);
				await until(unopened.slugs, (slugs) => slugs?.length === 0, within("the mark", ctx));
				assert.deepEqual(await store.marks(), { ann: [HTML.slug], bob: [HTML.slug] });
			},
			context,
			{ principal: me },
		));
});

describe("arrivals on UnopenedPages", () => {
	ownStore();

	it("emits none on the first read, after a transient omission, or on the first read after failure, and emits new live pages", () =>
		server.host.root(
			async (ctx) => {
				const unopened = await ctx.get(UnopenedPages, {});
				const pages = await ctx.get(StoredPages, {});
				await until(unopened.arrivals, ({ seq }) => seq > 0, within("first full read", ctx));
				assert.deepEqual(unopened.arrivals.value.items, []);
				const seq1 = unopened.arrivals.value.seq;

				// A new live page arrives on the next full read.
				const fresh = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
				await store.addPage(fresh, "Fresh brief", "beta");
				await pages.refresh(ctx);
				await until(unopened.arrivals, ({ seq }) => seq > seq1, within("new arrival", ctx));
				assert.deepEqual(unopened.arrivals.value.items, [{ slug: fresh, title: "Fresh brief", repo: "beta" }]);
				const seq2 = unopened.arrivals.value.seq;

				// A known page left out of one read is not announced as new when it comes back.
				const omitted = await store.omitPage(HTML.slug);
				assert.ok(omitted, "existing page omitted");
				assert.equal((await pages.refresh(ctx)).ok, true);
				await store.restoreOmitted(omitted);
				assert.equal((await pages.refresh(ctx)).ok, true);
				assert.equal(unopened.arrivals.value.seq, seq2, "reappearing known page emits no arrival");

				// A failed read resets arrivals; the next full read acts as a first one again.
				await store.failNextList();
				assert.equal((await pages.refresh(ctx)).ok, false);
				await until(unopened.arrivals, ({ seq }) => seq === 0, within("failed read reset", ctx));
				assert.equal(unopened.failed.value, true);

				const duringOutage = "cccccccccccccccccccccccccccccccc";
				await store.addPage(duringOutage, "During outage", "gamma");
				assert.equal((await pages.refresh(ctx)).ok, true);
				await until(unopened.arrivals, ({ seq }) => seq > 0, within("post-failure baseline", ctx));
				assert.deepEqual(unopened.arrivals.value.items, []);
				const seq3 = unopened.arrivals.value.seq;

				const afterRecovery = "dddddddddddddddddddddddddddddddd";
				await store.addPage(afterRecovery, "After recovery", "delta");
				await pages.refresh(ctx);
				await until(unopened.arrivals, ({ seq }) => seq > seq3, within("post-recovery arrival", ctx));
				assert.deepEqual(unopened.arrivals.value.items, [
					{ slug: afterRecovery, title: "After recovery", repo: "delta" },
				]);
			},
			context,
			{ principal: me },
		));
});

describe("a download and an open on unopened pages", () => {
	ownStore({ [PEER]: { key: "k", bytes: "p" } });

	it("leaves the page NEW on download and takes the mark away on open, also while downloading", () =>
		server.host.root(
			async (ctx) => {
				const unopened = await ctx.get(UnopenedPages, {});
				await until(
					unopened.slugs,
					(slugs) => slugs?.includes(HTML.slug) === true && slugs.includes(PEER),
					within("the initial count", ctx),
				);
				const pages = await ctx.get(StoredPages, {});
				await until(pages.summary, ({ kind }) => kind === "read", within("the list", ctx));
				const { url } = await pages.download({ slug: HTML.slug, version: VERSION }, ctx);
				const answer = await fetch(new URL(url, `http://127.0.0.1:${server.port}`));
				assert.equal(answer.status, 200);
				assert.deepEqual(await store.marks(), NO_MARKS);
				assert.equal(unopened.slugs.value?.includes(HTML.slug), true);
				await pages.open({ slug: HTML.slug, version: VERSION, scripts: "off" }, ctx);
				await until(
					unopened.slugs,
					(slugs) => slugs !== null && !slugs.includes(HTML.slug),
					within("the mark after open", ctx),
				);
				assert.deepEqual(await store.marks(), { ann: [HTML.slug], bob: [HTML.slug] });
				// Concurrent download and open on the same unopened page must still mark it opened.
				await Promise.all([
					pages.download({ slug: PEER, version: VERSION }, ctx),
					pages.open({ slug: PEER, version: VERSION, scripts: "off" }, ctx),
				]);
				await until(unopened.slugs, (slugs) => slugs?.length === 0, within("the concurrent open mark", ctx));
				assert.deepEqual(await store.marks(), {
					ann: [HTML.slug, PEER].sort(),
					bob: [HTML.slug, PEER].sort(),
				});
			},
			context,
			{ principal: me },
		));
});

describe("a marks file that is gone", () => {
	ownStore();

	it("refuses seen and keeps NEW after seen and after open", () =>
		server.host.root(
			async (ctx) => {
				const unopened = await ctx.get(UnopenedPages, {});
				await until(unopened.slugs, (slugs) => slugs?.join() === HTML.slug, within("the count", ctx));
				const pages = await ctx.get(StoredPages, {});
				await until(pages.summary, ({ kind }) => kind === "read", within("the list", ctx));
				await store.dropMarks();
				const seen = await pages.changes(
					{ action: "seen", items: [{ slug: HTML.slug, version: VERSION, moveId: "" }] },
					ctx,
				);
				assert.deepEqual(seen.outcomes, [{ kind: "refused", code: "STORE_ERROR" }]);
				assert.deepEqual(unopened.slugs.value, [HTML.slug]);
				const opened = await pages.open({ slug: HTML.slug, version: VERSION, scripts: "off" }, ctx);
				assert.equal(opened.kind, "html");
				// A subsequent seen call runs behind the background mark in the queue, so it proves the mark settled.
				const afterOpen = await pages.changes(
					{ action: "seen", items: [{ slug: HTML.slug, version: VERSION, moveId: "" }] },
					ctx,
				);
				assert.deepEqual(afterOpen.outcomes, [{ kind: "refused", code: "STORE_ERROR" }]);
				assert.deepEqual(unopened.slugs.value, [HTML.slug]);
			},
			context,
			{ principal: me },
		));
});

describe("a marks file that fails to read during a mark", () => {
	ownStore({ [PEER]: { key: "k", bytes: "p" } });

	it("stays byte for byte as it was, keeping another page's mark", () =>
		server.host.root(
			async (ctx) => {
				const unopened = await ctx.get(UnopenedPages, {});
				await until(
					unopened.slugs,
					(slugs) => slugs?.includes(HTML.slug) === true && slugs.includes(PEER),
					within("the initial count", ctx),
				);
				const pages = await ctx.get(StoredPages, {});
				await until(pages.summary, ({ kind }) => kind === "read", within("the list", ctx));
				const marked = await pages.changes(
					{ action: "seen", items: [{ slug: PEER, version: VERSION, moveId: "" }] },
					ctx,
				);
				assert.deepEqual(marked.outcomes, [{ kind: "done" }]);
				await until(unopened.slugs, (slugs) => slugs?.join() === HTML.slug, within("only HTML unopened", ctx));
				const beforeBytes = await store.rawMarks();
				await store.failMarksLoad();
				const seen = await pages.changes(
					{ action: "seen", items: [{ slug: HTML.slug, version: VERSION, moveId: "" }] },
					ctx,
				);
				assert.deepEqual(seen.outcomes, [{ kind: "refused", code: "STORE_ERROR" }]);
				assert.equal(await store.rawMarks(), beforeBytes);
				assert.deepEqual(unopened.slugs.value, [HTML.slug]);
			},
			context,
			{ principal: me },
		));
});

describe("a page replaced or damaged after the list", () => {
	ownStore({ [PEER]: { key: "k", bytes: "p" } });

	it("refuses open with the old version when replaced on disk or missing meta.json", () =>
		asOwner(async (pages, ctx) => {
			await store.replaceOnDisk(HTML.slug, "<p>replaced</p>");
			await assert.rejects(
				pages.open({ slug: HTML.slug, version: VERSION, scripts: "off" }, ctx),
				(error) => isChordError(error) && error.code === "invalid" && error.message === "artifacts: changed",
			);
			await store.dropMeta(PEER);
			await assert.rejects(
				pages.open({ slug: PEER, version: VERSION, scripts: "off" }, ctx),
				(error) => isChordError(error) && error.code === "invalid" && error.message === "artifacts: gone",
			);
		}));
});

describe("who may read the store", () => {
	ownStore();

	it("gives another person and a session's agent no list and no count", async () => {
		for (const principal of [leo, { kind: "worker", session: ids.session("s1") } as const]) {
			for (const contract of [StoredPages, UnopenedPages, WalkrSessions]) {
				await assert.rejects(
					server.host.root(async (ctx) => void (await ctx.get<typeof contract>(contract, {})), context, {
						principal,
					}),
					(error) => isChordError(error) && error.code === "forbidden",
				);
			}
			await assert.rejects(
				server.host.root(async (ctx) => void (await ctx.get(StoredList, defaultListQuery(false))), context, {
					principal,
				}),
				(error) => isChordError(error) && error.code === "forbidden",
			);
			await assert.rejects(
				server.host.root(async (ctx) => void (await ctx.get(StoredPageEntry, { slug: HTML.slug })), context, {
					principal,
				}),
				(error) => isChordError(error) && error.code === "forbidden",
			);
		}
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
	ownStore();

	for (const slug of ["../../../../../../../../etc/passwd", DASHED])
		it(`reaches no program: ${slug}`, () =>
			asOwner(async (pages, ctx) => {
				await store.ran();
				await assert.rejects(pages.open({ slug, version: VERSION, scripts: "off" }, ctx));
				await assert.rejects(
					pages.changes({ action: "archive", items: [{ slug, version: VERSION, moveId: "" }] }, ctx),
				);
				await assert.rejects(pages.download({ slug, version: VERSION }, ctx));
				await assert.rejects(pages.pictures({ items: [{ slug, key: "k" }] }, ctx));
				const thumbRes = await fetch(new URL(thumbPath(slug, "k"), `http://127.0.0.1:${server.port}`), {
					headers: { authorization: `Bearer ${server.token(me)}` },
				});
				assert.ok(thumbRes.status === 400 || thumbRes.status === 404);
				// A mark of a page that was opened before can still run.
				assert.deepEqual(
					(await store.ran()).filter((line) => line.includes(slug)),
					[],
				);
			}));

	it(`reaches no program: ${GONE}`, () =>
		asOwner(async (pages, ctx) => {
			await store.ran();
			await assert.rejects(pages.open({ slug: GONE, version: VERSION, scripts: "off" }, ctx));
			await assert.rejects(pages.download({ slug: GONE, version: VERSION }, ctx));
			assert.deepEqual(await pages.pictures({ items: [{ slug: GONE, key: "k" }] }, ctx), [null]);
			const changed = await pages.changes(
				{ action: "archive", items: [{ slug: GONE, version: VERSION, moveId: "" }] },
				ctx,
			);
			assert.deepEqual(changed.outcomes, [{ kind: "refused", code: "NOT_FOUND" }]);
			const thumbRes = await fetch(new URL(thumbPath(GONE, "k"), `http://127.0.0.1:${server.port}`), {
				headers: { authorization: `Bearer ${server.token(me)}` },
			});
			assert.equal(thumbRes.status, 404);
			assert.deepEqual(
				(await store.ran()).filter((line) => line.includes(GONE)),
				[],
			);
		}));
});

describe("a change of a page", () => {
	ownStore({ [PEER]: { key: "k", bytes: "p" } });

	const change = async (
		pages: Reference<typeof StoredPages>,
		ctx: Ctx<PiRoamPrincipal>,
		action: ChangeAction,
		target: string,
		version: string,
		moveId: string,
	) => (await pages.changes({ action, items: [{ slug: target, version, moveId }] }, ctx)).outcomes[0];

	it("refuses a stale version and a live delete", () =>
		asOwner(async (pages, ctx) => {
			const { slug } = HTML;
			assert.deepEqual(await change(pages, ctx, "archive", slug, "0", ""), { kind: "refused", code: "CHANGED" });
			assert.deepEqual(await change(pages, ctx, "seen", slug, "0", ""), { kind: "refused", code: "CHANGED" });
			assert.deepEqual(await change(pages, ctx, "delete", slug, VERSION, ""), {
				kind: "refused",
				code: "NOT_ARCHIVED",
			});
			assert.equal((await store.pages())[slug], false);
		}));

	it("applies valid targets and refuses stale ones in a mixed batch", () =>
		asOwner(async (pages, ctx) => {
			const { slug } = HTML;
			const batch = await pages.changes(
				{
					action: "archive",
					items: [
						{ slug, version: VERSION, moveId: "" },
						{ slug: PEER, version: "0", moveId: "" },
					],
				},
				ctx,
			);
			const [first, second] = batch.outcomes;
			assert.equal(first?.kind, "done");
			const moveId = first?.kind === "done" ? first.moveId : undefined;
			assert.ok(moveId && moveId !== "");
			assert.deepEqual(second, { kind: "refused", code: "CHANGED" });
			await until(pages.summary, (now) => now.kind === "read" && now.nth >= batch.nth, within("the list", ctx));
			const entry = await ctx.get(StoredPageEntry, { slug });
			const state = await until(
				entry.entry,
				(now) => now.kind === "read" && now.nth >= batch.nth,
				within("archived entry", ctx),
			);
			const archived = state.kind === "read" ? state.page : null;
			assert.equal(archived?.archived, true);
			assert.equal(archived?.moveId, moveId);
			assert.equal((await store.pages())[PEER], false);
		}));

	it("deletes an archived page only with its current move id", () =>
		asOwner(async (pages, ctx) => {
			const moved = await change(pages, ctx, "archive", PEER, VERSION, "");
			assert.equal(moved?.kind, "done");
			const moveId = moved?.kind === "done" ? moved.moveId : undefined;
			assert.ok(moveId && moveId !== "");
			assert.deepEqual(await change(pages, ctx, "seen", PEER, VERSION, moveId), {
				kind: "refused",
				code: "ARCHIVED",
			});
			assert.deepEqual(await change(pages, ctx, "delete", PEER, VERSION, ""), {
				kind: "refused",
				code: "CHANGED",
			});
			assert.equal((await store.pages())[PEER], true);
			assert.deepEqual(await change(pages, ctx, "delete", PEER, VERSION, moveId), { kind: "done" });
			assert.equal((await store.pages())[PEER], undefined);
		}));
});

describe("a batch with a page that is gone", () => {
	ownStore({ [PEER]: { key: "k", bytes: "p" } });

	it("refuses the gone page and still changes the others", () =>
		asOwner(async (pages, ctx) => {
			await store.ran();
			const batch = await pages.changes(
				{
					action: "archive",
					items: [
						{ slug: GONE, version: VERSION, moveId: "" },
						{ slug: HTML.slug, version: VERSION, moveId: "" },
					],
				},
				ctx,
			);
			const [missing, moved] = batch.outcomes;
			assert.deepEqual(missing, { kind: "refused", code: "NOT_FOUND" });
			assert.equal(moved?.kind, "done");
			assert.equal((await store.pages())[HTML.slug], true);
			const entry = await ctx.get(StoredPageEntry, { slug: HTML.slug });
			const state = await until(
				entry.entry,
				(now) => now.kind === "read" && now.nth >= batch.nth,
				within("the list", ctx),
			);
			assert.equal(state.kind === "read" && state.page?.archived, true);
			assert.deepEqual(
				(await store.ran()).filter((line) => line.includes(GONE)),
				[],
			);
		}));
});

describe("after a lost answer", () => {
	ownStore();

	it("reads the store anew so the list has the landed change and the call does not report done", () =>
		asOwner(async (pages, ctx) => {
			await store.failNextReply();
			const outcome = await pages
				.changes({ action: "archive", items: [{ slug: HTML.slug, version: VERSION, moveId: "" }] }, ctx)
				.then(
					(value) => ({ kind: "returned" as const, value }),
					() => ({ kind: "rejected" as const }),
				);
			if (outcome.kind === "returned") {
				assert.equal(outcome.value.outcomes.length, 1);
				assert.equal(outcome.value.outcomes[0]?.kind, "refused");
			}
			assert.equal((await store.pages())[HTML.slug], true);
			const entry = await ctx.get(StoredPageEntry, { slug: HTML.slug });
			const state = await until(
				entry.entry,
				(now) => now.kind === "read" && now.page?.archived === true,
				within("the refreshed list", ctx),
			);
			assert.equal(state.kind === "read" && state.page?.archived, true);
		}));
});

describe("the pictures of pages", () => {
	const shared = "shared-thumb";
	ownStore({
		[HTML.slug]: { key: shared, bytes: "picture-one" },
		[PEER]: { key: shared, bytes: "picture-two" },
	});

	it("coalesces concurrent misses into one store batch deterministically", async () => {
		const calls: (readonly { readonly slug: string; readonly key: string }[])[] = [];
		const cache = new Pictures(async (batch) => {
			calls.push(batch);
			return batch.map(({ slug }) => Buffer.from(`img:${slug}`).toString("base64"));
		});
		try {
			const [first, second, dup] = await Promise.all([
				cache.get(HTML.slug, shared),
				cache.get(PEER, shared),
				cache.get(HTML.slug, shared),
			]);
			assert.equal(calls.length, 1, "all concurrent misses coalesce into one store call");
			const batch = calls[0]!;
			assert.equal(batch.length, 2, "duplicate concurrent miss is deduplicated");
			assert.deepEqual(
				new Set(batch.map(({ slug, key }) => `${slug}\0${key}`)),
				new Set([`${HTML.slug}\0${shared}`, `${PEER}\0${shared}`]),
				"batch contains the exact unique targets regardless of order",
			);
			assert.equal(Buffer.from(first!.bytes).toString("utf8"), `img:${HTML.slug}`);
			assert.equal(Buffer.from(second!.bytes).toString("utf8"), `img:${PEER}`);
			assert.equal(dup?.etag, first?.etag);
		} finally {
			cache.dispose();
		}
	});

	it("binds each URL token to one picture, revalidates with 304, refuses stale reads with 503, and enforces auth", () =>
		asOwner(async (pages, ctx) => {
			const origin = `http://127.0.0.1:${server.port}`;
			const [pic1, pic2] = await pages.pictures(
				{
					items: [
						{ slug: HTML.slug, key: shared },
						{ slug: PEER, key: shared },
					],
				},
				ctx,
			);
			assert.ok(pic1 !== null && pic1.ttlMs > 0);
			assert.ok(pic2 !== null && pic2.ttlMs > 0);

			// Same sign-in reuses stable URLs within the cache window, while `fresh: true` mints a new token.
			const [reused] = await pages.pictures({ items: [{ slug: HTML.slug, key: shared }] }, ctx);
			assert.equal(reused?.url, pic1.url);
			const [minted] = await pages.pictures({ items: [{ slug: HTML.slug, key: shared }], fresh: true }, ctx);
			assert.ok(minted !== null && minted.url !== pic1.url);

			const url1 = new URL(pic1.url, origin);
			const url2 = new URL(pic2.url, origin);
			const token1 = url1.searchParams.get("pi-roam-token");
			assert.ok(token1 !== null && token1.length > 0);

			// A token minted for HTML.slug/shared cannot open PEER/shared or another key on HTML.slug.
			const wrongSlug = await fetch(new URL(`${thumbPath(PEER, shared)}?pi-roam-token=${token1}`, origin));
			assert.equal(wrongSlug.status, 401);
			const wrongKey = await fetch(new URL(`${thumbPath(HTML.slug, "other-key")}?pi-roam-token=${token1}`, origin));
			assert.equal(wrongKey.status, 401);

			await store.ran();
			const res1 = await fetch(url1);
			// A picture-only store read failure returns 503 without failing the list; `sync` returns the unchanged revision.
			const before503 = pages.summary.value;
			assert.equal(before503.kind, "read");
			assert.equal(before503.failure, null);
			await store.failNextPictures();
			assert.equal((await fetch(url2)).status, 503);
			const after503 = pages.summary.value;
			assert.equal(after503.kind, "read");
			assert.equal(after503.failure, null);
			assert.equal(after503.nth, before503.nth);
			assert.equal(await pages.sync("open", ctx), before503.nth);
			const res2 = await fetch(url2);
			assert.equal(res1.status, 200);
			assert.equal(res2.status, 200);
			assert.equal(res1.headers.get("content-type"), "image/jpeg");
			const cacheDirectives = new Set(
				(res1.headers.get("cache-control") ?? "").split(",").map((part) => part.trim().toLowerCase().split("=")[0]),
			);
			assert.ok(cacheDirectives.has("private"), "thumbnail cache-control is private");
			assert.ok(cacheDirectives.has("no-cache"), "thumbnail cache-control revalidates on each request");
			assert.ok(!cacheDirectives.has("public"));
			assert.equal(res1.headers.get("x-content-type-options"), "nosniff");
			assert.match(res1.headers.get("content-security-policy") ?? "", /\bsandbox\b/);
			const etag1 = res1.headers.get("etag") ?? "";
			assert.ok(etag1.length > 0, "thumbnail returns a validator for revalidation");
			assert.deepEqual([await res1.text(), await res2.text()], ["picture-one", "picture-two"]);

			// Revalidation returns 304 with empty body and zero picture reads from the store.
			await store.ran();
			const revalidated = await fetch(url1, { headers: { "if-none-match": etag1 } });
			assert.equal(revalidated.status, 304);
			assert.equal(await revalidated.text(), "");
			assert.deepEqual(
				(await store.ran()).filter((line) => line.includes('"pictures"')),
				[],
			);

			// Unauthenticated and non-owner requests without a valid token are refused.
			assert.equal((await fetch(new URL(thumbPath(HTML.slug, shared), origin))).status, 401);
			const asLeo = await fetch(new URL(thumbPath(HTML.slug, shared), origin), {
				headers: { authorization: `Bearer ${server.token(leo)}` },
			});
			assert.equal(asLeo.status, 403);

			// A failed store read refuses cached pictures (both 200 and 304 paths) with 503 and mints no new URLs.
			await store.failNextList();
			assert.equal((await pages.refresh(ctx)).ok, false);
			assert.equal((await fetch(url1)).status, 503);
			assert.equal((await fetch(url1, { headers: { "if-none-match": etag1 } })).status, 503);
			assert.deepEqual(await pages.pictures({ items: [{ slug: HTML.slug, key: shared }] }, ctx), [null]);
			assert.equal((await pages.refresh(ctx)).ok, true);
			assert.equal((await fetch(url1, { headers: { "if-none-match": etag1 } })).status, 304);

			// Archiving a page immediately hides its thumbnail with 404.
			await pages.changes({ action: "archive", items: [{ slug: PEER, version: VERSION, moveId: "" }] }, ctx);
			assert.equal((await fetch(url2)).status, 404);

			// Revoking the owner's sign-in immediately invalidates its URL tokens.
			if (me.kind === "person" && me.signIn !== undefined) {
				const { person: personId, signIn } = me;
				await server.host.root(
					async (sctx) => await (await sctx.get(SignIns, {})).revoke({ person: personId, signIn }, sctx),
					context,
				);
				assert.equal((await fetch(url1)).status, 401);
			}
		}));
});

describe("server-paged list, bulk lookup, and single entry", () => {
	ownStore({ [PEER]: { key: "k", bytes: "p" } });

	it("cuts multi-page lists on the server, accepts long multi-byte filters, resolves bulk entries, and serves single entries", () =>
		asOwner(async (pages, ctx) => {
			// Seed enough live pages to span two pages (> 15 rows).
			const added: string[] = [];
			for (let i = 0; i < 18; i++) {
				const slug = `${String(i).padStart(2, "0")}${"a".repeat(30)}`;
				added.push(slug);
				await store.addPage(slug, `Report ${i}`, i % 2 === 0 ? "alpha" : "beta");
			}
			const refreshed = await pages.refresh(ctx);
			assert.equal(refreshed.ok, true);

			const page1Ref = await ctx.get(StoredList, defaultListQuery(false));
			const view1 = await until(
				page1Ref.view,
				(now) => now.kind === "read" && now.nth >= refreshed.nth,
				within("page 1", ctx),
			);
			assert.equal(view1.kind, "read");
			assert.equal(view1.page.counts.live, 21);
			assert.equal(view1.page.counts.archived, 0);
			assert.equal(view1.page.pages, 2);
			assert.equal(view1.page.items.length, 15, "page 1 cuts at 15 rows instead of sending the whole store");

			const page2Ref = await ctx.get(StoredList, { ...defaultListQuery(false), page: 2 });
			const view2 = await until(
				page2Ref.view,
				(now) => now.kind === "read" && now.nth >= refreshed.nth,
				within("page 2", ctx),
			);
			assert.equal(view2.kind, "read");
			assert.equal(view2.page.page, 2);
			assert.equal(view2.page.items.length, 6);
			const page1Slugs = new Set(view1.page.items.map((item) => item.slug));
			assert.ok(view2.page.items.every((item) => !page1Slugs.has(item.slug)));

			const filteredRef = await ctx.get(StoredList, { ...defaultListQuery(false), words: PEER });
			const filtered = await until(filteredRef.view, (now) => now.kind === "read", within("filtered", ctx));
			assert.equal(filtered.kind, "read");
			assert.equal(filtered.page.total, 1);
			assert.equal(filtered.page.items[0]?.slug, PEER);

			// 300 CJK characters would exceed 2,048 bytes URL-encoded, but pass cleanly as typed `words` (<= 500 chars).
			const cjkRef = await ctx.get(StoredList, { ...defaultListQuery(false), words: "漢".repeat(300) });
			const cjk = await until(cjkRef.view, (now) => now.kind === "read", within("long CJK filter", ctx));
			assert.equal(cjk.kind, "read");
			assert.equal(cjk.page.total, 0);

			// Mark `PEER` seen so `newOnly: true` must exclude a live seen row while keeping all unseen rows.
			const unopened = await ctx.get(UnopenedPages, {});
			const markPeer = await pages.changes(
				{ action: "seen", items: [{ slug: PEER, version: VERSION, moveId: "" }] },
				ctx,
			);
			assert.deepEqual(markPeer.outcomes, [{ kind: "done" }]);
			await until(
				unopened.slugs,
				(slugs) => slugs !== null && !slugs.includes(PEER),
				within("PEER marked seen", ctx),
			);

			const bulk = await pages.entries(
				{ slugs: [HTML.slug, PEER, ...added], newOnly: true, expectedNth: null, expectedMarksNth: null },
				ctx,
			);
			assert.equal(bulk.kind, "ok");
			assert.deepEqual(
				bulk.items.map((item) => item.slug).sort(),
				[HTML.slug, ...added].sort(),
				"newOnly excludes live seen row PEER and returns exact unseen rows",
			);

			// Derived revision mismatches fail for either page revision or marks revision.
			assert.deepEqual(
				await pages.entries(
					{ slugs: [HTML.slug], newOnly: false, expectedNth: bulk.nth - 1, expectedMarksNth: bulk.marksNth },
					ctx,
				),
				{ kind: "changed" },
			);
			assert.deepEqual(
				await pages.entries(
					{ slugs: [HTML.slug], newOnly: true, expectedNth: bulk.nth, expectedMarksNth: bulk.marksNth - 1 },
					ctx,
				),
				{ kind: "changed" },
			);

			// A marks-only change keeps `nth` fixed while advancing `marksNth`, refusing a pinned second chunk.
			const markHtml = await pages.changes(
				{ action: "seen", items: [{ slug: HTML.slug, version: VERSION, moveId: "" }] },
				ctx,
			);
			assert.deepEqual(markHtml.outcomes, [{ kind: "done" }]);
			assert.deepEqual(
				await pages.entries(
					{ slugs: added, newOnly: true, expectedNth: bulk.nth, expectedMarksNth: bulk.marksNth },
					ctx,
				),
				{ kind: "changed" },
			);
			const afterMarks = await pages.entries(
				{ slugs: added, newOnly: true, expectedNth: bulk.nth, expectedMarksNth: null },
				ctx,
			);
			assert.equal(afterMarks.kind, "ok");
			assert.equal(afterMarks.nth, bulk.nth, "page revision stays fixed on a marks-only change");
			assert.notEqual(afterMarks.marksNth, bulk.marksNth, "marks revision advances on a marks-only change");

			// Empty marks return zero matches for `newOnly: true` (never falling back to all live rows).
			const markAll = await pages.changes(
				{ action: "seen", items: added.map((slug) => ({ slug, version: VERSION, moveId: "" })) },
				ctx,
			);
			assert.ok(markAll.outcomes.every((outcome) => outcome.kind === "done"));
			await until(unopened.slugs, (slugs) => slugs !== null && slugs.length === 0, within("empty marks", ctx));
			const emptyNew = await pages.entries(
				{ slugs: [HTML.slug, PEER], newOnly: true, expectedNth: null, expectedMarksNth: null },
				ctx,
			);
			assert.equal(emptyNew.kind, "ok");
			assert.deepEqual(emptyNew.items, [], "empty marks admit zero rows for newOnly");

			// Unavailable marks refuse `newOnly: true` completely while leaving non-newOnly lookups working.
			await store.dropMarks();
			assert.equal((await pages.refresh(ctx)).ok, true);
			await until(unopened.slugs, (slugs) => slugs === null, within("unavailable marks", ctx));
			assert.deepEqual(
				await pages.entries({ slugs: [HTML.slug], newOnly: true, expectedNth: null, expectedMarksNth: null }, ctx),
				{ kind: "unavailable" },
			);
			const nonNew = await pages.entries(
				{ slugs: [HTML.slug], newOnly: false, expectedNth: null, expectedMarksNth: null },
				ctx,
			);
			assert.equal(nonNew.kind, "ok");
			assert.deepEqual(
				nonNew.items.map((item) => item.slug),
				[HTML.slug],
			);

			// Failed store read marks single entry stale and makes `entries` unavailable.
			const entryRef = await ctx.get(StoredPageEntry, { slug: HTML.slug });
			const entry = await until(entryRef.entry, (now) => now.kind === "read", within("single entry", ctx));
			assert.equal(entry.kind, "read");
			assert.equal(entry.page?.slug, HTML.slug);
			assert.equal(entry.failure, null);

			await store.failNextList();
			assert.equal((await pages.refresh(ctx)).ok, false);
			assert.deepEqual(
				await pages.entries({ slugs: [HTML.slug], newOnly: false, expectedNth: null, expectedMarksNth: null }, ctx),
				{ kind: "unavailable" },
			);
			const staleEntry = await until(
				entryRef.entry,
				(now) => now.kind === "read" && now.failure !== null,
				within("stale single entry", ctx),
			);
			assert.equal(staleEntry.kind, "read");
			assert.notEqual(staleEntry.failure, null);
			assert.equal(staleEntry.page?.slug, HTML.slug);
			assert.equal((await pages.refresh(ctx)).ok, true);

			const missingRef = await ctx.get(StoredPageEntry, { slug: GONE });
			const missing = await until(
				missingRef.entry,
				(now) => now.kind === "read" && now.failure === null,
				within("missing entry", ctx),
			);
			assert.equal(missing.kind, "read");
			assert.equal(missing.page, null);
		}));

	it("reflects store changes made across a server restart", async () => {
		await asOwner(async (pages, ctx) => {
			const moved = await pages.changes(
				{ action: "archive", items: [{ slug: PEER, version: VERSION, moveId: "" }] },
				ctx,
			);
			assert.equal(moved.outcomes[0]?.kind, "done");
			const archRef = await ctx.get(StoredList, defaultListQuery(true));
			const view = await until(
				archRef.view,
				(now) => now.kind === "read" && now.page.items.some((item) => item.slug === PEER),
				within("archived before restart", ctx),
			);
			assert.equal(view.kind, "read");
		});

		// Restart the server while external store changes alter both live and archived membership.
		await server.close(context);
		const restartedSlug = "rrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrr";
		const restartedArchived = "ssssssssssssssssssssssssssssssss";
		await store.addPage(restartedSlug, "After restart", "alpha");
		await store.addPage(restartedArchived, "Archived after restart", "beta", true);
		const plugin = join(folder, "plugin");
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

		await asOwner(async (_pages, ctx) => {
			const liveRef = await ctx.get(StoredList, defaultListQuery(false));
			const liveView = await until(liveRef.view, (now) => now.kind === "read", within("live after restart", ctx));
			assert.equal(liveView.kind, "read");
			assert.ok(liveView.page.items.some((item) => item.slug === restartedSlug));
			assert.ok(!liveView.page.items.some((item) => item.slug === restartedArchived));
			const archRef = await ctx.get(StoredList, defaultListQuery(true));
			const archView = await until(
				archRef.view,
				(now) => now.kind === "read",
				within("archived after restart", ctx),
			);
			assert.equal(archView.kind, "read");
			assert.deepEqual(archView.page.items.map((item) => item.slug).sort(), [PEER, restartedArchived].sort());
		});
	});
});

describe("a saved file", () => {
	ownStore();

	it("is the owner's for one load, and no page of the Pi", async () => {
		const url = await asOwner(
			async (pages, ctx) => (await pages.download({ slug: HTML.slug, version: VERSION }, ctx)).url,
		);
		const address = new URL(url, `http://127.0.0.1:${server.port}`);
		const asLeo = await fetch(`${address.origin}${address.pathname}`, {
			headers: { authorization: `Bearer ${server.token(leo)}` },
		});
		assert.equal(asLeo.status, 403);
		const answer = await fetch(address);
		assert.equal(await answer.text(), HTML.text);
		assert.match(answer.headers.get("content-disposition") ?? "", /^attachment/);
		assert.equal(answer.headers.get("content-type"), "application/octet-stream");
		assert.notEqual((await fetch(address)).status, 200);
	});
});

describe("the content answer", () => {
	ownStore();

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
