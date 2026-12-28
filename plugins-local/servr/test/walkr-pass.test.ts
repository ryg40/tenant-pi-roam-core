// Server and frame-route tests for Walkr's bundled page: `pass` path/protocol/size rules, single-shot POST with token
// renewal, worker EOF after POST, unreadable-record archive/delete, short confirmation for oversized POSTs, error
// secret masking (without touching 200 `contentSha256`), and the iframe route's headers and CSP.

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
} from "@earendil-works/pi-roam/v1";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { owner, type TestServer, testServer } from "@earendil-works/pi-roam/v1/testing";
import { PASS_BODY_MAX, WALKR_PAGE_PATH, WalkrBridge } from "../walkr-own.ts";
import { WALKR_DIGEST, WALKR_PROTOCOL } from "../walkr-ui/walkr-ui.mjs";
import { CONTENT_SHA, SECRET, SESSION, standInServr, TOKENS } from "./stand-in-servr.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let folder: string;
let servr: Awaited<ReturnType<typeof standInServr>>;
let server: TestServer;
let me: PiRoamPrincipal;

before(async () => {
	folder = await mkdtemp(join(tmpdir(), "servr-pass-"));
	servr = await standInServr(folder);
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
});

after(async () => {
	await server?.close(context);
	servr?.restore();
	await rm(folder, { recursive: true, force: true });
});

beforeEach(() => servr.reset());

