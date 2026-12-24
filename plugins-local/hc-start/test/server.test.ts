// The server side against a stand-in core: owners only, no text of the page in a shell script, and one terminal for one
// start of the owner.

import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, isChordError, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { ids, owner, person, testPlugin } from "@earendil-works/pi-roam/v1/testing";
import { type CloseOrder, HcStart, type StartOrder } from "../own.ts";
import { StandInCore } from "./stand-in-core.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let home: string;
let core: StandInCore;
let host: Awaited<ReturnType<typeof testPlugin>>;
let boss: PiRoamPrincipal;
const { HC_SOCKET, SHELL, PI_CODING_AGENT_DIR } = process.env;
const before = { HC_SOCKET, SHELL, PI_CODING_AGENT_DIR };

beforeEach(async () => {
	home = await mkdtemp(join(tmpdir(), "hc-start-"));
	core = new StandInCore();
	// The plugin finds the core here: never the real one.
	process.env.HC_SOCKET = join(home, "core.sock");
	process.env.SHELL = "/bin/bash";
	// The profile with the models of Pi: never the real one.
	process.env.PI_CODING_AGENT_DIR = home;
	await writeFile(join(home, "settings.json"), JSON.stringify({ enabledModels: ["demo/one"] }));
	await core.listen(process.env.HC_SOCKET);
	host = await testPlugin(ROOT, { kind: "server" }, context);
	boss = await owner(host, context);
});

afterEach(async () => {
	await host.close(context);
	await core.close();
	await rm(home, { recursive: true, force: true });
	for (const [name, value] of Object.entries(before)) {
		if (value === undefined) delete process.env[name];
		else process.env[name] = value;
	}
});

type RootContext = Parameters<Parameters<typeof host.host.root>[0]>[0];
const held = (ctx: RootContext) => ctx.get(HcStart, {});

/** Runs `work` with the plugin's object as `principal` gets it. */
const as = <T>(
	principal: PiRoamPrincipal,
	work: (start: Awaited<ReturnType<typeof held>>, ctx: RootContext) => Promise<T>,
) => host.host.root(async (ctx) => work(await held(ctx), ctx), context, { principal });

const ORDER: StartOrder = {
	id: "0123456789abcdef0123456789abcdef",
	machine: null,
	space: "sp1",
	tab: null,
	split: "auto",
	beside: null,
	folder: "/srv",
	program: "shell",
	model: null,
	level: null,
	name: "",
};

/** What the page's question before a close names, for the terminal of `ORDER`. */
const QUESTION: CloseOrder = {
	names: "all",
	address: "t1",
	created: 1,
	program: "bash",
	state: "",
	turn: 0,
	helpers: [],
};

describe("who may start and end a terminal", () => {
	it("is an owner, and not another person or a session's agent", async () => {
		const others: PiRoamPrincipal[] = [
			await person(host, { name: "Leo" }, context),
			{ kind: "worker", session: ids.session("s1") },
		];
		for (const principal of others) {
			const forbidden = (error: unknown) => isChordError(error) && error.code === "forbidden";
			await assert.rejects(
				as(principal, (start, ctx) => start.start(ORDER, ctx)),
				forbidden,
			);
			await assert.rejects(
				as(principal, (start, ctx) => start.close(QUESTION, ctx)),
				forbidden,
			);
		}
		assert.deepEqual(core.calls, [], "nothing reached hc");

		assert.deepEqual(await as(boss, (start, ctx) => start.start(ORDER, ctx)), { kind: "started", address: "t1" });
		await as(boss, (start, ctx) => start.close(QUESTION, ctx));
		assert.deepEqual(core.of("terminal.kill"), [{ terminal: "t1" }]);
	});
});

