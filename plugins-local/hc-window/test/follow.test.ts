// What the window shows while the core and its machines answer in any order, late or after a lost link: `followCore`
// against a stand-in core. The timers stand still, so a wait of the follower ends only when a test lets the time pass.
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import { setImmediate } from "node:timers/promises";
import { BACKGROUND_CONTEXT as context, withAbortSignal } from "@earendil-works/pi-roam/v1";
import { corePath } from "../core-link.ts";
import { followCore } from "../follow.ts";
import { Layouts } from "../layouts.ts";
import type { Change, Live, Overview } from "../own.ts";
import { standInCore } from "./stand-in-core.ts";

/** The waits before a new link, between two rounds, for the changes that go out as one, and for an answer. */
const [RETRY_MS, ROUND_MS, GATHER_MS, ANSWER_MS] = [1_000, 2_500, 100, 10_000];

let folder: string;
let core: Awaited<ReturnType<typeof standInCore>>;
let shown: Overview[];
let layouts: Layouts;
let stop: () => Promise<void>;

beforeEach(async () => {
	folder = await mkdtemp(join(tmpdir(), "hc-window-"));
	core = await standInCore(join(folder, "core.sock"));
	shown = [];
	layouts = new Layouts();
	stop = async () => {};
});

afterEach(async () => {
	await stop();
	mock.timers.reset();
	await core.stop();
	await rm(folder, { recursive: true, force: true });
});

/** Follows the core until the test ends. */
function follow(path = () => join(folder, "core.sock")) {
	mock.timers.enable({ apis: ["setTimeout"] });
	const end = new AbortController();
	const running = followCore(
		path,
		(overview) => shown.push(overview),
		layouts,
		withAbortSignal(end.signal, context),
	).catch(() => {});
	stop = async () => {
		end.abort();
		await running;
	};
}

/** Waits until `test` holds, without a timer. */
async function when(what: string, test: () => boolean): Promise<void> {
	for (const end = performance.now() + 10_000; !test(); await setImmediate())
		assert.ok(performance.now() < end, `never: ${what}`);
}

/** Does `change`, and gives the first live view after it for which `test` holds. */
async function viewAfter(what: string, change: () => void, test: (now: Live) => boolean): Promise<Live> {
	const from = shown.length;
	const found = () => shown.slice(from).find((one): one is Live => one.kind === "live" && test(one));
	change();
	await when(what, () => found() !== undefined);
	return found()!;
}

const terminal = (address: string) => ({
	address,
	state: "live",
	turn: 1,
	labels: { "herdr.space": "s", "herdr.tab": "a" },
	title: address,
});

/** A layout with one space of this name. */
const layout = (name: string, ...terminals: string[]) => {
	const children = terminals.map((terminal) => ({ type: "block", content: { terminal } }));
	return { spaces: [{ id: "s", name, tabs: [{ id: "a", name: "A", root: { type: "row", children } }] }] };
};

const has = (address: string) => (now: Live) => now.terminals.some((one) => one.address === address);
const names = (now: Live) => now.spaces.map(({ name }) => name);

/** Holds back the layouts of `machines` that are asked for from now on; answers what lets each one go. */
function holdBack(...machines: string[]) {
	const gates = new Map(machines.map((machine) => [machine, Promise.withResolvers<void>()]));
	core.docGate = (machine) => gates.get(machine)?.promise;
	return (machine: string) => gates.get(machine)!.resolve();
}

/** Waits until the layout of `machine` is asked for because of `change`. */
async function askedFor(machine: string, change: () => void): Promise<void> {
	core.docCalls.length = 0;
	change();
	await when(`the question for the layout of ${machine}`, () => core.docCalls.includes(machine));
}

/** Waits until the follower took all that the core sent before: it asks for this computer's layout after that. */
const taken = () => askedFor("", () => core.emit({ type: "doc" }));

/** Loses the link, and lets the time pass until there is a new one. */
async function loseLink(): Promise<void> {
	core.drop();
	await when("the loss", () => shown.at(-1)?.kind === "lost");
	mock.timers.tick(RETRY_MS);
}

