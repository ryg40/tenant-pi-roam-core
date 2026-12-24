// The server side against stand-ins of hc and of the helper: owners only, one run for one start, and no start of
// something else than the preview showed.

import assert from "node:assert/strict";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, it } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, isChordError, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { ids, owner, person, testPlugin, testServer } from "@earendil-works/pi-roam/v1/testing";
import { isLeftOut } from "../harnesses.ts";
import { HcNext, HcRoles, type RoleSet, type Run } from "../own.ts";
import { changesIn, installHelper, StandInCore, startsIn } from "./stand-ins.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

const SET: RoleSet = {
	coordinator: { model: "table/pi/luna", level: "high" },
	researcher: null,
	worker: null,
	reviewers: [],
};

let home: string;
let runs: string;
let core: StandInCore;
let host: Awaited<ReturnType<typeof testPlugin>>;
let boss: PiRoamPrincipal;
const names = ["HC_SOCKET", "PATH", "HOME", "STAND_IN_RUNS"] as const;
const before = names.map((name) => [name, process.env[name]] as const);

beforeEach(async () => {
	home = await mkdtemp(join(tmpdir(), "hc-roles-"));
	runs = join(home, "runs");
	core = new StandInCore();
	// The plugin finds the stand-ins only: no real helper is on this path or in this home.
	process.env.HC_SOCKET = join(home, "core.sock");
	process.env.PATH = join(home, "bin");
	process.env.HOME = home;
	process.env.STAND_IN_RUNS = runs;
	await installHelper(join(home, "bin"), runs);
	await core.listen(process.env.HC_SOCKET);
	host = await testPlugin(ROOT, { kind: "server" }, context);
	boss = await owner(host, context);
});