describe("what reaches a shell", () => {
	const ODD = `/srv/$(touch x)'; "\`id\`" & \\ `;

	it("is no program outside the list, and no option that the program does not offer", async () => {
		for (const [index, wrong] of [
			{ program: "bash -c id" },
			{ program: "/bin/sh" },
			{ program: "pi", model: "--dangerously" },
			{ program: "pi", level: "$(id)" },
		].entries()) {
			const id = `${index}`.padEnd(32, "0");
			const ended = await as(boss, (start, ctx) => start.start({ ...ORDER, ...wrong, id }, ctx));
			assert.equal(ended.kind, "refused", JSON.stringify(wrong));
		}
		assert.deepEqual(core.of("terminal.run"), []);
	});

	it("is no text of the page: a folder and the options are arguments of their own", async () => {
		const order = { ...ORDER, folder: ODD, program: "pi", model: "demo/one", level: "high" };
		assert.equal((await as(boss, (start, ctx) => start.start(order, ctx))).kind, "started");
		const [run] = core.of("terminal.run");
		const argv = run?.argv as string[];
		const [, extension = ""] = argv.splice(argv.indexOf("--extension"), 2);
		assert.notEqual(await readFile(extension, "utf8"), "");
		assert.deepEqual(argv, [
			"/bin/bash",
			"-ic",
			'"$@"; exec "$0" -i',
			"/bin/bash",
			"pi",
			"--model",
			"demo/one",
			"--thinking",
			"high",
		]);
		assert.equal(run?.cwd, ODD);
		const withFolder = core.of("machine.exec").filter(({ argv }) => (argv as string[]).join(" ").includes(ODD));
		assert.deepEqual(
			withFolder.map(({ argv }) => argv),
			[["test", "-d", ODD]],
		);
	});

	it("is no folder with a line break, and no relative one", async () => {
		for (const folder of ["/srv\nid", "srv", "-rf", ""]) {
			const id = Buffer.from(folder.padEnd(16)).toString("hex").slice(0, 32);
			const ended = await as(boss, (start, ctx) => start.start({ ...ORDER, id, folder }, ctx));
			assert.deepEqual(ended.kind === "refused" && ended.why, "folder", folder);
		}
		assert.deepEqual(core.of("terminal.run"), []);
	});
});

describe("a start that is sent twice", () => {
	it("starts one terminal, also when both calls run at once", async () => {
		const both = await as(boss, (start, ctx) => Promise.all([start.start(ORDER, ctx), start.start(ORDER, ctx)]));
		assert.deepEqual(both, [
			{ kind: "started", address: "t1" },
			{ kind: "started", address: "t1" },
		]);
		assert.equal(core.of("terminal.run").length, 1);
	});

	it("starts nothing again when the link to hc was lost before its answer", async () => {
		core.loseRuns = true;
		const first = await as(boss, (start, ctx) => start.start(ORDER, ctx));
		assert.equal(first.kind === "refused" && first.why, "unknown");
		core.loseRuns = false;
		core.loseLookups = true;
		const second = await as(boss, (start, ctx) => start.start(ORDER, ctx));
		assert.equal(second.kind === "refused" && second.why, "unknown");
		core.loseLookups = false;
		const third = await as(boss, (start, ctx) => start.start(ORDER, ctx));
		assert.deepEqual(third, { kind: "started", address: "t1" });
		assert.equal(core.of("terminal.run").length, 1);
	});

	it("starts nothing again after a restart of the Pi", async () => {
		await as(boss, (start, ctx) => start.start(ORDER, ctx));
		await host.close(context);
		host = await testPlugin(ROOT, { kind: "server" }, context);
		boss = await owner(host, context);
		const again = await as(boss, (start, ctx) => start.start(ORDER, ctx));
		assert.deepEqual(again, { kind: "started", address: "t1" });
		assert.equal(core.of("terminal.run").length, 1);
	});
});