describe("a machine that answers late", () => {
	it("is in the first view of a link, and holds back no later event of this computer", async () => {
		core.machines = [{ name: "far", state: "connected" }];
		core.terminals = [terminal("t1"), terminal("far/t1")];
		core.documents = { "": layout("home", "t1"), far: layout("far", "t1") };
		const open = holdBack("far");
		await askedFor("far", follow);
		core.emit({ seq: 2, type: "created", terminal: "t2", data: terminal("t2") });
		await taken();
		assert.deepEqual(shown, []);
		const first = await viewAfter(
			"the first view",
			() => open("far"),
			() => true,
		);
		assert.deepEqual(names(first), ["home", "far"]);
		assert.ok(has("t2")(first) && has("far/t1")(first));

		holdBack("far");
		const write = () => core.write("", layout("mine", "t1", "t2"));
		await viewAfter("the new layout", write, (now) => names(now)[0] === "mine");
		await viewAfter(
			"the end of the terminal",
			() => core.emit({ seq: 3, type: "finished", terminal: "t2", data: {} }),
			(now) => !has("t2")(now),
		);
	});

	it("lets the first view have a layout of this computer that changed meanwhile", async () => {
		core.machines = [{ name: "far", state: "connected" }];
		core.terminals = [terminal("t1"), terminal("far/t1")];
		core.documents = { "": layout("home", "t1"), far: layout("far", "t1") };
		const open = holdBack("far");
		await askedFor("far", follow);
		await askedFor("", () => core.write("", layout("mine", "t1")));
		await viewAfter(
			"the first view",
			() => open("far"),
			() => true,
		);
		const [first] = shown;
		assert.ok(first?.kind === "live");
		assert.deepEqual(names(first), ["mine", "far"]);
	});

	it("keeps the layout that came when an earlier question for it is refused after that", async () => {
		core.machines = [{ name: "far", state: "connected" }];
		core.terminals = [terminal("t1"), terminal("far/t1")];
		core.documents = { "": layout("home", "t1"), far: layout("far", "t1") };
		const open = holdBack("far");
		core.docRefusal = (machine) => (machine === "far" ? "machine_timeout" : undefined);
		await askedFor("far", follow);
		core.docGate = undefined;
		core.docRefusal = undefined;
		await askedFor("far", () => core.write("far", layout("after", "t1")));
		await taken();
		const first = await viewAfter(
			"the first view",
			() => open("far"),
			() => true,
		);
		assert.deepEqual(names(first), ["home", "after"]);
	});

	for (const word of ["machine_timeout", "unavailable", "machine_unknown"])
		it(`shows by its labels after the refusal ${word}, and by its layout in the next round`, async () => {
			core.machines = [{ name: "far", state: "connected" }];
			core.terminals = [terminal("t1"), terminal("far/t1")];
			core.documents = { "": layout("home", "t1"), far: layout("far", "t1") };
			core.docRefusal = (machine) => (machine === "far" ? word : undefined);
			const first = await viewAfter("the first view", follow, () => true);
			assert.deepEqual(names(first), ["home", "far/s"]);
			core.docRefusal = undefined;
			await viewAfter(
				"the layout",
				() => mock.timers.tick(ROUND_MS),
				(now) => names(now)[1] === "far",
			);
		});

	it("shows by its labels after the time for an answer, and by its layout when that comes", async () => {
		core.machines = [{ name: "far", state: "connected" }];
		core.terminals = [terminal("t1"), terminal("far/t1")];
		core.documents = { "": layout("home", "t1"), far: layout("far", "t1") };
		holdBack("far");
		await askedFor("far", follow);
		await taken();
		assert.deepEqual(shown, []);
		const first = await viewAfter(
			"the first view",
			() => mock.timers.tick(ANSWER_MS),
			() => true,
		);
		assert.ok(has("far/t1")(first));
		assert.notEqual(names(first)[1], "far");
		core.docGate = undefined;
		await viewAfter(
			"the layout",
			() => mock.timers.tick(ROUND_MS),
			(now) => names(now)[1] === "far",
		);
	});

	it("has its place in the order of the rail, by which the keys count, also when it connects later", async () => {
		const machines = (a: string) => [
			{ name: "a", state: a },
			{ name: "b", state: "connected" },
		];
		core.machines = machines("connecting");
		core.terminals = [terminal("t1"), terminal("b/t1")];
		core.documents = { "": layout("home", "t1"), a: layout("of a", "t1"), b: layout("of b", "t1") };
		await viewAfter("two machines", follow, has("b/t1"));

		core.machines = machines("connected");
		core.terminals.push(terminal("a/t1"));
		const open = holdBack("a");
		await askedFor("a", () => mock.timers.tick(ROUND_MS));
		const created = { seq: 2, type: "created", terminal: "t2", data: terminal("t2") };
		const between = await viewAfter("the new terminal", () => core.emit(created), has("t2"));
		assert.deepEqual(names(between), ["home", "of b"]);
		const all = await viewAfter("the machine", () => open("a"), has("a/t1"));
		assert.deepEqual(names(all), ["home", "of a", "of b"]);
	});
});

