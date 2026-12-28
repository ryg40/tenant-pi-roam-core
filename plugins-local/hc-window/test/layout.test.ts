// The shared layout of hc, the document `herdr-app`, with the person and another writer at the same time, against a
// stand-in core. What the server writes by itself is in `layouts.test.ts`.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, type PiRoamPrincipal, until } from "@earendil-works/pi-roam/v1";
import { owner, testPlugin, within } from "@earendil-works/pi-roam/v1/testing";
import { type Change, HcWindow, type Order, type Overview } from "../own.ts";
import { standInCore } from "./stand-in-core.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let folder: string;
let core: Awaited<ReturnType<typeof standInCore>>;
let host: Awaited<ReturnType<typeof testPlugin>>;
let anna: PiRoamPrincipal;
const before = process.env.HC_SOCKET;

beforeEach(async () => {
	folder = await mkdtemp(join(tmpdir(), "hc-window-"));
	process.env.HC_SOCKET = join(folder, "core.sock");
	core = await standInCore(process.env.HC_SOCKET);
	host = await testPlugin(ROOT, { kind: "server" }, context);
	anna = await owner(host, context);
});

afterEach(async () => {
	await host.close(context);
	await core.stop();
	await rm(folder, { recursive: true, force: true });
	if (before === undefined) delete process.env.HC_SOCKET;
	else process.env.HC_SOCKET = before;
});

const terminal = (address: string, labels: object = {}) => ({ address, state: "live", turn: 1, labels, keep: true });
const inA = { "herdr.space": "s1", "herdr.tab": "a" };
const block = (address: string) => ({ id: `p-${address}`, type: "block", content: { terminal: address } });
const tab = (id: string, ...children: object[]) => ({ id, name: id, root: { id, type: "row", children } });
const space = (id: string, ...tabs: object[]) => ({ id, name: id, folder: "/work", tabs });

type Node = {
	readonly id: string;
	readonly children?: readonly Node[];
	readonly content?: { readonly terminal?: string };
};

/** The terminals of the panes in a part of the document, in their order. */
const shownIn = (node: Node): readonly string[] =>
	node.children === undefined ? [node.content?.terminal ?? ""] : node.children.flatMap(shownIn);

/** The terminals of each tab of the document, by the tab's id. */
function tabs(): Record<string, readonly string[]> {
	const { spaces } = core.documents[""] as { spaces: { tabs: { id: string; root: Node }[] }[] };
	return Object.fromEntries(spaces.flatMap((space) => space.tabs.map(({ id, root }) => [id, shownIn(root)])));
}

/** Waits until the plugin sees `count` terminals, then sends `order` as the page does. */
const send = (order: Order, count: number) =>
	host.host.root(
		async (ctx) => {
			const window = await ctx.get(HcWindow, {});
			const seen = (now: Overview) => now.kind === "live" && now.terminals.length === count;
			await until(window.overview, seen, within("live", ctx));
			return await window.arrange(order, ctx);
		},
		context,
		{ principal: anna },
	);

/** Waits until the plugin sees `count` terminals, then makes a change of tab `a` as the page does. */
const arrange = (change: Change, count: number) => send({ kind: "tab", tab: "a", change }, count);

