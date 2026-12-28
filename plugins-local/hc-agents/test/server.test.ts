// The list on the server, against a stand-in core: owners only, live, and nothing old as current after a lost link or
// a lost machine. The calls for a sound or a notice: only for what is news.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { setTimeout } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, isChordError, type PiRoamPrincipal, until } from "@earendil-works/pi-roam/v1";
import { ids, owner, person, testPlugin, within } from "@earendil-works/pi-roam/v1/testing";
import { WAIT_MS } from "../calls.ts";
import { type Call, HcAgents, type Overview } from "../own.ts";
import { standInCore } from "./stand-in-core.ts";

const record = (address: string, state: string, labels: object = {}) => ({
	address,
	state: "live",
	status: { app: "pi", state },
	turn: 1,
	labels,
	title: address,
	cwd: "/work",
	status_ms: 1000,
});

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let folder: string;
let core: Awaited<ReturnType<typeof standInCore>>;
let host: Awaited<ReturnType<typeof testPlugin>>;
const before = process.env.HC_SOCKET;

beforeEach(async () => {
	folder = await mkdtemp(join(tmpdir(), "hc-agents-"));
	// The plugin looks for the core here: never a real one.
	process.env.HC_SOCKET = join(folder, "core.sock");
	core = await standInCore(process.env.HC_SOCKET);
	core.terminals = [record("t1", "working"), record("far/t1", "working")];
	core.machines = [{ name: "far", state: "connected" }];
	host = await testPlugin(ROOT, { kind: "server" }, context);
});

afterEach(async () => {
	await host.close(context);
	await core.stop();
	await rm(folder, { recursive: true, force: true });
	if (before === undefined) delete process.env.HC_SOCKET;
	else process.env.HC_SOCKET = before;
});

/** Runs `body` with the list, held as `principal`. */
const holding = <T>(
	principal: PiRoamPrincipal,
	body: (next: (what: string, test: (now: Overview) => boolean) => Promise<Overview>) => Promise<T>,
) =>
	host.host.root(
		async (ctx) => {
			const { overview } = await ctx.get(HcAgents, {});
			return await body((what, test) => until(overview, test, within(what, ctx)));
		},
		context,
		{ principal },
	);

/** The groups of the agents by address, while the list is live. */
const groups = (now: Overview) =>
	now.kind === "live" ? Object.fromEntries(now.agents.map(({ address, group }) => [address, group])) : undefined;

describe("who may read the list", () => {
	it("is an owner, and not another person or a session's agent", async () => {
		await holding(await owner(host, context), (next) => next("the list", (now) => now.kind === "live"));
		const others: PiRoamPrincipal[] = [
			await person(host, { name: "Leo" }, context),
			{ kind: "worker", session: ids.session("s1") },
		];
		for (const principal of others)
			await assert.rejects(
				holding(principal, async () => {}),
				(error) => isChordError(error) && error.code === "forbidden",
			);
	});
});

describe("the list", () => {
	it("follows the events: work that ends is done until the label says that it was seen", async () => {
		await holding(await owner(host, context), async (next) => {
			await next("t1 at work", (now) => groups(now)?.t1 === "working");
			core.event("t1", "status", { status: { app: "pi", state: "idle" } });
			await next("t1 done", (now) => groups(now)?.t1 === "done");
			core.event("t1", "labels", { labels: { "herdr.seen": "1" } });
			await next("t1 idle", (now) => groups(now)?.t1 === "idle");
			core.event("t1", "turn", { turn: 2 });
			await next("t1 done again", (now) => groups(now)?.t1 === "done");
		});
	});

	it("takes a look at an ended turn for all windows, and not one at a turn that is not the last", async () => {
		const who = await owner(host, context);
		await holding(who, async (next) => {
			const looked = (turn: number) =>
				host.host.root(
					async (ctx) => await (await ctx.get(HcAgents, {})).looked({ address: "t1", turn }, ctx),
					context,
					{ principal: who },
				);
			await next("t1 at work", (now) => groups(now)?.t1 === "working");
			core.event("t1", "status", { status: { app: "pi", state: "idle" } });
			core.event("t1", "turn", { turn: 2 });
			await next("t1 done", (now) => groups(now)?.t1 === "done");
			await looked(1);
			assert.deepEqual(core.labeled, []);
			await looked(2);
			await next("t1 idle", (now) => groups(now)?.t1 === "idle");
			// "Mark unread" of another window.
			core.event("t1", "labels", { labels: { "herdr.seen": "1" } });
			await next("t1 done again", (now) => groups(now)?.t1 === "done");
			assert.deepEqual(core.labeled, [{ terminal: "t1", labels: { "herdr.seen": "2" } }]);
		});
	});

	it("drops every agent when the link is lost, and comes back with a new link", async () => {
		await holding(await owner(host, context), async (next) => {
			await next("the list", (now) => now.kind === "live");
			await core.stop();
			await next("the lost link", (now) => now.kind === "lost" && now.why === "no-core");
			core = await standInCore(process.env.HC_SOCKET!);
			core.terminals = [record("t1", "blocked")];
			const now = await next("the list again", (now) => now.kind === "live");
			assert.deepEqual(groups(now), { t1: "needs-you" });
		});
	});

	it("shows no agent of a machine that went away, and reads them again before it shows them", async () => {
		await holding(await owner(host, context), async (next) => {
			await next("both", (now) => groups(now)?.["far/t1"] === "working");
			core.machines = [{ name: "far", state: "unreachable" }];
			const away = await next("far away", (now) => now.kind === "live" && now.machines[0]?.state === "unreachable");
			assert.deepEqual(groups(away), { t1: "working" });
			core.terminals = [record("t1", "working"), record("far/t1", "blocked")];
			core.machines = [{ name: "far", state: "connected" }];
			const back = await next("far back", (now) => groups(now)?.["far/t1"] !== undefined);
			assert.equal(groups(back)?.["far/t1"], "needs-you", "never its old status");
		});
	});

	it("keeps an unseen end on a machine that is away when the local core starts again", async () => {
		await holding(await owner(host, context), async (next) => {
			await next("far at work", (now) => groups(now)?.["far/t1"] === "working");
			core.event("far/t1", "status", { status: { app: "pi", state: "idle" } });
			await next("far done", (now) => groups(now)?.["far/t1"] === "done");
			await core.stop();
			await next("the lost link", (now) => now.kind === "lost");
			core = await standInCore(process.env.HC_SOCKET!);
			core.machines = [{ name: "far", state: "connecting" }];
			await next("the list without far", (now) => now.kind === "live");
			core.terminals = [record("far/t1", "idle")];
			core.machines = [{ name: "far", state: "connected" }];
			const back = await next("far back", (now) => groups(now)?.["far/t1"] !== undefined);
			assert.equal(groups(back)?.["far/t1"], "done");
		});
	});

	it("knows a sub-agent by a parent that has the host name of its machine", async () => {
		await holding(await owner(host, context), async (next) => {
			await next("the parent", (now) => groups(now)?.["far/t1"] === "working");
			core.machines = [{ name: "far", host: "far-host", state: "connected" }];
			const child = { ...record("far/t2", "idle", { "herdr.seen": "0" }), parent: "far-host/t1" };
			core.event("far/t2", "created", child);
			await next("far/t2 idle, not done", (now) => groups(now)?.["far/t2"] === "idle");
		});
	});
});