afterEach(async () => {
	await host.close(context);
	await core.close();
	// A helper that still runs writes down its run in this folder while it is removed.
	await rm(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
	for (const [name, value] of before) {
		if (value === undefined) delete process.env[name];
		else process.env[name] = value;
	}
});

type RootContext = Parameters<Parameters<typeof host.host.root>[0]>[0];
const held = (ctx: RootContext) => ctx.get(HcRoles, {});
type Roles = Awaited<ReturnType<typeof held>>;

/** Runs `work` with the plugin's object as `principal` gets it. */
const as = <T>(principal: PiRoamPrincipal, work: (roles: Roles, ctx: RootContext) => Promise<T>) =>
	host.host.root(async (ctx) => work(await held(ctx), ctx), context, { principal });

/** What a start would do with the set that is kept now. */
const preview = async (ctx: RootContext) => (await ctx.get(HcNext, { space: "sp1" })).again(ctx);

/** Keeps `SET` for the space and answers the id of its preview. */
async function previewed(roles: Roles, ctx: RootContext): Promise<string> {
	assert.equal(await roles.save({ space: "sp1", revision: 0, roles: SET }, ctx), "saved");
	const answer = await preview(ctx);
	assert.equal(answer.kind, "ready", JSON.stringify(answer));
	return answer.kind === "ready" ? answer.preview.id : "";
}

/** The start of the space, once it ended. */
async function ended(roles: Roles): Promise<Run | undefined> {
	for (let left = 100; left > 0; left--) {
		const run = roles.runs.value?.[0];
		if (run !== undefined && run.state !== "running") return run;
		await delay(50);
	}
	return undefined;
}

describe("who may read and start", () => {
	it("is an owner, and not another person or a session's agent", async () => {
		const id = await as(boss, previewed);
		const others: PiRoamPrincipal[] = [
			await person(host, { name: "Leo" }, context),
			{ kind: "worker", session: ids.session("s1") },
		];
		const forbidden = (error: unknown) => isChordError(error) && error.code === "forbidden";
		for (const principal of others) {
			await assert.rejects(
				as(principal, async (roles) => roles.sets.value),
				forbidden,
			);
			await assert.rejects(
				as(principal, (_roles, ctx) => preview(ctx)),
				forbidden,
			);
			await assert.rejects(
				as(principal, (roles, ctx) => roles.start({ preview: id }, ctx)),
				forbidden,
			);
		}
		assert.deepEqual(await startsIn(runs), []);
	});
});

describe("a start that is sent twice", () => {
	it("runs the helper one time, at once and after its end; a preview that the Pi does not know runs nothing", async () => {
		const last = await as(boss, async (roles, ctx) => {
			const id = await previewed(roles, ctx);
			const both = await Promise.all([roles.start({ preview: id }, ctx), roles.start({ preview: id }, ctx)]);
			assert.deepEqual(both, [{ kind: "running" }, { kind: "running" }]);
			const run = await ended(roles);
			assert.equal(run?.state, "done");
			assert.deepEqual(run?.started, [{ role: "coordinator", terminal: "t1", problem: "", unasked: false }]);
			assert.deepEqual(await roles.start({ preview: id }, ctx), { kind: "running" });
			return id;
		});
		await host.close(context);
		host = await testPlugin(ROOT, { kind: "server" }, context);
		boss = await owner(host, context);
		await as(boss, (roles, ctx) => roles.start({ preview: last }, ctx));
		assert.equal((await startsIn(runs)).length, 1);
	});
});

describe("a handoff or a message from two pages", () => {
	const next = { model: "table/pi/luna", level: "low" as const };
	for (const [what, roles] of [
		["handoff", { ...SET, coordinator: next }],
		["message", { ...SET, coordinator: null, worker: next }],
	] as const)
		it(`goes out one time: the ${what}`, async () => {
			const labels = { "herdr.space": "sp1", "skill.role": "coordinator" };
			core.terminals = [{ ...core.terminals[0], address: "t5", status: { app: "agent" }, labels }];
			await as(boss, async (held, ctx) => {
				await held.save({ space: "sp1", revision: 0, roles }, ctx);
				const [first, second, third] = [await preview(ctx), await preview(ctx), await preview(ctx)];
				assert.ok(
					first.kind === "ready" && second.kind === "ready" && third.kind === "ready",
					JSON.stringify([first, second, third]),
				);
				assert.equal(new Set([first, second, third].map(({ preview }) => preview.id)).size, 3);
				for (const { preview } of [first, second, third])
					assert.equal((what === "handoff" ? preview.handoff : preview.notice[0])?.terminal, "t5");
				assert.deepEqual(await held.start({ preview: first.preview.id }, ctx), { kind: "running" });
				assert.equal((await ended(held))?.state, "done");
				let answer = await held.start({ preview: second.preview.id }, ctx);
				// The end of a run shows a moment before its machine is free, and a preview keeps its first answer.
				if (answer.kind === "refused" && answer.why === "busy")
					answer = await held.start({ preview: third.preview.id }, ctx);
				assert.deepEqual(answer, { kind: "refused", why: "used", detail: "" });
			});
			assert.equal((await startsIn(runs)).length, 1);
		});
});

describe("a change of the active account that is sent twice", () => {
	it("runs the helper one time, and not when the account is another one than the question named", async () => {
		await as(boss, async (roles, ctx) => {
			const change = { machine: "", family: "codex", from: "1", to: "2" };
			const [first, late] = [await roles.askAccount(change, ctx), await roles.askAccount(change, ctx)];
			const both = [first, first].map((question) => roles.changeAccount({ question }, ctx));
			assert.deepEqual(await Promise.all(both), [{ kind: "done" }, { kind: "done" }]);
			assert.deepEqual(await roles.changeAccount({ question: late }, ctx), {
				kind: "refused",
				why: "account",
				detail: "",
			});
		});
		assert.deepEqual(await changesIn(runs), [["--active", "codex", "2"]]);
	});
});

describe("a start of something else than the preview showed", () => {
	it("is refused when the set changed", async () => {
		const answer = await as(boss, async (roles, ctx) => {
			const id = await previewed(roles, ctx);
			const other = { ...SET, coordinator: { model: "table/pi/luna", level: "low" as const } };
			await roles.save({ space: "sp1", revision: 1, roles: other }, ctx);
			return await roles.start({ preview: id }, ctx);
		});
		assert.deepEqual(answer, { kind: "refused", why: "set", detail: "" });
		assert.deepEqual(await startsIn(runs), []);
	});

	it("is refused when another terminal has the address now", async () => {
		const answer = await as(boss, async (roles, ctx) => {
			const id = await previewed(roles, ctx);
			core.terminals = core.terminals.map((terminal) => ({ ...terminal, created_ms: 2 }));
			return await roles.start({ preview: id }, ctx);
		});
		assert.deepEqual(answer, { kind: "refused", why: "space", detail: "" });
		assert.deepEqual(await startsIn(runs), []);
	});

	it("is refused when the coordinator that gets the message is another one now", async () => {
		const coordinator = { ...core.terminals[0], address: "t5", status: { app: "agent" } };
		const labelled = { ...coordinator, labels: { "herdr.space": "sp1", "skill.role": "coordinator" } };
		core.terminals = [labelled];
		const roles = { ...SET, coordinator: null, worker: SET.coordinator };
		const answer = await as(boss, async (held, ctx) => {
			await held.save({ space: "sp1", revision: 0, roles }, ctx);
			const asked = await preview(ctx);
			assert.ok(asked.kind === "ready", JSON.stringify(asked));
			assert.deepEqual(
				asked.preview.notice.map(({ role, terminal, model }) => [role, terminal, model]),
				[["worker", "t5", "luna"]],
			);
			core.terminals = [{ ...labelled, address: "t6", created_ms: 2 }];
			return await held.start({ preview: asked.preview.id }, ctx);
		});
		assert.deepEqual(answer, { kind: "refused", why: "space", detail: "" });
		assert.deepEqual(await startsIn(runs), []);
	});
});

// Only the core edition leaves a harness out, so this runs where `check.sh` runs in the tree of the core.
describe("a kept set with a model of a harness that this edition leaves out", { skip: !isLeftOut("other") }, () => {
	it("starts nothing with that model", async () => {
		const plugin = join(home, "plugin");
		await cp(ROOT, plugin, { recursive: true, filter: (path) => !path.includes("node_modules") });
		const server = await testServer({ plugins: [plugin] }, context);
		try {
			const principal = await owner(server, context);
			await server.host.root(
				async (ctx) => {
					const roles = await held(ctx);
					const worker = { model: "table/pi/opus", level: null };
					await roles.save({ space: "sp1", revision: 0, roles: { ...SET, worker } }, ctx);
					// No call of this edition takes the label that a full edition kept.
					const store = new DatabaseSync(join(server.dataDir, "server", "store.sqlite"), { timeout: 5_000 });
					const { changes } = store
						.prepare(
							`update "tenant.hc-roles.store:tenant.hc-roles.sets" set roles = replace(roles, 'table/pi/opus', 'table/other/opus')`,
						)
						.run();
					store.close();
					assert.equal(changes, 1);
					const asked = await preview(ctx);
					assert.ok(asked.kind === "ready", JSON.stringify(asked));
					assert.deepEqual(await roles.start({ preview: asked.preview.id }, ctx), { kind: "running" });
					assert.equal((await ended(roles))?.state, "done");
				},
				context,
				{ principal },
			);
		} finally {
			await server.close(context);
		}
		const starts = await startsIn(runs);
		assert.equal(starts.length, 1);
		assert.ok(!JSON.stringify(starts).includes("other"), JSON.stringify(starts));
	});
});
