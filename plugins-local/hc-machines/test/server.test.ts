// The server side against a stand-in core: owners only, no host that a program could read as an option, and no change of
// a machine that is no longer the one of the page.

import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, isChordError, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { ids, owner, person, testPlugin } from "@earendil-works/pi-roam/v1/testing";
import { HcMachines } from "../own.ts";
import { sshHosts } from "../ssh-config.ts";
import { StandInCore } from "./stand-in-core.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let home: string;
let core: StandInCore;
let host: Awaited<ReturnType<typeof testPlugin>>;
let boss: PiRoamPrincipal;
const before = process.env.HC_SOCKET;

beforeEach(async () => {
	home = await mkdtemp(join(tmpdir(), "hc-machines-"));
	core = new StandInCore();
	core.machines = [{ id: "c1", name: "box", target: "box", state: "connected", version: "1.0.0" }];
	// The plugin finds the core here: never the real one.
	process.env.HC_SOCKET = join(home, "core.sock");
	await core.listen(process.env.HC_SOCKET);
	host = await testPlugin(ROOT, { kind: "server" }, context);
	boss = await owner(host, context);
});

afterEach(async () => {
	await host.close(context);
	await core.close();
	await rm(home, { recursive: true, force: true });
	if (before === undefined) delete process.env.HC_SOCKET;
	else process.env.HC_SOCKET = before;
});

type RootContext = Parameters<Parameters<typeof host.host.root>[0]>[0];
const held = (ctx: RootContext) => ctx.get(HcMachines, {});

/** Runs `work` with the plugin's object as `principal` gets it. */
const as = <T>(
	principal: PiRoamPrincipal,
	work: (machines: Awaited<ReturnType<typeof held>>, ctx: RootContext) => Promise<T>,
) => host.host.root(async (ctx) => work(await held(ctx), ctx), context, { principal });

/** The machine of the stand-in core, as the page showed it. */
const SHOWN = { id: "c1", name: "box", target: "box" };

describe("who may read and change the machines", () => {
	it("is an owner, and not another person or a session's agent", async () => {
		const others: PiRoamPrincipal[] = [
			await person(host, { name: "Leo" }, context),
			{ kind: "worker", session: ids.session("s1") },
		];
		const forbidden = (error: unknown) => isChordError(error) && error.code === "forbidden";
		for (const principal of others) {
			const refuses = (work: Parameters<typeof as>[1]) => assert.rejects(as(principal, work), forbidden);
			await refuses(async (machines) => machines.overview.value);
			await refuses((machines, ctx) => machines.hosts({}, ctx));
			await refuses((machines, ctx) => machines.connect({ host: "other" }, ctx));
			await refuses((machines, ctx) => machines.rename({ ...SHOWN, newName: "mine" }, ctx));
			await refuses((machines, ctx) => machines.forget(SHOWN, ctx));
		}
		assert.deepEqual(core.calls, [], "nothing reached hc");

		assert.deepEqual(await as(boss, (machines, ctx) => machines.forget(SHOWN, ctx)), { kind: "changed" });
		assert.deepEqual(core.writes(), [{ method: "machine.rm", params: { machine: "box" } }]);
	});
});

describe("a host that a program could read as an option or as shell text", () => {
	it("is refused before hc gets it", async () => {
		for (const wrong of [
			"-oProxyCommand=id",
			"--via",
			"ann@-oProxyCommand=id",
			"-l@box",
			"box --via id",
			"box;id",
			"$(id)",
			"box\n-v",
			"",
		]) {
			const ended = await as(boss, (machines, ctx) => machines.connect({ host: wrong }, ctx));
			assert.equal(ended.kind === "refused" && ended.why, "host", JSON.stringify(wrong));
		}
		assert.deepEqual(core.writes(), []);

		await as(boss, (machines, ctx) => machines.connect({ host: "ann@box.example:2222" }, ctx));
		assert.deepEqual(core.writes(), [{ method: "machine.add", params: { target: "ann@box.example:2222" } }]);
	});

	it("is not offered from the SSH configuration, also not from an included file", async () => {
		const ssh = join(home, ".ssh");
		await mkdir(join(ssh, "more.d"), { recursive: true });
		await writeFile(
			join(ssh, "config"),
			"Include more.d/*.conf\nHost -oProxyCommand=id\nHost one two\nHost *\nHost * # my laptop\n",
		);
		await writeFile(join(ssh, "more.d", "a.conf"), 'Host "-v" $(id) three\nInclude ../config\n');
		assert.deepEqual(await sshHosts(home), { kind: "read", hosts: ["three", "one"] });
	});
});

describe("a machine that changed after the page showed it", () => {
	it("is neither forgotten nor renamed", async () => {
		const [box] = core.machines;
		const states = [
			{ now: [{ ...box, name: "other" }], why: "changed" },
			{ now: [{ ...box, target: "elsewhere" }], why: "changed" },
			// Another computer has the name now.
			{ now: [{ ...box, id: "c2" }], why: "gone" },
			{ now: [], why: "gone" },
		];
		for (const { now, why } of states) {
			core.machines = now;
			for (const ended of [
				await as(boss, (machines, ctx) => machines.forget(SHOWN, ctx)),
				await as(boss, (machines, ctx) => machines.rename({ ...SHOWN, newName: "mine" }, ctx)),
			])
				assert.equal(ended.kind === "refused" && ended.why, why);
		}
		assert.deepEqual(core.writes(), []);
	});
});