describe("a close", () => {
	it("is refused when the program or the turn changed since the question", async () => {
		await as(boss, (start, ctx) => start.start(ORDER, ctx));
		const [terminal] = core.terminals;
		assert(terminal);
		const close = () => as(boss, (start, ctx) => start.close(QUESTION, ctx));
		const changed = { kind: "refused", why: "changed", detail: "" };

		terminal.foreground = { name: "sleep" };
		assert.deepEqual(await close(), changed);
		terminal.foreground = { name: "bash" };
		terminal.turn = 1;
		assert.deepEqual(await close(), changed);
		assert.deepEqual(core.of("terminal.kill"), []);

		terminal.turn = 0;
		assert.deepEqual(await close(), { kind: "changed" });
		assert.deepEqual(core.of("terminal.kill"), [{ terminal: "t1" }]);
	});

	it("of whatever runs in a terminal is refused for another terminal at its address", async () => {
		await as(boss, (start, ctx) => start.start(ORDER, ctx));
		const close = (created: number) =>
			as(boss, (start, ctx) => start.close({ names: "terminal", address: "t1", created }, ctx));
		assert.deepEqual(await close(2), { kind: "refused", why: "gone", detail: "" });
		assert.deepEqual(core.of("terminal.kill"), []);

		assert.deepEqual(await close(1), { kind: "changed" });
		assert.deepEqual(core.of("terminal.kill"), [{ terminal: "t1" }]);
	});
});

describe("a key of another page", () => {
	const SHELL = { status: null, pid: 7, foreground: { name: "bash", argv: ["/bin/bash"], pid: 7, cwd: "/srv" } };
	const closeShell = () => as(boss, (start, ctx) => start.closeShell({ address: "t1" }, ctx));

	it("closes a plain shell at once, and asks when anything else runs there now, or when hc does not say", async () => {
		await as(boss, (start, ctx) => start.start(ORDER, ctx));
		const [terminal] = core.terminals;
		assert(terminal);
		for (const busy of [
			{ status: { app: "pi", state: "idle" } },
			{ foreground: { name: "sleep", argv: ["sleep", "9"], pid: 8, cwd: "/srv" } },
			{ foreground: { ...SHELL.foreground, argv: ["/bin/bash", "-ic", "pi"] } },
			// A shell that a program such as sudo started.
			{ foreground: { ...SHELL.foreground, pid: 8 } },
			{ foreground: null },
		]) {
			Object.assign(terminal, SHELL, busy);
			assert.deepEqual(await closeShell(), { kind: "asks" }, JSON.stringify(busy));
		}
		Object.assign(terminal, SHELL);
		core.terminals.push({ ...terminal, address: "t2", parent: "t1", die_with_parent: true });
		assert.deepEqual(await closeShell(), { kind: "asks" }, "a helper would end too");
		assert.deepEqual(core.of("terminal.kill"), []);

		core.terminals.pop();
		assert.deepEqual(await closeShell(), { kind: "changed" });
		assert.deepEqual(core.of("terminal.kill"), [{ terminal: "t1" }]);
	});

	it("starts a shell in the folder where the terminal beside it is now", async () => {
		await as(boss, (start, ctx) => start.start(ORDER, ctx));
		const [terminal] = core.terminals;
		assert(terminal);
		Object.assign(terminal, SHELL, { labels: { "herdr.space": "sp1", "herdr.tab": "tb1" } });
		terminal.foreground = { ...SHELL.foreground, cwd: "/opt" };
		const order = { id: "f".repeat(32), beside: "t1", side: "right" } as const;
		assert.deepEqual(await as(boss, (start, ctx) => start.startShell(order, ctx)), {
			kind: "started",
			address: "t2",
		});
		assert.equal(core.of("terminal.run").at(-1)?.cwd, "/opt");
	});
});

