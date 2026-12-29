// The window's object on the server, against a stand-in core: owners only, and a layout with faults still puts every
// live terminal in exactly one tab.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, isChordError, type PiRoamPrincipal, until } from "@earendil-works/pi-roam/v1";
import { ids, owner, person, testPlugin, within } from "@earendil-works/pi-roam/v1/testing";
import { Mirror } from "../mirror.ts";
import { HcWindow, HcWindowGit, type Live, type Overview } from "../own.ts";
import { type Resting, readGit } from "../space-git.ts";
import { snapshotOf } from "../wire.ts";
import { standInCore } from "./stand-in-core.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let folder: string;
let core: Awaited<ReturnType<typeof standInCore>>;
let host: Awaited<ReturnType<typeof testPlugin>>;
const before = process.env.HC_SOCKET;

beforeEach(async () => {
	folder = await mkdtemp(join(tmpdir(), "hc-window-"));
	// The plugin looks for the core here: never a real one.
	process.env.HC_SOCKET = join(folder, "core.sock");
	core = await standInCore(process.env.HC_SOCKET);
	host = await testPlugin(ROOT, { kind: "server" }, context);
});

afterEach(async () => {
	await host.close(context);
	await core.stop();
	await rm(folder, { recursive: true, force: true });
	if (before === undefined) delete process.env.HC_SOCKET;
	else process.env.HC_SOCKET = before;
});

const terminal = (address: string, labels: object = {}) => ({
	address,
	state: "live",
	turn: 1,
	labels,
	title: address,
	cwd: "/work",
});

const block = (terminal: string) => ({ type: "block", content: { terminal } });

/** The first live overview that `principal` reads for which `test` holds. */
const read = (principal: PiRoamPrincipal, test: (now: Live) => boolean = () => true) =>
	host.host.root(
		async (ctx) => {
			const { overview } = await ctx.get(HcWindow, {});
			const now = await until(overview, (now: Overview) => now.kind === "live" && test(now), within("live", ctx));
			assert.ok(now.kind === "live");
			return now;
		},
		context,
		{ principal },
	);

/** Checks what the page relies on, and gives the terminals of each tab by the tab's name. */
function usable(now: Live) {
	const tabs = now.spaces.flatMap((space) => space.tabs);
	assert.equal(new Set(now.spaces.map(({ id }) => id)).size, now.spaces.length, "each space has its own id");
	assert.equal(new Set(tabs.map(({ id }) => id)).size, tabs.length, "each tab has its own id");
	for (const { tabs } of now.spaces) assert.ok(tabs.length > 0, "no space is empty");
	const shown = tabs.map(({ nodes }) => nodes.filter(({ kind }) => kind === "pane").map(({ address }) => address));
	for (const addresses of shown) assert.ok(addresses.length > 0, "no tab is empty");
	assert.deepEqual(
		shown.flat().sort(),
		now.terminals.map(({ address }) => address).sort(),
		"every live terminal is in exactly one tab",
	);
	return Object.fromEntries(tabs.map(({ name }, index) => [name, shown[index]]));
}

describe("who may read the window", () => {
	it("is an owner, and not another person or a session's agent", async () => {
		core.terminals = [terminal("t1")];
		await read(await owner(host, context));
		const others: PiRoamPrincipal[] = [
			await person(host, { name: "Leo" }, context),
			{ kind: "worker", session: ids.session("s1") },
		];
		const readGitAs = (principal: PiRoamPrincipal) =>
			host.host.root(async (ctx) => (await ctx.get(HcWindowGit, {})).git.value, context, { principal });
		await readGitAs(await owner(host, context));
		for (const principal of others)
			for (const refused of [read, readGitAs])
				await assert.rejects(refused(principal), (error) => isChordError(error) && error.code === "forbidden");
	});
});

describe("what the plugin asks hc for", () => {
	it("is only to read when a page opens, for the window and for the team", async () => {
		core.documents[""] = {
			spaces: [{ id: "s1", tabs: [{ id: "a", root: { type: "row", children: [block("t1")] } }] }],
		};
		core.terminals = [
			terminal("t1", { "herdr.space": "s1", "skill.role": "coordinator" }),
			{ ...terminal("t0", { "herdr.space": "s1", "skill.role": "retired-coordinator" }), state: "finished" },
		];
		const now = await read(
			await owner(host, context),
			({ terminals, ended }) => terminals.length + ended.length === 2,
		);
		assert.deepEqual(
			now.ended.map(({ address }) => address),
			["t0"],
		);
		for (const write of ["doc.set", "terminal.keep", "terminal.label"]) assert.ok(!core.called.has(write), write);
	});
});

