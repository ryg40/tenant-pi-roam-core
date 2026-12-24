// What the server writes into the shared layout by itself, on a given time, against a core in memory; and the changes of
// the person that it must not make.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CoreRefusal, LinkLost } from "../core-link.ts";
import { floatingIn } from "../document.ts";
import type { LayoutDocument } from "../layout.ts";
import { Layouts } from "../layouts.ts";
import { type Json, terminalOf } from "../wire.ts";

const inA = { "herdr.space": "s1", "herdr.tab": "a" };
const block = (address: string) => ({ id: `p-${address}`, type: "block", content: { terminal: address } });
const tab = (id: string, ...children: object[]) => ({ id, name: `tab ${id}`, root: { id, type: "row", children } });
const space = (id: string, ...tabs: object[]) => ({ id, name: `space ${id}`, folder: "/work", tabs });
const live = (labels: object = inA, more: object = {}) => ({ state: "live", labels, keep: true, ...more });
const ended = { state: "finished", reason: "exited" };

/** A core with one document and these terminals by address, and the writer of its layout. */
function coreWith(value: unknown, records: Record<string, Json>) {
	const layouts = new Layouts();
	let shown: LayoutDocument = { machine: undefined, version: 1, value };
	let now = 0;
	const core = {
		value,
		version: 1,
		records,
		writes: 0,
		/** Another writer: runs once, just before the next write is looked at. */
		rival: undefined as (() => void) | undefined,
		/** The method that gives no answer the next time, on a live terminal. */
		silent: undefined as string | undefined,
		layouts,
		/** Another program writes the document. */
		write(next: unknown) {
			core.value = next;
			core.version++;
		},
		/** Rounds of the server, each on the newest document; by default for longer than a terminal waits for its pane. */
		async rounds(time = 10_000) {
			for (const until = now + time; now < until; now += 2_500) {
				shown = { machine: undefined, version: core.version, value: core.value };
				await layouts.tend(now);
			}
		},
		/** The terminals of each tab by its name, after the name of its space. */
		tabs() {
			const { spaces } = core.value as { spaces: ReturnType<typeof space>[] };
			return Object.fromEntries(
				spaces.flatMap(({ name, tabs }) =>
					(tabs as ReturnType<typeof tab>[]).map((one) => [
						`${name} / ${one.name}`,
						(one.root.children as ReturnType<typeof block>[]).map(({ content }) => content.terminal),
					]),
				),
			);
		},
	};
	layouts.linked({
		core: "here",
		documents: () => [shown],
		terminals: () =>
			new Map(
				Object.entries(core.records).flatMap(([address, record]) => {
					const terminal = terminalOf({ ...record, address });
					return terminal === undefined ? [] : [[address, terminal] as const];
				}),
			),
		take: (document) => {
			shown = document;
		},
		call: async (method, params) => {
			const { terminal, version, value } = params as { terminal: string; version: number; value: unknown };
			const record = core.records[terminal];
			if (method === core.silent && record?.state === "live") {
				core.silent = undefined;
				throw new LinkLost("silent", "no answer");
			}
			switch (method) {
				case "doc.get":
					return { version: core.version, value: core.value };
				case "doc.set": {
					const { rival } = core;
					core.rival = undefined;
					rival?.();
					if (version !== core.version) throw new CoreRefusal("conflict", "another version");
					core.writes++;
					core.write(value);
					return { version: core.version };
				}
				case "terminal.get":
					if (record === undefined) throw new CoreRefusal("not_found", "no terminal");
					return { ...record, address: terminal };
				case "terminal.keep":
					core.records[terminal] = { ...record, keep: true };
					return {};
				default:
					throw new Error(method);
			}
		},
	});
	return core;
}

describe("a new terminal", () => {
	it("gets one place, in the tab of its labels, also when a Herdr window places one at the same time", async () => {
		const core = coreWith(
			{ spaces: [space("s1", tab("a", block("t1")))] },
			{ t1: live(), t2: live(), t3: live({ ...inA, "herdr.split": "down:t1" }) },
		);
		core.rival = () => core.write({ spaces: [space("s1", tab("a", block("t2"), block("t1")))] });
		await core.rounds();
		assert.deepEqual(core.tabs(), { "space s1 / tab a": ["t2", "t1", "t3"] });
	});

	it("takes the place of an ended one, and the space and the tab keep their names", async () => {
		const core = coreWith({ spaces: [space("s1", tab("a", block("t1")))] }, { t1: ended });
		await core.layouts.tend(-2_500);
		// It starts later, so its wait ends after the one of the pane.
		core.records.t2 = live();
		await core.rounds();
		assert.deepEqual(core.tabs(), { "space s1 / tab a": ["t2"] });
	});

	for (const method of ["terminal.get", "terminal.keep"])
		it(`does so also after one ${method} without an answer`, async () => {
			const core = coreWith(
				{ spaces: [space("s1", tab("a", block("t1")))] },
				{ t1: ended, t2: live(inA, { keep: false }) },
			);
			core.silent = method;
			await core.rounds(7_500);
			assert.equal(core.silent, undefined);
			assert.deepEqual(core.tabs(), { "space s1 / tab a": ["t1"] });
			await core.rounds(2_500);
			assert.deepEqual(core.tabs(), { "space s1 / tab a": ["t2"] });
		});
});