describe("a pane with parts of a newer Herdr", () => {
	it("keeps them when it goes beside the pane that was split, and when it moves to another tab", async () => {
		await as(boss, (start, ctx) => start.start(ORDER, ctx));
		const [terminal] = core.terminals;
		assert(terminal);
		terminal.labels = { "herdr.space": "sp1", "herdr.tab": "tb1" };
		const pane = (id: string, terminal: string) => ({ id, type: "block", content: { terminal } });
		const own = { ...pane("p2", "t2"), title: "mine", children: [{ id: "p1", mod: 1 }], widget: "yes" };
		const tab = (id: string, ...children: object[]) => ({
			id,
			name: id,
			root: { id: `r${id}`, type: "row", children },
		});
		// A Herdr window was faster, and placed the new terminal at the end.
		const tabs = [tab("tb1", pane("p1", "t1"), pane("p3", "t3"), own), tab("tb2", pane("p4", "t4"))];
		core.layout = { version: 1, value: { spaces: [{ id: "sp1", name: "One", folder: "/", tabs }] } };

		const order = { id: "f".repeat(32), beside: "t1", side: "down" } as const;
		await as(boss, (start, ctx) => start.startShell(order, ctx));
		const [first] = (
			core.layout.value.spaces as { tabs: { root: { children: { type: string; children?: object[] }[] } }[] }[]
		)[0]!.tabs;
		const column = first!.root.children.find(({ type }) => type === "column");
		assert.deepEqual(column?.children, [pane("p1", "t1"), own]);

		Object.assign(core.terminals[1]!, { labels: { "herdr.space": "sp1", "herdr.tab": "tb1" } });
		const move = { address: "t2", created: 1, tab: "tb1", toSpace: "sp1", toTab: "tb2" };
		assert.deepEqual(await as(boss, (start, ctx) => start.move(move, ctx)), { kind: "changed" });
		const [, second] = (core.layout.value.spaces as { tabs: object[] }[])[0]!.tabs;
		assert.deepEqual(second, tab("tb2", pane("p4", "t4"), own));
	});

	it("is in one place only after a move out of a tab that it is the whole tree of", async () => {
		await as(boss, (start, ctx) => start.start(ORDER, ctx));
		const own = { id: "p1", type: "block", content: { terminal: "t1" }, widget: "yes" };
		const other = { id: "p2", type: "block", content: { terminal: "t2" } };
		const tabs = [
			{ id: "tb1", name: "", root: own },
			{ id: "tb2", name: "", root: { id: "r", type: "row", children: [other] } },
		];
		core.layout = { version: 1, value: { spaces: [{ id: "sp1", name: "One", folder: "/", tabs }] } };
		const move = { address: "t1", created: 1, tab: "tb1", toSpace: "sp1", toTab: "tb2" };
		assert.deepEqual(await as(boss, (start, ctx) => start.move(move, ctx)), { kind: "changed" });
		const [space] = core.layout.value.spaces as { tabs: object[] }[];
		assert.deepEqual(space?.tabs, [{ ...tabs[1], root: { ...tabs[1]!.root, children: [other, own] } }]);
	});

	it("floats on after a split or a move that takes the tiled pane below it", async () => {
		await as(boss, (start, ctx) => start.start(ORDER, ctx));
		core.terminals[0]!.labels = { "herdr.space": "sp1", "herdr.tab": "tb1" };
		const pane = (id: string) => ({ id: `p${id}`, type: "block", content: { terminal: `t${id}` } });
		const floating = [{ id: "f4", content: { terminal: "t4" }, edge: "left" }];
		const row = (id: string, ...children: object[]) => ({ id, type: "row", children });
		const first = { id: "tb1", name: "", root: row("r1", pane("1")) };
		const last = { id: "tb2", name: "", root: row("r2", pane("3")) };
		const layoutOf = (...tabs: object[]) => ({ spaces: [{ id: "sp1", name: "One", folder: "/", tabs }] });
		const over = {
			"the tab": { id: "tb3", name: "", root: row("r3", pane("2")), floating },
			"its root": { id: "tb3", name: "", root: { ...row("r3", pane("2")), floating } },
			"a part of it": { id: "tb3", name: "", root: row("r3", { ...row("r4", pane("2")), floating }) },
		};
		for (const [index, [what, tab]] of Object.entries(over).entries()) {
			core.terminals.length = 1;
			core.layout = { version: 1, value: layoutOf(first, last) };
			const placed = layoutOf(first, last, tab);
			// Another window was faster, and gave the new terminal a tab of its own.
			core.rival = () => {
				core.layout = { version: 2, value: placed };
			};
			const order = { id: `${index}`.repeat(32), beside: "t1", side: "down" } as const;
			assert.equal((await as(boss, (start, ctx) => start.startShell(order, ctx))).kind, "started");
			assert.deepEqual(core.layout.value, placed, `a split, over ${what}`);

			core.terminals[1]!.labels = { "herdr.space": "sp1", "herdr.tab": "tb3" };
			const move = { address: "t2", created: 1, tab: "tb3", toSpace: "sp1", toTab: "tb2" };
			const moved = await as(boss, (start, ctx) => start.move(move, ctx));
			assert.deepEqual(moved, { kind: "refused", why: "floating", detail: "" }, `a move, over ${what}`);
			assert.deepEqual(core.layout.value, placed, `a move, over ${what}`);
		}
	});
});