describe("a core that starts after the window", () => {
	const { HC_SOCKET, HC_SESSION, XDG_RUNTIME_DIR, XDG_STATE_HOME } = process.env;
	const before = { HC_SOCKET, HC_SESSION, XDG_RUNTIME_DIR, XDG_STATE_HOME };
	let started: typeof core | undefined;

	afterEach(async () => {
		await started?.stop();
		for (const [name, value] of Object.entries(before))
			if (value === undefined) delete process.env[name];
			else process.env[name] = value;
	});

	it("is found at its own place, and not another hc at the place that core.lock names from before", async () => {
		// The session is of this test only: with /run/user/<uid>, the follower also asks there for its socket.
		const session = folder.slice(-6);
		delete process.env.HC_SOCKET;
		delete process.env.XDG_RUNTIME_DIR;
		Object.assign(process.env, { HC_SESSION: session, XDG_STATE_HOME: folder });
		const state = join(folder, "herdr-core", session);
		await mkdir(state, { recursive: true });
		await writeFile(join(state, "core.lock"), join(folder, "core.sock"));
		core.terminals = [terminal("other")];
		follow(corePath);
		await when("no core", () => shown.at(-1)?.kind === "lost");

		const own = join(state, `${session}.sock`);
		started = await standInCore(own);
		started.terminals = [terminal("t1")];
		await writeFile(join(state, "core.lock"), own);
		await viewAfter("its own core", () => mock.timers.tick(RETRY_MS), has("t1"));
		assert.equal(core.called.size, 0, "the other hc got no call");
	});
});