describe("a floating block", () => {
	const floating = (address: string) => [{ id: `f-${address}`, content: { terminal: address } }];
	const column = (address: string, ...children: object[]) => ({
		id: `c-${address}`,
		type: "column",
		children,
		floating: floating(address),
	});
	const shown = { t2: live(), t3: live(), t8: live(), t9: live() };

	it("stays on the root and on a nested part when the tiled panes of ended terminals go", async () => {
		const only = tab("a", block("t1"));
		const nested = tab("b", column("t9", block("t1"), block("t2")));
		const core = coreWith(
			{ spaces: [space("s1", { ...only, root: { ...only.root, floating: floating("t8") } }, nested)] },
			{ ...shown, t1: ended, t3: live({}) },
		);
		await core.rounds();
		const left = { ...block("t2"), size: { weight: 2 } };
		const next = { ...nested, root: { ...nested.root, children: [column("t9", left)] } };
		assert.deepEqual(core.value, {
			spaces: [space("s1", { ...only, root: { ...only.root, children: [], floating: floating("t8") } }, next)],
		});
		assert.equal(core.writes, 1);
	});

	for (const change of [
		{ kind: "split", view: "t2", beside: "t3", side: "left" },
		{ kind: "stack", view: "t2", onto: "t3", before: null },
	] as const)
		it(`stays on both when the person makes a ${change.kind}`, async () => {
			const one = tab("a", column("t9", block("t2")), block("t3"));
			const core = coreWith(
				{ spaces: [space("s1", { ...one, root: { ...one.root, floating: floating("t8") } })] },
				shown,
			);
			assert.deepEqual(await core.layouts.arrange({ tab: "a", change }), { kind: "arranged" });
			assert.deepEqual(floatingIn(core.value as Json), new Set(["t8", "t9"]));
		});
});

it("a resize beside an empty part with a floating block divides the room that the page shows", async () => {
	const empty = { id: "c", type: "column", children: [], floating: [{ id: "f", content: { terminal: "t9" } }] };
	const core = coreWith(
		{ spaces: [space("s1", tab("a", block("t2"), empty, block("t3")))] },
		{ t2: live(), t3: live(), t9: live() },
	);
	const change = { kind: "resize", direction: "row", first: "t2", second: "t3", share: 0.75 } as const;
	assert.deepEqual(await core.layouts.arrange({ tab: "a", change }), { kind: "arranged" });
	const [first, second] = [1.5, 0.5].map((weight) => ({ size: { weight } }));
	const resized = tab("a", { ...block("t2"), ...first }, empty, { ...block("t3"), ...second });
	assert.deepEqual(core.value, { spaces: [space("s1", resized)] });
});

describe("a terminal whose pane a Herdr window took out", () => {
	it("gets no pane while it still runs", async () => {
		const other = space("s2", tab("b", block("t3")));
		const core = coreWith(
			{ spaces: [space("s1", tab("a", block("t1"), block("t2"))), other] },
			{ t1: live(), t2: live(), t3: live({ "herdr.space": "s2", "herdr.tab": "b" }) },
		);
		await core.rounds();
		core.write({ spaces: [other] });
		await core.rounds();
		assert.equal(core.writes, 0);
	});

	it("gets one after 10 minutes, as one that was dragged away and then moved back to its labels", async () => {
		const [home, other] = [tab("a", block("t2")), tab("b", block("t3"))];
		const core = coreWith(
			{ spaces: [space("s1", tab("a", block("t2"), block("t1")), other)] },
			{ t1: live(), t2: live(), t3: live({ ...inA, "herdr.tab": "b" }) },
		);
		await core.rounds();
		core.write({ spaces: [space("s1", home, tab("b", block("t3"), block("t1")))] });
		await core.rounds();
		core.write({ spaces: [space("s1", home, other)] });
		await core.rounds(9 * 60_000);
		assert.equal(core.writes, 0);
		await core.rounds(2 * 60_000);
		assert.deepEqual(core.tabs(), { "space s1 / tab a": ["t2", "t1"], "space s1 / tab b": ["t3"] });
	});

	it("gets one when its labels name another place since, and none when that one is closed", async () => {
		const [home, other] = [space("s1", tab("a", block("t1"))), tab("b", block("t2"))];
		const core = coreWith(
			{ spaces: [home, space("s2", other)] },
			{ t1: live(), t2: live({ "herdr.space": "s2", "herdr.tab": "b" }) },
		);
		await core.rounds();
		core.records.t1 = live({ "herdr.space": "s2", "herdr.tab": "b" });
		core.write({ spaces: [space("s2", other)] });
		await core.rounds();
		assert.deepEqual(core.tabs(), { "space s2 / tab b": ["t2", "t1"] });
		core.write({ spaces: [] });
		await core.rounds();
		assert.deepEqual(core.tabs(), {});
	});
});