describe("the Git facts", () => {
	it("are not read again for some minutes on a machine whose read ran out of time", async (test) => {
		const now: Live = {
			kind: "live",
			machines: [],
			spaces: ["slow", "quick"].map((machine) => ({
				id: machine,
				kind: "space",
				name: machine,
				machine,
				tabs: [
					{
						id: machine,
						name: "",
						nodes: [
							{ within: null, kind: "pane", share: 1, address: `${machine}/t1`, closed: false, front: false },
						],
					},
				],
			})),
			terminals: ["slow/t1", "quick/t1"].map((address) => ({
				address,
				name: "",
				group: "idle",
				failed: false,
				pinned: false,
				title: "",
				program: "sh",
				role: "",
				folder: "/work",
				parent: "",
				created: 0,
				since: null,
				turn: 0,
			})),
			ended: [],
		};
		const resting: Resting = new Map();
		const asked = async () => {
			core.ran.length = 0;
			await readGit(process.env.HC_SOCKET!, now, resting, undefined);
			return [...core.ran].sort();
		};
		assert.deepEqual(await asked(), ["quick", "slow"]);
		assert.deepEqual(await asked(), ["quick"]);
		const later = performance.now() + 60 * 60_000;
		test.mock.method(performance, "now", () => later);
		assert.deepEqual(await asked(), ["quick", "slow"]);
	});
});

describe("an odd layout", () => {
	it("with terminals that are named twice, unknown or missing gives each live terminal one place", async () => {
		core.terminals = [terminal("t1"), terminal("t2"), terminal("t3", { "herdr.space": "s1" }), terminal("t4")];
		core.documents[""] = {
			spaces: [
				{
					id: "s1",
					name: "one",
					tabs: [
						{ id: "a", name: "A", root: { type: "row", children: [block("t1"), block("t99"), block("t1")] } },
						{ id: "a", name: "B", root: { type: "row", children: [block("t2"), block("t1")] } },
						{ id: "c", name: "C", root: block("t99") },
						{ id: "d", name: "D" },
					],
				},
				{ id: "s1", name: "again", tabs: [] },
			],
		};
		const tabs = usable(await read(await owner(host, context), (now) => now.terminals.length === 4));
		assert.deepEqual(tabs.A, ["t1"], "the first place of a terminal counts");
		assert.equal(tabs.C, undefined, "a tab with no live terminal does not show");
	});

	it("in the labels only gives the same", async () => {
		core.terminals = [
			terminal("t1", { "herdr.space": "s1", "herdr.tab": "a", "herdr.split": "sideways:t77" }),
			terminal("t2", { "herdr.space": "s1", "herdr.tab": "a", "herdr.split": "right:t2" }),
			terminal("t3", { "herdr.space": "s1" }),
			terminal("t4", { "herdr.tab": "a" }),
			terminal("t5", { "herdr.space": "", "herdr.tab": "" }),
			terminal("far/t1", { "herdr.space": "s1", "herdr.tab": "a" }),
		];
		core.machines = [{ name: "far", state: "connected" }];
		usable(await read(await owner(host, context), (now) => now.terminals.length === 6));
	});

	it("whose document is not a layout falls back to the labels", async () => {
		core.terminals = [terminal("t1", { "herdr.space": "s1", "herdr.tab": "a" }), terminal("t2")];
		core.documents[""] = { spaces: [null, 7, { id: 3, tabs: "x" }, { id: "s2", tabs: [{ root: { children: 1 } }] }] };
		usable(await read(await owner(host, context), (now) => now.terminals.length === 2));
	});
});

describe("a tab without a name", () => {
	it("reads coordinator only while one leads in it, also on another machine, and a name in the layout wins", () => {
		const lead = { "herdr.space": "s1", "skill.role": "coordinator" };
		const mirror = new Mirror();
		mirror.linked("here", "h");
		mirror.machines([{ name: "far", id: "f", host: "far", state: "connected", temporary: false }]);
		const terminals = [terminal("t1", lead), terminal("t2", lead), terminal("t3"), terminal("far/t1", lead)];
		mirror.snapshot(snapshotOf({ seq: 1, terminals }));
		const tab = (address: string, name: string) => ({ id: `tab-${address}`, name, root: block(address) });
		const layout = (...tabs: object[]) => ({ spaces: [{ id: "s1", name: "one", tabs }] });
		const own = layout(tab("t1", ""), tab("t2", "mine"), tab("t3", ""));
		mirror.setDocument({ machine: undefined, version: 1, value: own });
		mirror.setDocument({ machine: "far", version: 1, value: layout(tab("t1", "")) });
		const names = () => mirror.live().spaces.flatMap(({ tabs }) => tabs.map(({ name }) => name));
		assert.deepEqual(names(), ["coordinator", "mine", "3", "coordinator"]);
		const labels = { ...lead, "skill.role": "retired-coordinator" };
		mirror.notice({ kind: "event", seq: 2, type: "labels", address: "t1", data: { labels } }, 0);
		assert.deepEqual(names(), ["1", "mine", "3", "coordinator"], "after its handoff");
	});
});