describe("a change of the person", () => {
	it("and one that another writer made at the same time are both in the layout", async () => {
		core.terminals = [terminal("t1", inA), terminal("t2", inA), terminal("t3", { "herdr.space": "s2" })];
		core.documents[""] = { spaces: [space("s1", tab("a", block("t1"), block("t2")))] };
		core.rival = () => {
			const now = { ...tab("a", block("t1"), block("t2")), name: "renamed" };
			core.write("", { spaces: [space("s1", now), space("s2", tab("b", block("t3")))] });
		};
		const answer = await arrange({ kind: "split", view: "t1", beside: "t2", side: "right" }, 3);
		assert.deepEqual(answer, { kind: "arranged" });
		assert.deepEqual(tabs(), { a: ["t2", "t1"], b: ["t3"] });
		const { spaces } = core.documents[""] as { spaces: { tabs: { name: string }[] }[] };
		assert.equal(spaces[0]!.tabs[0]!.name, "renamed");
	});

	it("leaves every member that the plugin does not know as it was", async () => {
		core.terminals = [terminal("t1", inA), terminal("t2", inA), terminal("t3", inA)];
		const mod = {
			id: "m",
			type: "block",
			content: { mod: { name: "clock", face: 1 } },
			title: "Clock",
			hidden: true,
		};
		const odd = { ...block("t3"), size: { px: 300 }, title: "own title", newer: [1] };
		const known = { ...tab("a", block("t1"), block("t2"), odd, mod), color: "red", floating: [{ id: "f" }] };
		const other = { ...space("s2", { id: "z", root: { type: "grid", cells: 4 } }), newer: { deep: true } };
		core.documents[""] = { spaces: [{ ...space("s1", known), icon: "star" }, other], format: 9 };
		const changes: Change[] = [
			{ kind: "stack", view: "t1", onto: "t2", before: null },
			{ kind: "close", views: ["t2"] },
		];
		for (const change of changes) assert.deepEqual(await arrange(change, 3), { kind: "arranged" });
		const now = core.documents[""] as { spaces: { tabs: { root: { children: object[] } }[] }[] };
		const { root, ...members } = now.spaces[0]!.tabs[0]! as { root: { children: object[] } };
		assert.deepEqual(members, { id: "a", name: "a", color: "red", floating: [{ id: "f" }], "roam.closed": ["t2"] });
		assert.deepEqual(root.children.slice(1), [odd, mod]);
		assert.deepEqual(now, {
			spaces: [{ ...space("s1", now.spaces[0]!.tabs[0]!), icon: "star" }, other],
			format: 9,
		});
	});

	it("moves a space in the document, keeping unknown members and a space that came meanwhile", async () => {
		core.terminals = [
			terminal("t1", { "herdr.space": "s1", "herdr.tab": "a" }),
			terminal("t2", { "herdr.space": "s2", "herdr.tab": "b" }),
			terminal("t3", { "herdr.space": "s3", "herdr.tab": "c" }),
		];
		const one = { ...space("s1", tab("a", block("t1"))), icon: "star" };
		const two = { ...space("s2", tab("b", block("t2"))), newer: { deep: true } };
		const three = space("s3", tab("c", block("t3")));
		core.documents[""] = { spaces: [one, two], format: 9 };
		core.rival = () => core.write("", { spaces: [one, two, three], format: 9 });
		assert.deepEqual(await send({ kind: "space", machine: null, space: "s2", before: "s1" }, 3), {
			kind: "arranged",
		});
		assert.deepEqual(core.documents[""], { spaces: [two, one, three], format: 9 });
		assert.deepEqual(await send({ kind: "space", machine: null, space: "s2", before: null }, 3), {
			kind: "arranged",
		});
		assert.deepEqual(core.documents[""], { spaces: [one, three, two], format: 9 });
	});

	it("writes nothing when moving a space on a temporary machine or an unknown document", async () => {
		core.machines = [{ name: "tmp", state: "connected", temporary: true }];
		core.terminals = [
			terminal("t1", { "herdr.space": "s1", "herdr.tab": "a" }),
			terminal("t2", { "herdr.space": "s2", "herdr.tab": "b" }),
			terminal("tmp/t1", { "herdr.space": "s1", "herdr.tab": "a" }),
			terminal("tmp/t2", { "herdr.space": "s2", "herdr.tab": "b" }),
		];
		const unknown = {
			spaces: [
				space("s1", { id: "a", root: { id: "a", type: "grid", cells: 4 } }),
				space("s2", tab("b", block("t2"))),
			],
		};
		const tempDoc = { spaces: [space("s1", tab("a", block("t1"))), space("s2", tab("b", block("t2")))] };
		core.documents[""] = unknown;
		core.documents.tmp = tempDoc;
		const onTemp = await send({ kind: "space", machine: "tmp", space: "tmp/s2", before: "tmp/s1" }, 4);
		assert.equal(onTemp.kind, "refused");
		const onUnknown = await send({ kind: "space", machine: null, space: "s2", before: "s1" }, 4);
		assert.equal(onUnknown.kind, "refused");
		assert.equal(core.called.has("doc.set"), false);
		assert.deepEqual(core.documents[""], unknown);
		assert.deepEqual(core.documents.tmp, tempDoc);
	});
});
