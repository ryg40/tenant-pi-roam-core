// The start of hc for owners, with a stand-in for the program `hc` on a `PATH` of its own: it notes each run and its
// environment, and the test listens as the core in its place. Never the real one.
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, isChordError, type PiRoamPrincipal, until } from "@earendil-works/pi-roam/v1";
import { ids, owner, person, testPlugin, within } from "@earendil-works/pi-roam/v1/testing";
import { type CoreState, HcCore, HcWindow, type StartBy } from "../own.ts";
import { standInCore } from "./stand-in-core.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let folder: string;
let core: Awaited<ReturnType<typeof standInCore>> | undefined;
let host: Awaited<ReturnType<typeof testPlugin>>;
const { HC_SOCKET, PATH, PI_ROAM_FAMILY, SECRET_KEY } = process.env;
const before = { HC_SOCKET, PATH, PI_ROAM_FAMILY, SECRET_KEY };

beforeEach(async () => {
	folder = await mkdtemp(join(tmpdir(), "hc-window-start-"));
	Object.assign(process.env, {
		HC_SOCKET: join(folder, "core.sock"),
		PATH: `${folder}:/usr/bin:/bin`,
		PI_ROAM_FAMILY: "core",
		SECRET_KEY: "secret",
	});
	host = await testPlugin(ROOT, { kind: "server" }, context);
});

afterEach(async () => {
	await host.close(context);
	await core?.stop();
	core = undefined;
	await rm(folder, { recursive: true, force: true });
	for (const [name, value] of Object.entries(before)) {
		if (value === undefined) delete process.env[name];
		else process.env[name] = value;
	}
});

/** Puts an `hc` there that ends with `code` when the file `go` is there. */
async function putHc(code = 0) {
	const script = `#!/bin/sh
echo "$*" >>'${folder}/runs'
env >'${folder}/env'
until [ -e '${folder}/go' ]; do sleep 0.05; done
echo 'no room' >&2
exit ${code}
`;
	await writeFile(join(folder, "hc"), script, { mode: 0o755 });
}

const go = () => writeFile(join(folder, "go"), "");
const runs = async () => (await readFile(join(folder, "runs"), "utf8").catch(() => "")).split("\n").filter(Boolean);

/** Asks for a start as `principal`, once hc is known to be away. */
const start = (principal: PiRoamPrincipal, by: StartBy) =>
	host.host.root(
		async (ctx) => {
			const object = await ctx.get(HcCore, {});
			await until(object.core, ({ kind }) => kind !== "unknown", within("looked", ctx));
			await object.start({ by }, ctx);
		},
		context,
		{ principal },
	);

/** Waits for a state of the start. */
const state = (principal: PiRoamPrincipal, kind: CoreState["kind"]) =>
	host.host.root(
		async (ctx) => until((await ctx.get(HcCore, {})).core, (now) => now.kind === kind, within(kind, ctx)),
		context,
		{ principal },
	);

/** The state of the start at this moment. A start that began shows as `starting` before the call for it answers. */
const stateNow = (principal: PiRoamPrincipal) =>
	host.host.root(async (ctx) => (await ctx.get(HcCore, {})).core.value.kind, context, { principal });

/** Waits until the window is live, or has lost hc. */
const link = (principal: PiRoamPrincipal, isLive: boolean) =>
	host.host.root(
		async (ctx) => {
			const { overview } = await ctx.get(HcWindow, {});
			const test = ({ kind }: { readonly kind: string }) => (kind === "live") === isLive;
			await until(overview, test, within(isLive ? "live" : "lost", ctx));
		},
		context,
		{ principal },
	);

describe("the start of hc", () => {
	it("is one for two pages at once, with no secret and nothing of Pi Roam, and then the window is live", async () => {
		await putHc();
		const boss = await owner(host, context);
		await Promise.all([start(boss, "window"), start(boss, "window"), start(boss, "person")]);
		await state(boss, "starting");
		core = await standInCore(process.env.HC_SOCKET!);
		await go();
		await link(boss, true);
		assert.equal((await runs()).length, 1);
		const environment = await readFile(join(folder, "env"), "utf8");
		assert.ok(environment.includes(`HC_SOCKET=${process.env.HC_SOCKET}`));
		assert.doesNotMatch(environment, /SECRET_KEY|PI_ROAM/);
	});

	it("does not come from a window again after a stop, only from a press", async () => {
		await putHc();
		core = await standInCore(process.env.HC_SOCKET!);
		const boss = await owner(host, context);
		await link(boss, true);
		await core.stop();
		core = undefined;
		await state(boss, "stopped");
		await start(boss, "window");
		assert.equal(await stateNow(boss), "stopped");
		assert.deepEqual(await runs(), [], "nothing for the window");
		await start(boss, "person");
		assert.equal(await stateNow(boss), "starting");
		await go();
		await state(boss, "stopped");
		assert.equal((await runs()).length, 1, "one for the press");
	});

	it("says why it failed, and a window does not try it again", async () => {
		await putHc(1);
		await go();
		const boss = await owner(host, context);
		await start(boss, "window");
		assert.match(JSON.stringify(await state(boss, "failed")), /no room/);
		await rm(join(folder, "go"));
		await start(boss, "window");
		assert.equal(await stateNow(boss), "failed");
		assert.equal((await runs()).length, 1);
	});

	it("is not there without the program", async () => {
		// Not the folders of this computer, which can have an hc.
		process.env.PATH = folder;
		await state(await owner(host, context), "missing");
	});

	it("is refused to a person who is no owner, and to a session's agent", async () => {
		await putHc();
		const others: PiRoamPrincipal[] = [
			await person(host, { name: "Leo" }, context),
			{ kind: "worker", session: ids.session("s1") },
		];
		for (const principal of others)
			await assert.rejects(start(principal, "person"), (error) => isChordError(error) && error.code === "forbidden");
		assert.deepEqual(await runs(), []);
	});
});