describe("the close of a tab", () => {
	const named = (address: string, changes: Partial<CloseOrder> = {}) =>
		({ ...QUESTION, address, ...changes }) as CloseOrder;
	const closeTab = (...terminals: CloseOrder[]) =>
		as(boss, (start, ctx) => start.closeTab({ tab: "tb1", terminals }, ctx));
	const changed = { kind: "refused", why: "changed", detail: "" };

	beforeEach(async () => {
		for (const digit of "1234") {
			const id = digit.padEnd(32, "0");
			await as(boss, (start, ctx) => start.start({ ...ORDER, id }, ctx));
		}
		for (const [index, terminal] of core.terminals.entries())
			terminal.labels = { "herdr.space": "sp1", "herdr.tab": index === 3 ? "tb2" : "tb1" };
	});

	it("ends nothing when a terminal is not in the question, or changed since", async () => {
		const [, second, third] = core.terminals;
		assert(second && third);
		assert.deepEqual(await closeTab(named("t1"), named("t2")), changed);
		assert.deepEqual(await closeTab(named("t1"), named("t2"), named("t3"), named("t4")), changed);
		third.foreground = { name: "sleep" };
		assert.deepEqual(await closeTab(named("t1"), named("t2"), named("t3")), changed);
		third.foreground = { name: "bash" };
		second.created_ms = 2;
		assert.deepEqual(await closeTab(named("t1"), named("t2"), named("t3")), changed);
		// Also "whatever runs in them" is an order for the named terminals only.
		const whatever = (address: string): CloseOrder => ({ names: "terminal", address, created: 1 });
		assert.deepEqual(await closeTab(whatever("t1"), whatever("t3")), changed);
		assert.deepEqual(core.of("terminal.kill"), []);
	});

	it("leaves a terminal that changed while the first ones ended", async () => {
		const [, , third] = core.terminals;
		assert(third);
		core.killed = (address) => {
			if (address === "t2") third.turn = 1;
		};
		assert.deepEqual(await closeTab(named("t1"), named("t2"), named("t3")), changed);
		assert.deepEqual(core.of("terminal.kill"), [{ terminal: "t1" }, { terminal: "t2" }]);
	});

	it("ends the terminals of the question, and a helper with the one that started it", async () => {
		const [, second] = core.terminals;
		assert(second);
		Object.assign(second, { parent: "t1", die_with_parent: true });
		assert.deepEqual(await closeTab(named("t2"), named("t1", { helpers: ["t2"] }), named("t3")), { kind: "changed" });
		assert.deepEqual(core.of("terminal.kill"), [{ terminal: "t1" }, { terminal: "t3" }]);
	});
});

describe("a rename", () => {
	it("keeps what another writer changed in the layout at the same moment", async () => {
		await as(boss, (start, ctx) => start.start(ORDER, ctx));
		const layoutWith = (space: string, tab: string) => {
			const root = { id: "r1", type: "row", children: [{ id: "p1", type: "block", content: { terminal: "t1" } }] };
			return { spaces: [{ id: "sp1", name: space, folder: "/", tabs: [{ id: "tb1", name: tab, root }] }] };
		};
		core.layout = { version: 7, value: layoutWith("One", "") };
		core.rival = () => {
			core.layout = { version: 8, value: layoutWith("Theirs", "") };
		};
		const order = { address: "t1", created: 1, tab: "tb1", name: "mine" };
		assert.deepEqual(await as(boss, (start, ctx) => start.rename(order, ctx)), { kind: "changed" });
		assert.deepEqual(core.layout, { version: 9, value: layoutWith("Theirs", "mine") });
	});
});