describe("a document in a form that is not known", () => {
	const grid = { id: "a", name: "A", root: { id: "a", type: "grid", cells: [block("t1")] } };
	for (const [what, value] of Object.entries({
		"with spaces that are no list": { spaces: { s1: space("s1") } },
		"that is a list": [1, 2],
		"with an unknown part in the tab": { spaces: [space("s1", grid)] },
	}))
		it(`${what} is never written, and a change of the person says why`, async () => {
			const core = coreWith(value, { t1: live(), t2: live() });
			await core.rounds();
			const answer = await core.layouts.arrange({ tab: "a", change: { kind: "close", views: ["t2"] } });
			assert.ok(answer.kind === "refused" && answer.why === "refused" && answer.detail !== "");
			assert.equal(core.writes, 0);
			assert.equal(core.value, value);
		});

	it("is not one that is not there yet", async () => {
		const core = coreWith(null, { t1: live() });
		await core.rounds();
		assert.deepEqual(core.tabs(), { " / ": ["t1"] });
	});
});

it("a swap changes the places of two panes, and each size and the front of a stack stay with the place", async () => {
	const [wide, narrow] = [{ weight: 3 }, { weight: 1 }];
	const stack = (front: string, ...children: object[]) => ({
		id: "k",
		type: "stack",
		active: `p-${front}`,
		size: narrow,
		children,
	});
	const before = tab("a", { ...block("t1"), size: wide }, stack("t2", block("t2"), block("t3")));
	const core = coreWith({ spaces: [space("s1", before)] }, { t1: live(), t2: live(), t3: live() });
	const change = { kind: "swap", view: "t1", other: "t2" } as const;
	assert.deepEqual(await core.layouts.arrange({ tab: "a", change }), { kind: "arranged" });
	const after = tab("a", { ...block("t2"), size: wide }, stack("t1", block("t1"), block("t3")));
	assert.deepEqual(core.value, { spaces: [space("s1", after)] });
});

it("a swap leaves a block that is not known as it is, also its children", async () => {
	const other = { id: "m", type: "block", content: { mod: "x" }, children: { feature: "new" } };
	const core = coreWith(
		{ spaces: [space("s1", tab("a", block("t1"), other, block("t2")))] },
		{ t1: live(), t2: live() },
	);
	const change = { kind: "swap", view: "t1", other: "t2" } as const;
	assert.deepEqual(await core.layouts.arrange({ tab: "a", change }), { kind: "arranged" });
	assert.deepEqual(core.value, { spaces: [space("s1", tab("a", block("t2"), other, block("t1")))] });
});

it("a swap with a terminal that ended, or that has two panes in the tab, is refused and writes nothing", async () => {
	const twice = [block("t1"), { ...block("t1"), id: "copy" }, block("t2")];
	for (const [panes, t2] of [
		[[block("t1"), block("t2")], ended],
		[twice, live()],
	] as const) {
		const core = coreWith({ spaces: [space("s1", tab("a", ...panes))] }, { t1: live(), t2 });
		const change = { kind: "swap", view: "t1", other: "t2" } as const;
		const answer = await core.layouts.arrange({ tab: "a", change });
		assert.ok(answer.kind === "refused" && answer.detail !== "");
		assert.equal(core.writes, 0);
	}
});

it("a change of the person places only the terminals that it names, and tells hc to keep them", async () => {
	const fresh = live(inA, { keep: false });
	const core = coreWith({ spaces: [space("s1", tab("a", block("t1")))] }, { t1: live(), t2: fresh, t3: fresh });
	const change = { kind: "split", view: "t2", beside: "t1", side: "left" } as const;
	assert.deepEqual(await core.layouts.arrange({ tab: "a", change }), { kind: "arranged" });
	assert.deepEqual(core.tabs(), { "space s1 / tab a": ["t2", "t1"] });
	assert.deepEqual([core.records.t2?.keep, core.records.t3?.keep], [true, false]);
});
