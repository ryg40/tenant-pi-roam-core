// Server-side admission and Travelr schema/paging checks against a stand-in servr.
// Walkr's `pass` bridge, secrets, size limits, protocol check, and iframe route are tested in `walkr-pass.test.ts`.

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
	until,
} from "@earendil-works/pi-roam/v1";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { ids, owner, person, type TestServer, testServer, within } from "@earendil-works/pi-roam/v1/testing";
import { TravelrOverview } from "../travelr-own.ts";
import { WalkrBridge, WalkrWaiting } from "../walkr-own.ts";
import { SESSION, standInServr } from "./stand-in-servr.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let folder: string;
let servr: Awaited<ReturnType<typeof standInServr>>;
let server: TestServer;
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

const asOwner = <T>(body: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
	server.host.root(body, context, { principal: me });

describe("who may read and answer", () => {
	it("gives another person and a session's agent no object", async () => {
		const holds = [
			(ctx: Ctx<PiRoamPrincipal>) => ctx.get(TravelrOverview, {}),
			(ctx: Ctx<PiRoamPrincipal>) => ctx.get(WalkrBridge, {}),
			(ctx: Ctx<PiRoamPrincipal>) => ctx.get(WalkrWaiting, {}),
		];
		for (const principal of [leo, { kind: "worker", session: ids.session("s1") } as const])
			for (const hold of holds)
				await assert.rejects(
					server.host.root(async (ctx) => void (await hold(ctx)), context, { principal }),
					(error) => isChordError(error) && error.code === "forbidden",
				);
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

	const travelrFixture = (sessions: readonly Record<string, unknown>[]) => {
		const issue = {
			number: 7,
			title: "Demo issue",
			state: "open",
			labels: ["bug"],
			updatedAt: "2026-01-09T00:00:00Z",
			comments: 1,
			href: "/travelr/secret",
			repo: "demo-repo",
			stale: null,
			proposedLink: false,
			unknownIssueField: "ignored",
		};
		const repoHead = {
			name: "demo-repo",
			hosts: ["box-a"],
			lastSessionAt: String(sessions[0]?.endedAt ?? ""),
			isFailed: false,
			isQuiet: false,
			workstreamCount: 0,
			issueCount: 1,
			staleCount: 0,
			unsortedIssueCount: 1,
			nextStep: "unknown",
			unknownRepoField: "ignored",
		};
		return {
			schemaVersion: 3,
			generatedAt: "2026-01-10T12:00:00Z",
			sessions,
			initiatives: [
				{
					initiative: {
						id: "init-a",
						name: "Init A",
						goal: "Ship it",
						color: "teal",
						isUnsorted: false,
						stateWord: "moving",
						stages: [{ stage: "in progress", count: 1, extra: 0 }],
						total: 1,
						activeTotal: 1,
						landed: 0,
						issueTotal: 1,
						staleTotal: 0,
						dimTotal: 0,
						repos: ["demo-repo"],
						latest: null,
						unknownInitField: "ignored",
					},
					workstreams: [],
				},
			],
			repos: [
				{
					repo: repoHead,
					latestSession: sessions[0] ?? null,
					workstreams: [],
					unsortedIssues: [issue],
					issuesRead: {
						state: "ok",
						readAt: "2026-01-10T11:55:00Z",
						error: "/internal/error",
						errorAt: "2026-01-10T11:54:00Z",
					},
				},
			],
			stale: { staleIssueDays: 14, totalIssues: 1, counts: { merged: 0, inactive: 0, drift: 0 }, items: [] },
			proposals: { staleIssueCount: 0, items: [] },
		};
	};

	const sampleSessions = (count: number) =>
		Array.from({ length: count }, (_, i) => ({
			sessionKey: `s-${String(i).padStart(2, "0")}`,
			endedAt: new Date(Date.UTC(2026, 0, 10, 12, 0) - i * 60_000).toISOString().replace(".000Z", "Z"),
			repo: "demo-repo",
			host: "box-a",
			outcome: `Outcome ${i}`,
			state: i === 2 ? "update failed" : "ok",
			source:
				i === 0
					? { kind: "commit", label: "abc", href: "/relative/servr/path", extraSource: 1 }
					: { kind: "commit", label: "def", href: "https://git.example.invalid/demo/commit/def" },
			unknownSessionField: "ignored",
		}));

	it("strips a path in a link, keeps an https link, and ignores unknown or undisplayed fields", async () => {
		await servr.travelr(travelrFixture(sampleSessions(3)));
		await asOwner(async (ctx) => {
			const travelr = await ctx.get(TravelrOverview, {});
			await travelr.refresh(ctx);
			const firstView = travelr.overview.value;
			assert.ok(firstView !== null, `expected overview, got read=${JSON.stringify(travelr.read.value)}`);
			assert.equal(firstView.summary.sessions[0]?.source?.href, "");
			assert.equal(firstView.summary.sessions[1]?.source?.href, "https://git.example.invalid/demo/commit/def");

			const card = await travelr.repo("demo-repo", ctx);
			assert.ok(card !== null);
			assert.equal(card.unsortedIssues[0]?.href, "");
			assert.equal(Object.hasOwn(card.issuesRead, "error"), false);
			assert.equal(Object.hasOwn(card.issuesRead, "errorAt"), false);
			assert.equal(await travelr.repo("missing-repo", ctx), null);
			assert.equal((await travelr.initiative("init-a", ctx))?.initiative.name, "Init A");
			assert.equal(await travelr.initiative("missing-init", ctx), null);
		});
	});

	it("pages sessions after the last row and refuses a bad cursor", async () => {
		const sessions = sampleSessions(12);
		await servr.travelr(travelrFixture(sessions));
		await asOwner(async (ctx) => {
			const travelr = await ctx.get(TravelrOverview, {});
			await travelr.refresh(ctx);
			const summary = travelr.overview.value?.summary;
			assert.ok(summary !== undefined && summary.sessionsNext !== null);

			const page1 = await travelr.sessions(summary.sessionsNext, ctx);
			assert.ok(page1 !== null);
			assert.deepEqual(
				[...summary.sessions, ...page1.items].map((row) => row.sessionKey),
				sessions.map((row) => row.sessionKey),
			);
			assert.equal(page1.next, null);

			const midCursor = Buffer.from(JSON.stringify([sessions[4]?.endedAt ?? "", "s-04-gone"]), "utf8").toString(
				"base64url",
			);
			const afterMid = await travelr.sessions(midCursor, ctx);
			assert.deepEqual(
				afterMid?.items.map((row) => row.sessionKey),
				sessions.slice(4).map((row) => row.sessionKey),
			);

			const olderCursor = Buffer.from(JSON.stringify(["2020-01-01T00:00:00Z", "gone"]), "utf8").toString(
				"base64url",
			);
			assert.deepEqual(await travelr.sessions(olderCursor, ctx), { items: [], next: null });

			for (const bad of ["not-a-valid-cursor!", "WyJhIiwiYiJdA"]) {
				await assert.rejects(
					() => travelr.sessions(bad, ctx),
					(error) => isChordError(error) && error.code === "invalid",
				);
			}
		});
	});

	it("keeps the old overview when a later read fails", async () => {
		await servr.travelr(travelrFixture(sampleSessions(3)));
		await asOwner(async (ctx) => {
			const travelr = await ctx.get(TravelrOverview, {});
			await travelr.refresh(ctx);
			const before = travelr.overview.value;
			assert.ok(before !== null);

			await servr.travelr({ schemaVersion: 4 });
			await travelr.refresh(ctx);
			assert.ok(travelr.read.value.kind === "read" && travelr.read.value.failure?.why === "bad-data");
			assert.deepEqual(travelr.overview.value, before);
		});
	});
});

describe("Walkr waiting arrivals", () => {
	it("emits none on the first full read, after an omission or restore, after a failed read, or when a machine returns, and emits new or re-waiting sessions", async () => {
		const archivedId = "20260102T030400Z-111111111111";
		const secondId = "20260102T030500Z-222222222222";
		const outageId = "20260102T030600Z-333333333333";
		const afterId = "20260102T030700Z-444444444444";
		const returnId = "20260102T030800Z-555555555555";
		await servr.archiveWaiting(archivedId, "Earlier archived", "alpha");

		await asOwner(async (ctx) => {
			const waiting = await ctx.get(WalkrWaiting, {});
			const bridge = await ctx.get(WalkrBridge, {});
			// Trigger rereads the same way the page does: a successful non-`/seen` Walkr POST.
			const triggerReread = () =>
				bridge.pass({ method: "POST", path: `/_walkr/compare/api/sessions/${SESSION}/archive`, body: {} }, ctx);

			await until(waiting.arrivals, ({ seq }) => seq > 0, within("first full read", ctx));
			assert.equal(waiting.count.value, 1);
			assert.equal(waiting.failed.value, false);
			assert.deepEqual(waiting.arrivals.value.items, []);
			const seq1 = waiting.arrivals.value.seq;

			// A new waiting session on the next full read emits one arrival.
			await servr.addWaiting(secondId, "Second choice", "beta", "feedback");
			await triggerReread();
			await until(waiting.arrivals, ({ seq }) => seq > seq1, within("new waiting arrival", ctx));
			assert.equal(waiting.count.value, 2);
			assert.deepEqual(waiting.arrivals.value.items, [{ id: secondId, title: "Second choice", repo: "beta" }]);
			const seq2 = waiting.arrivals.value.seq;

			// A session that was answered (not waiting) and later waits again emits an arrival again.
			await servr.answerWaiting(secondId, "Second choice", "beta", "feedback");
			await triggerReread();
			await until(waiting.count, (count) => count === 1, within("answered session read", ctx));
			await servr.addWaiting(secondId, "Second choice", "beta", "feedback");
			await triggerReread();
			await until(waiting.arrivals, ({ seq }) => seq > seq2, within("re-waiting arrival", ctx));
			assert.equal(waiting.count.value, 2);
			assert.deepEqual(waiting.arrivals.value.items, [{ id: secondId, title: "Second choice", repo: "beta" }]);
			const seq3 = waiting.arrivals.value.seq;

			// A transiently omitted known session and a restored archived session emit no arrival.
			await servr.removeWaiting(SESSION);
			await triggerReread();
			await until(waiting.count, (count) => count === 1, within("omitted session read", ctx));
			await servr.addWaiting(SESSION, "Three ways", "demo-repo");
			await servr.restoreArchived(archivedId);
			await triggerReread();
			await until(waiting.count, (count) => count === 3, within("restored and returned read", ctx));
			assert.equal(waiting.arrivals.value.seq, seq3);

			// A failed read resets the baseline so the next full read gives no arrival.
			await servr.failCount(true);
			await triggerReread();
			await until(waiting.arrivals, ({ seq }) => seq === 0, within("failed read reset", ctx));
			assert.equal(waiting.failed.value, true);

			await servr.addWaiting(outageId, "During outage", "gamma");
			await servr.failCount(false);
			await triggerReread();
			await until(waiting.arrivals, ({ seq }) => seq > 0, within("first full read after failure", ctx));
			assert.equal(waiting.failed.value, false);
			assert.equal(waiting.count.value, 4);
			assert.deepEqual(waiting.arrivals.value.items, []);
			const seq4 = waiting.arrivals.value.seq;

			// A new waiting session after recovery emits one arrival.
			await servr.addWaiting(afterId, "After recovery", "delta");
			await triggerReread();
			await until(waiting.arrivals, ({ seq }) => seq > seq4, within("post-recovery arrival", ctx));
			assert.deepEqual(waiting.arrivals.value.items, [{ id: afterId, title: "After recovery", repo: "delta" }]);
			const seq5 = waiting.arrivals.value.seq;

			// Switching away from a machine clears its baseline; returning makes its next full read a first one again.
			await servr.setRemote("other.invalid");
			await triggerReread();
			await until(waiting.arrivals, ({ seq }) => seq > seq5, within("other machine baseline", ctx));
			assert.deepEqual(waiting.arrivals.value.items, []);
			await servr.setRemote("store.invalid");
			await servr.addWaiting(returnId, "While away", "epsilon");
			await triggerReread();
			await until(waiting.count, (count) => count === 6, within("returned machine baseline", ctx));
			assert.deepEqual(waiting.arrivals.value.items, []);
		});
	});
});