const asOwner = <T>(body: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
	server.host.root(body, context, { principal: me });

const pass = (request: { readonly method: "GET" | "POST"; readonly path: string; readonly body?: unknown }) =>
	asOwner(async (ctx) => {
		const bridge = await ctx.get(WalkrBridge, {});
		return await bridge.pass(request, ctx);
	});

const isRefusal = (why?: string) => (error: unknown) =>
	isChordError(error) &&
	error.code === "invalid" &&
	error.reason === "args" &&
	(why === undefined || error.message.includes(`servr: ${why}`));

const IN_FRAME = { "sec-fetch-dest": "iframe", "sec-fetch-site": "same-origin" };
const IN_TAB = { "sec-fetch-dest": "document", "sec-fetch-site": "none" };

describe("WalkrBridge path rules", () => {
	it("refuses paths outside the API, dot segments, and API paths servr does not list", async () => {
		const outsideSchema = [
			{ method: "GET" as const, path: `/_walkr/compare/g/${SECRET}` },
			{ method: "GET" as const, path: `/_walkr/compare/o/${SECRET}/${SESSION}/a` },
			{ method: "GET" as const, path: "/_walkr/compare/api/../history" },
		];
		for (const req of outsideSchema) {
			await assert.rejects(() => pass(req), isRefusal());
		}
		const unlisted = [
			{ method: "GET" as const, path: "/_walkr/compare/api/capabilities" },
			{ method: "POST" as const, path: "/_walkr/compare/api/history", body: {} },
			{ method: "GET" as const, path: `/_walkr/compare/api/sessions/${SESSION}/submit` },
		];
		for (const req of unlisted) {
			await assert.rejects(() => pass(req), isRefusal("refused"));
		}
		assert.equal((await servr.writes()).length, 0);
	});
});

describe("WalkrBridge pass reads, writes, protocol and sizes", () => {
	it("passes GET history and session while preserving 64-hex contentSha256", async () => {
		const hist = await pass({ method: "GET", path: "/_walkr/compare/api/history" });
		assert.equal(hist.kind, "answer");
		assert.equal(hist.status, 200);
		const sess = await pass({ method: "GET", path: `/_walkr/compare/api/sessions/${SESSION}` });
		assert.equal(sess.kind, "answer");
		assert.equal(sess.status, 200);
		const body = sess.body as { view: { options: Array<{ contentSha256?: string }> } };
		assert.equal(body.view.options[0]?.contentSha256, CONTENT_SHA);
	});

	it("sends POST once, renews token after restart, and never retries on lost-before or lost-after", async () => {
		const submit = {
			method: "POST" as const,
			path: `/_walkr/compare/api/sessions/${SESSION}/submit`,
			body: { actionId: "act-1", pick: "b", comments: {}, note: "" },
		};
		const first = await pass(submit);
		assert.equal(first.kind, "answer");
		assert.equal(first.status, 200);
		assert.equal((await servr.writes()).length, 1);

		await servr.reset();
		await servr.restart();
		const afterRestart = await pass({ ...submit, body: { ...submit.body, actionId: "act-2" } });
		assert.equal(afterRestart.kind, "answer");
		assert.equal(afterRestart.status, 200);
		assert.equal((await servr.writes()).length, 1);

		await servr.reset();
		await servr.takes("lost-before");
		await assert.rejects(
			() => pass({ ...submit, body: { ...submit.body, actionId: "act-3" } }),
			isRefusal("connection"),
		);
		assert.equal((await servr.writes()).length, 1);

		await servr.reset();
		await servr.takes("lost-after");
		await assert.rejects(
			() => pass({ ...submit, body: { ...submit.body, actionId: "act-4" } }),
			isRefusal("connection"),
		);
		assert.equal((await servr.writes()).length, 1);
	});

	it("does not retry a POST when the bridge worker dies after the send (one POST, one error)", async () => {
		const submit = {
			method: "POST" as const,
			path: `/_walkr/compare/api/sessions/${SESSION}/submit`,
			body: { actionId: "act-eof-warm", pick: "b", comments: {}, note: "" },
		};
		// Warm the worker first with a GET, then kill the worker process right after the POST lands.
		const warm = await pass({ method: "GET", path: "/_walkr/compare/api/history" });
		assert.equal(warm.kind, "answer");
		await servr.takes("die-after-post");
		await assert.rejects(() => pass(submit), isRefusal("connection"));
		assert.equal((await servr.writes()).length, 1);

		// Cold worker dying right after POST also sends once and rejects once.
		await servr.reset();
		await servr.takes("die-after-post");
		await assert.rejects(
			() => pass({ ...submit, body: { ...submit.body, actionId: "act-eof-cold" } }),
			isRefusal("connection"),
		);
		assert.equal((await servr.writes()).length, 1);
	});

	it("still allows archive and delete when the session record is unreadable", async () => {
		await servr.takes("unreadable-session");
		const arch = await pass({
			method: "POST",
			path: `/_walkr/compare/api/sessions/${SESSION}/archive`,
			body: {},
		});
		assert.equal(arch.kind, "answer");
		assert.equal(arch.status, 200);
		const del = await pass({
			method: "POST",
			path: `/_walkr/compare/api/sessions/${SESSION}/delete`,
			body: {},
		});
		assert.equal(del.kind, "answer");
		assert.equal(del.status, 200);
		assert.equal((await servr.writes()).length, 2);
	});

	it("reports protocol mismatch on GET and POST without sending anything to Walkr", async () => {
		await servr.protocol(99);
		const read = await pass({ method: "GET", path: "/_walkr/compare/api/history" });
		assert.deepEqual(read, { kind: "protocol", expected: WALKR_PROTOCOL, actual: 99 });
		const write = await pass({
			method: "POST",
			path: `/_walkr/compare/api/sessions/${SESSION}/submit`,
			body: { actionId: "act-proto", pick: "b", comments: {}, note: "" },
		});
		assert.deepEqual(write, { kind: "protocol", expected: WALKR_PROTOCOL, actual: 99 });
		assert.equal((await servr.writes()).length, 0);
	});

	it("refuses POST bodies over 512 KiB before sending with a definite body-too-large answer", async () => {
		const res = await pass({
			method: "POST",
			path: `/_walkr/compare/api/sessions/${SESSION}/submit`,
			body: { actionId: "act-big", pick: "b", note: "x".repeat(PASS_BODY_MAX) },
		});
		assert.deepEqual(res, { kind: "body-too-large" });
		assert.equal((await servr.writes()).length, 0);
	});

	it("refuses GET answers over 12 MiB, returns short confirmation on oversized POST with result, and refuses without result", async () => {
		await servr.takes("oversized-get");
		await assert.rejects(
			() => pass({ method: "GET", path: `/_walkr/compare/api/sessions/${SESSION}` }),
			isRefusal("too-large"),
		);

		await servr.reset();
		await servr.takes("oversized-post");
		const confirmed = await pass({
			method: "POST",
			path: `/_walkr/compare/api/sessions/${SESSION}/submit`,
			body: { actionId: "act-short", pick: "b", comments: {}, note: "" },
		});
		assert.equal(confirmed.kind, "answer");
		assert.equal(confirmed.status, 200);
		assert.deepEqual(confirmed.body, {
			viewTooLarge: true,
			sessionId: SESSION,
			result: {
				outcome: "submitted",
				replay: false,
				result: { actionId: "act-short", pick: "b", submittedAt: "2026-01-02T04:00:00Z" },
			},
		});

		await servr.reset();
		await servr.takes("oversized-post-no-result");
		await assert.rejects(
			() =>
				pass({
					method: "POST",
					path: `/_walkr/compare/api/sessions/${SESSION}/submit`,
					body: { actionId: "act-no-res", pick: "b", comments: {}, note: "" },
				}),
			isRefusal("too-large"),
		);
	});

	it("masks Walkr secrets and page tokens in error answers", async () => {
		await servr.takes("refuses");
		const ans = await pass({
			method: "POST",
			path: `/_walkr/compare/api/sessions/${SESSION}/submit`,
			body: { actionId: "act-err", pick: "b", comments: {}, note: "" },
		});
		assert.equal(ans.kind, "answer");
		assert.equal(ans.status, 400);
		const text = JSON.stringify(ans.body);
		assert.match(text, /<secret>/);
		for (const secret of [SECRET, ...TOKENS]) {
			assert.ok(!text.includes(secret), "no Walkr secret or token in error answer");
		}
	});

	it("delivers a POST containing half an emoji (lone UTF-16 surrogate) to Walkr once", async () => {
		const halfEmoji = `${"x".repeat(199)}\u{1F600} rest`.slice(0, 200);
		const ans = await pass({
			method: "POST",
			path: `/_walkr/compare/api/sessions/${SESSION}/submit`,
			body: { actionId: "act-surrogate", pick: "b", comments: {}, note: halfEmoji },
		});
		assert.equal(ans.kind, "answer");
		assert.equal(ans.status, 200);
		const body = ans.body as { readonly result?: { readonly result?: { readonly note?: string } } };
		assert.equal(body.result?.result?.note, halfEmoji);
		assert.equal((await servr.writes()).length, 1);
	});
});

describe("Walkr bundled page frame route", () => {
	const base = () => `http://127.0.0.1:${server.port}${WALKR_PAGE_PATH}/${WALKR_DIGEST}`;

	it("serves the document only to iframes with the exact policy and no data-compare or secrets", async () => {
		assert.equal((await fetch(`${base()}/`, { headers: IN_TAB })).status, 403);
		assert.equal((await fetch(`${base()}/`)).status, 403);
		assert.equal(
			(await fetch(`http://127.0.0.1:${server.port}${WALKR_PAGE_PATH}/0000000000000000/`, { headers: IN_FRAME }))
				.status,
			404,
		);

		const res = await fetch(`${base()}/`, { headers: IN_FRAME });
		assert.equal(res.status, 200);
		const own = `http://127.0.0.1:${server.port}${WALKR_PAGE_PATH}/${WALKR_DIGEST}/`;
		const csp = (res.headers.get("content-security-policy") ?? "").split("; ");
		assert.ok(csp.includes("default-src 'none'"));
		assert.ok(csp.includes(`script-src ${own}`));
		assert.ok(csp.includes(`style-src ${own} 'unsafe-inline'`));
		assert.ok(csp.includes("img-src data:"));
		assert.ok(csp.includes("font-src data:"));
		assert.ok(csp.includes("connect-src 'none'"));
		assert.ok(csp.includes("frame-src 'none'"));
		assert.ok(csp.includes("base-uri 'none'"));
		assert.ok(csp.includes("form-action 'none'"));
		assert.ok(csp.includes("frame-ancestors 'self'"));
		assert.equal(res.headers.get("x-frame-options"), "SAMEORIGIN");
		const html = await res.text();
		assert.ok(!html.includes("data-compare"), "no self-booting data-compare attribute");
		assert.ok(html.includes('src="app.js"'));
		assert.ok(html.includes('href="app.css"'));
		for (const secret of [SECRET, ...TOKENS]) assert.ok(!html.includes(secret));
	});

	it("serves immutable assets only for known names under the active digest", async () => {
		const res = await fetch(`${base()}/app.js`);
		assert.equal(res.status, 200);
		assert.ok((res.headers.get("content-type") ?? "").startsWith("text/javascript"));
		assert.equal(res.headers.get("cache-control"), "public, max-age=31536000, immutable");
		assert.ok((await res.text()).length > 0);
		assert.equal((await fetch(`${base()}/missing.js`)).status, 404);
		assert.equal((await fetch(`${base()}/toString`)).status, 404);
		assert.equal(
			(await fetch(`http://127.0.0.1:${server.port}${WALKR_PAGE_PATH}/0000000000000000/app.js`)).status,
			404,
		);
	});
});