describe("a layout from before", () => {
	beforeEach(async () => {
		core.machines = [{ name: "far", id: "one", state: "connected" }];
		core.terminals = [terminal("t1"), terminal("far/t1")];
		core.documents = { "": layout("home", "t1"), far: layout("old", "t1") };
		core.versions = { far: 9 };
		await viewAfter("both machines", follow, has("far/t1"));
	});

	/** Another machine gets the name `far`. */
	const replaceFar = () => {
		core.docGate = undefined;
		core.machines = [{ name: "far", id: "another", state: "connected" }];
		core.documents.far = layout("new", "t1");
		core.versions.far = 1;
		return viewAfter(
			"the other machine",
			() => mock.timers.tick(ROUND_MS),
			(now) => names(now)[1] === "new",
		);
	};

	it("does not show after a lost link, and nothing else does while its machine is slow", async () => {
		const open = holdBack("far");
		core.documents.far = layout("new", "t1");
		core.versions.far = 1;
		const from = shown.length;
		core.docCalls.length = 0;
		await loseLink();
		await when("the question", () => core.docCalls.includes("far"));
		await taken();
		await viewAfter("the machine", () => open("far"), has("far/t1"));
		const live = shown.slice(from).filter((one) => one.kind === "live");
		assert.deepEqual(names(live[0]!), ["home", "new"]);
	});

	/** When the terminal `far/t1` of a view started: 0 is the one of the machine from before. */
	const startOf = (now: Live) => now.terminals.find((one) => one.address === "far/t1")?.created;
	const other = { name: "far", id: "another", state: "connected" };

	for (const slow of ["far", "slow"])
		it(`goes with its machine, whose terminals stay by their labels until those of the other one come, while ${slow} is slow`, async () => {
			const b = { name: "b", state: "connected" };
			core.machines = [...core.machines, b];
			core.terminals.push(terminal("b/t1"));
			core.documents.b = layout("of b", "t1");
			await viewAfter("the machine b", () => mock.timers.tick(ROUND_MS), has("b/t1"));
			const status = { state: "working", app: "pi" };
			core.emit({ seq: 2, type: "status", terminal: "far/t1", data: { status } });
			await taken();
			mock.timers.tick(GATHER_MS);

			const open = holdBack(slow);
			core.machines = [other, b, ...(slow === "far" ? [] : [{ name: slow, state: "connected" }])];
			const idle = { ...terminal("far/t1"), created_ms: 2, status: { state: "idle", app: "pi" } };
			core.terminals = [terminal("t1"), idle, terminal("b/t1")];
			core.documents.far = layout("new", "t1");
			core.versions.far = 1;
			const from = shown.length;
			await askedFor(slow, () => mock.timers.tick(ROUND_MS));
			await taken();
			core.emit({ seq: 3, type: "title", terminal: "far/t1", data: { title: "of the other one" } });
			core.emit({ seq: 4, type: "created", terminal: "far/t2", data: terminal("far/t2") });
			const write = () => core.write("", layout("mine", "t1"));
			await viewAfter("a change meanwhile", write, (now) => names(now)[0] === "mine");
			await taken();
			mock.timers.tick(GATHER_MS);
			const last = await viewAfter(
				"the other machine",
				() => open(slow),
				(now) => startOf(now) === 2,
			);
			assert.deepEqual(names(last), ["mine", "new", "of b"]);
			const between = shown.slice(from, shown.indexOf(last));
			assert.ok(between.length > 1);
			for (const one of between) {
				assert.ok(one.kind === "live");
				assert.deepEqual([startOf(one), names(one).slice(1)], [0, ["far/s", "of b"]]);
				assert.ok(!has("far/t2")(one) && one.terminals.every(({ title }) => title !== "of the other one"));
			}
			assert.equal(last.terminals.find((one) => one.address === "far/t1")?.group, "idle");
			assert.equal(core.versions.far, 1, "nothing was written");
		});

	it("never shows for the terminals of the machine that had the name when a new link began", async () => {
		await loseLink();
		await viewAfter("the new link", () => {}, has("far/t1"));
		const before = { machines: core.machines, terminals: core.terminals };
		const after = { machines: [other], terminals: [terminal("t1"), { ...terminal("far/t1"), created_ms: 2 }] };
		core.documents.far = layout("new", "t1");
		// The other machine comes between the first two answers of the link, whichever the follower asks for first.
		let isFirst = true;
		const answer = (key: "machines" | "terminals") => () => {
			const now = isFirst ? before : after;
			isFirst = false;
			return now[key];
		};
		Object.defineProperty(core, "machines", { get: answer("machines") });
		Object.defineProperty(core, "terminals", { get: answer("terminals") });
		const from = shown.length;
		await loseLink();
		await when("a view", () => shown.at(-1)?.kind === "live");
		mock.timers.tick(ROUND_MS);
		await when("the other machine", () => {
			const now = shown.at(-1);
			return now?.kind === "live" && startOf(now) === 2 && names(now)[1] === "new";
		});
		for (const one of shown.slice(from))
			assert.ok(one.kind !== "live" || startOf(one) === 2 || names(one)[1] !== "new");
	});

	it("takes no change that the person made for the terminals of the machine before", async () => {
		// The first change waits for its answer, and the others wait for it: a move of a space, then both once more.
		const first = Promise.withResolvers<void>();
		const slow = Promise.withResolvers<void>();
		core.docGate = (machine) => (machine === "far" ? first.promise : undefined);
		const change: Change = { kind: "close", views: ["far/t1"] };
		const changes: ReturnType<Layouts["arrange"]>[] = [];
		const ask = () =>
			changes.push(
				layouts.arrange({ kind: "tab", tab: "far/a", change }),
				layouts.arrange({ kind: "space", machine: "far", space: "far/s", before: null }),
			);
		await askedFor("far", ask);
		core.docGate = (machine) => (machine === "slow" ? slow.promise : undefined);
		core.machines = [other, { name: "slow", state: "connected" }];
		core.terminals = [terminal("t1"), { ...terminal("far/t1"), created_ms: 2 }];
		// The space that is moved is not the last one here, so a move would write.
		core.documents.far = { spaces: [...layout("new", "t1").spaces, { id: "s2", name: "more", tabs: [] }] };
		core.versions.far = 1;
		await askedFor("slow", () => mock.timers.tick(ROUND_MS));
		ask();
		await viewAfter(
			"the other machine",
			() => slow.resolve(),
			(now) => startOf(now) === 2,
		);
		first.resolve();
		for (const one of await Promise.all(changes)) assert.equal(one.kind, "refused");
		assert.equal(core.versions.far, 1, "nothing was written");
	});

	it("is not written to another machine that has its name before the window knows it", async () => {
		const open = holdBack("far");
		const change: Change = { kind: "close", views: ["far/t1"] };
		const changes: ReturnType<Layouts["arrange"]>[] = [];
		await askedFor("far", () => changes.push(layouts.arrange({ kind: "tab", tab: "far/a", change })));
		// Its layout has the same version. The time stands still, so the window does not ask who has the name.
		core.machines = [other];
		core.documents.far = layout("new", "t1");
		core.called.clear();
		open("far");
		assert.equal((await changes[0]!).kind, "refused");
		assert.ok(!core.called.has("doc.set"));
	});

	it("does not come back with a late answer, after its machine went and another one has its name", async () => {
		const open = holdBack("far");
		await askedFor("far", () => core.emit({ type: "doc" }));
		await replaceFar();
		open("far");
		const created = { seq: 2, type: "created", terminal: "t2", data: terminal("t2") };
		const later = await viewAfter("the next event", () => core.emit(created), has("t2"));
		assert.deepEqual(names(later), ["home", "new"]);
	});

	for (const method of ["doc.get", "doc.set"])
		it(`does not come back with the late ${method} of a change of the person, and the other machine keeps its own`, async () => {
			const gate = Promise.withResolvers<void>();
			core.docGate = (machine, asked) => (machine === "far" && asked === method ? gate.promise : undefined);
			core.called.clear();
			const change: Change = { kind: "close", views: ["far/t1"] };
			const done = layouts.arrange({ kind: "tab", tab: "far/a", change });
			await when("the call", () => core.called.has(method));
			await replaceFar();
			const from = shown.length;
			gate.resolve();
			assert.equal((await done).kind, "refused");
			assert.equal(core.versions.far, 1, "nothing was written");
			const newer = () => core.write("far", layout("newer", "t1"));
			await viewAfter("its next layout", newer, (now) => names(now)[1] === "newer");
			for (const one of shown.slice(from)) assert.ok(one.kind === "live" && names(one)[1] !== "old");
		});
});

describe("what the page is sent", () => {
	it("is nothing at rest, and one view for all changes of a moment while 26 agents work", async () => {
		const agents = Array.from({ length: 26 }, (_, index) => `t${index + 1}`);
		core.terminals = agents.map(terminal);
		core.documents = { "": layout("home", ...agents) };
		await viewAfter("the agents", follow, () => true);
		let seq = 1;
		const each = (type: string, data: (agent: string) => object) => {
			for (const agent of agents) core.emit({ seq: ++seq, type, terminal: agent, data: data(agent) });
		};
		const count = shown.length;

		core.emit({ type: "heartbeat" });
		each("title", (agent) => ({ title: `⠋ ${agent}` }));
		await taken();
		mock.timers.tick(GATHER_MS);
		core.called.clear();
		mock.timers.tick(ROUND_MS);
		await when("a round", () => core.called.has("machine.list"));
		await taken();
		assert.equal(shown.length, count, "at rest");

		for (const state of ["working", "idle", "working"]) each("status", () => ({ status: { state, app: "pi" } }));
		await taken();
		mock.timers.tick(GATHER_MS);
		assert.equal(shown.length, count + 1, "at work");
	});
});