describe("Commandr", () => {
	it("is the coordinator in the space of that name, on any machine, by the label where or else by the folder", async () => {
		await core.stop();
		core = await standInCore(process.env.HC_SOCKET!);
		core.machines = [{ name: "far", state: "connected" }];
		const lead = { "skill.role": "coordinator", "herdr.space": "sp1" };
		const home = { cwd: "/git/commandr" };
		core.terminals = [
			{ ...record("t1", "idle", lead), ...home },
			record("far/t1", "idle", { ...lead, where: "\u{1F6F0}\uFE0F Commandr / main" }),
			{ ...record("t2", "idle", { ...lead, "skill.role": "worker" }), ...home },
			{ ...record("t3", "idle", { "skill.role": "coordinator" }), ...home },
			{ ...record("t4", "idle", { ...lead, where: "api / main" }), ...home },
		];
		await holding(await owner(host, context), async (next) => {
			const now = await next("the list", (now) => groups(now)?.t4 !== undefined);
			const found = now.kind === "live" ? now.agents.filter(({ commandr }) => commandr) : [];
			assert.deepEqual(found.map(({ address }) => address).sort(), ["far/t1", "t1"]);
		});
	});
});

describe("the calls", () => {
	const loud = { "herdr.space": "sp1" };

	it("come for news only: not for the first list, a new link, a helper or an agent that goes on at once", async () => {
		await core.stop();
		core = await standInCore(process.env.HC_SOCKET!);
		core.terminals = [
			record("t1", "blocked", loud),
			record("t2", "working", loud),
			record("t3", "working", loud),
			{ ...record("t4", "working", loud), parent: "t2" },
		];
		const heard = await host.host.root(
			async (ctx) => {
				const { overview, called } = await ctx.get(HcAgents, {});
				const calls: Pick<Call, "address" | "turn" | "why">[] = [];
				await called.on(({ value: { address, turn, why } }) => void calls.push({ address, turn, why }), ctx);
				const list = (what: string, test: (now: Overview) => boolean) => until(overview, test, within(what, ctx));
				const stops = (address: string, state: string) => {
					core.event(address, "status", { status: { app: "pi", state } });
					core.event(address, "turn", { turn: 2 });
				};
				await list("the first list", (now) => groups(now)?.t4 === "working");
				stops("t2", "blocked");
				stops("t3", "idle");
				stops("t4", "blocked");
				await list("t3 done", (now) => groups(now)?.t3 === "done");
				core.event("t3", "status", { status: { app: "pi", state: "working" } });
				await setTimeout(WAIT_MS + 1_000);
				const first = [...calls];

				await core.stop();
				await list("the lost link", (now) => now.kind === "lost");
				core = await standInCore(process.env.HC_SOCKET!);
				core.terminals = [record("t2", "blocked", loud), { ...record("t3", "blocked", loud), turn: 3 }];
				await list("the new link", (now) => groups(now)?.t3 === "needs-you");
				await setTimeout(WAIT_MS + 1_000);
				return { first, all: calls };
			},
			context,
			{ principal: await owner(host, context) },
		);
		// Not in there: an error in `root` ends the test only at its time limit.
		const news = [{ address: "t2", turn: 2, why: "needs-you" }];
		assert.deepEqual(heard, { first: news, all: news });
	});
});
