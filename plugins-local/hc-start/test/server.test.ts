// The server side against a stand-in core: owners only, no text of the page in a shell script, and one terminal for one
// start of the owner.

import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, isChordError, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { ids, owner, person, testPlugin } from "@earendil-works/pi-roam/v1/testing";
import { type CloseOrder, HcStart, HcStartActions, type StartOrder } from "../own.ts";
import { StandInCore } from "./stand-in-core.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let home: string;
let core: StandInCore;
let host: Awaited<ReturnType<typeof testPlugin>>;
let boss: PiRoamPrincipal;
const { HC_SOCKET, SHELL: shell, PI_CODING_AGENT_DIR, XDG_DATA_HOME } = process.env;
const before = { HC_SOCKET, SHELL: shell, PI_CODING_AGENT_DIR, XDG_DATA_HOME };

beforeEach(async () => {
	home = await mkdtemp(join(tmpdir(), "hc-start-"));
	ORDER = orderIn(home);
	core = new StandInCore();
	// The plugin finds the core here: never the real one.
	process.env.HC_SOCKET = join(home, "core.sock");
	process.env.SHELL = "/bin/bash";
	// The profile with the models of Pi: never the real one.
	process.env.PI_CODING_AGENT_DIR = home;
	// The shared file of the extension of Pi: never the real one.
	process.env.XDG_DATA_HOME = home;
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
const heldActions = (ctx: RootContext) => ctx.get(HcStartActions, {});

/** Runs `work` with the plugin's object as `principal` gets it. */
const as = <T>(
	principal: PiRoamPrincipal,
	work: (start: Awaited<ReturnType<typeof held>>, ctx: RootContext) => Promise<T>,
) => host.host.root(async (ctx) => work(await held(ctx), ctx), context, { principal });

/** Runs `work` with `HcStartActions` (no polled board) as `principal` gets it. */
const actionsAs = <T>(
	principal: PiRoamPrincipal,
	work: (actions: Awaited<ReturnType<typeof heldActions>>, ctx: RootContext) => Promise<T>,
) => host.host.root(async (ctx) => work(await heldActions(ctx), ctx), context, { principal });

let ORDER: StartOrder;
const orderIn = (folder: string): StartOrder => ({
	id: "0123456789abcdef0123456789abcdef",
	machine: null,
	space: "sp1",
	tab: null,
	split: "auto",
	beside: null,
	folder,
	program: "shell",
	model: null,
	level: null,
	name: "",
});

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

/** Opens the first terminal as `principal`. */
const openAs = (principal: PiRoamPrincipal) => actionsAs(principal, (actions, ctx) => actions.openFirst(ctx));

describe("the first terminal", () => {
	it("is one for two pages at once, and none after it, also when it ended or hc has forgotten it", async () => {
		core.layout = { version: 0, value: {} };
		await Promise.all([openAs(boss), openAs(boss)]);
		assert.equal(core.of("terminal.run").length, 1);
		core.terminals[0]!.state = "finished";
		assert.deepEqual(await openAs(boss), { kind: "had" });
		core.terminals.length = 0;
		core.layout = { version: 1, value: { spaces: [] } };
		assert.deepEqual(await openAs(boss), { kind: "had" });
		assert.equal(core.of("terminal.run").length, 1);
	});

	it("does not open for a person who is no owner", async () => {
		core.layout = { version: 0, value: {} };
		const leo = await person(host, { name: "Leo" }, context);
		await assert.rejects(openAs(leo), (error) => isChordError(error) && error.code === "forbidden");
		assert.deepEqual(core.calls, []);
	});
});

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
			await assert.rejects(
				actionsAs(principal, (actions, ctx) =>
					actions.startShell({ id: ORDER.id, beside: "t1", created: 1, side: "right" }, ctx),
				),
				forbidden,
			);
			await assert.rejects(
				actionsAs(principal, (actions, ctx) => actions.closeShell({ address: "t1", created: 1 }, ctx)),
				forbidden,
			);
		}
		assert.deepEqual(core.calls, [], "nothing reached hc");

		assert.deepEqual(await as(boss, (start, ctx) => start.start(ORDER, ctx)), { kind: "started", address: "t1" });
		await as(boss, (start, ctx) => start.close(QUESTION, ctx));
		assert.deepEqual(core.of("terminal.kill"), [{ terminal: "t1" }]);
	});
});

describe("the Pi of the install", () => {
	it("starts when the shell finds none, and only on this machine", async (t) => {
		const packages = join(home, "node_modules", "@earendil-works");
		const own = join(packages, "pi-coding-agent", "pi");
		await mkdir(join(packages, "pi-coding-agent"), { recursive: true });
		await writeFile(own, "");
		const entry = process.argv[1]!;
		process.argv[1] = join(packages, "pi-roam", "dist", "pi-roam.js");
		t.after(() => {
			process.argv[1] = entry;
		});
		core.missingPrograms.add("pi");
		core.machines = [{ name: "box", state: "connected", core: "c1" }];

		const offered = async (machine: string | null) => {
			const programs = await as(boss, (start, ctx) => start.programs({ machine }, ctx));
			return programs.kind === "read" && programs.programs.some(({ id }) => id === "pi");
		};
		assert.equal(await offered("box"), false);
		assert.equal(await offered(null), true);
		await as(boss, (start, ctx) => start.start({ ...ORDER, program: "pi" }, ctx));
		assert.ok((core.of("terminal.run")[0]?.argv as string[]).includes(own));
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
		const oddLocal = join(home, '$(touch x)\'; "`id`" & \\ ');
		await mkdir(oddLocal);
		const order = { ...ORDER, folder: oddLocal, program: "pi", model: "demo/one", level: "high" };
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
		assert.equal(run?.cwd, oddLocal);
		// Local folder check uses fs.stat directly, never spawning test -d through hc.
		const localFolderExecs = core.of("machine.exec").filter(({ argv }) => (argv as string[]).includes(oddLocal));
		assert.deepEqual(localFolderExecs, []);

		// Remote machines still check the folder with test -d as its own argv entry, never through a shell.
		core.machines = [{ name: "far", id: "a", state: "connected" }];
		const remote = { ...ORDER, id: "2".repeat(32), machine: "far", space: null, folder: ODD };
		assert.equal((await as(boss, (start, ctx) => start.start(remote, ctx))).kind, "started");
		const withFolder = core.of("machine.exec").filter(({ argv }) => (argv as string[]).join(" ").includes(ODD));
		assert.deepEqual(
			withFolder.map(({ argv }) => argv),
			[["test", "-d", ODD]],
		);
	});

	it("is no folder with a line break, no relative one, and no folder that is gone", async () => {
		const gone = join(home, "missing-dir");
		const plainFile = join(home, "not-a-dir");
		await writeFile(plainFile, "x");
		for (const [index, folder] of ["/srv\nid", "srv", "-rf", "", gone, plainFile].entries()) {
			const id = `${index}`.padEnd(32, "a");
			const ended = await as(boss, (start, ctx) => start.start({ ...ORDER, id, folder }, ctx));
			assert.deepEqual(ended.kind === "refused" && ended.why, "folder", folder);
		}
		core.machines = [{ name: "far", id: "a", state: "connected" }];
		core.missingFolders.add("/gone-remote");
		const remoteGone = { ...ORDER, id: "b".repeat(32), machine: "far", space: null, folder: "/gone-remote" };
		assert.deepEqual(await as(boss, (start, ctx) => start.start(remoteGone, ctx)), {
			kind: "refused",
			why: "folder",
			detail: "/gone-remote",
		});
		assert.deepEqual(core.of("terminal.run"), []);
	});
});

const SHELL = { status: null, pid: 7, foreground: { name: "bash", argv: ["/bin/bash"], pid: 7, cwd: "/srv" } };

describe("the first message of a thread", () => {
	it("retires the old coordinator's shell before resuming but leaves a running coordinator alone", async () => {
		const thread = { message: "continue", session: "/old.jsonl", coordinatorOf: "One" };
		const labels = { "herdr.space": "sp1", "skill.role": "coordinator" };
		const old = {
			...SHELL,
			address: "t1",
			state: "live",
			created_ms: 1,
			labels,
			argv: ["pi", "--session", thread.session, "--", "old"],
		};
		const live = { ...old, address: "t2", status: { app: "pi", state: "idle" }, argv: ["pi"] };
		core.terminals.push(old, live);
		await as(boss, (start, ctx) => start.start({ ...ORDER, program: "pi", thread }, ctx));
		assert.deepEqual(core.of("terminal.label"), [
			{ terminal: "t1", labels: { "skill.role": "retired-coordinator" } },
		]);
		assert.equal(live.labels["skill.role"], "coordinator");
		assert.ok(
			core.calls.findIndex(({ method }) => method === "terminal.label") <
				core.calls.findIndex(({ method }) => method === "terminal.run"),
		);
	});

	it("refuses to resume a session that a live agent names in desktop-chat", async () => {
		const thread = { message: "continue", session: "/old.jsonl", coordinatorOf: "One" };
		core.terminals.push({
			address: "t1",
			state: "live",
			labels: {},
			argv: ["pi"],
			status: { app: "pi", state: "idle" },
			records: { "desktop-chat": { title: "old", msg: thread.session } },
		});
		const result = await as(boss, (start, ctx) => start.start({ ...ORDER, program: "pi", thread }, ctx));
		assert.deepEqual(result, { kind: "refused", why: "session", detail: "" });
		assert.deepEqual(core.of("terminal.run"), []);
	});

	it("starts one terminal for two different orders to resume the same session", async () => {
		const thread = { message: "continue", session: "/old.jsonl", coordinatorOf: "One" };
		const order = { ...ORDER, program: "pi", thread };
		const both = await as(boss, (start, ctx) =>
			Promise.all([start.start(order, ctx), start.start({ ...order, id: "a".repeat(32) }, ctx)]),
		);
		assert.deepEqual(both, [
			{ kind: "started", address: "t1" },
			{ kind: "refused", why: "session", detail: "" },
		]);
		assert.equal(core.of("terminal.run").length, 1);
	});

	it("starts one coordinator for the order and a separate tab without the role for the next agent", async () => {
		const message = "--hello\n$(touch x)";
		const thread = { message, session: null, coordinatorOf: "One" };
		const order = { ...ORDER, program: "pi", thread };
		await as(boss, (start, ctx) => Promise.all([start.start(order, ctx), start.start(order, ctx)]));
		const other = { ...order, id: "a".repeat(32), thread: { ...thread, coordinatorOf: null } };
		await as(boss, (start, ctx) => start.start(other, ctx));
		const runs = core.of("terminal.run");
		const labels = runs.map((run) => run.labels as Record<string, string>);
		assert.deepEqual(
			labels.map((one) => one.where),
			["One / coordinator", undefined],
		);
		assert.deepEqual(
			labels.map((one) => one["herdr.space"]),
			["sp1", "sp1"],
		);
		assert.notEqual(labels[0]?.["herdr.tab"], labels[1]?.["herdr.tab"]);
		assert.deepEqual((runs[0]?.argv as string[]).slice(-2), ["--", message]);
	});

	it("resumes in the old space after its last pane closed, without treating the message as a file", async () => {
		core.layout = { version: 2, value: { spaces: [] } };
		const thread = { message: "@notes", session: "old", coordinatorOf: "One" };
		await as(boss, (start, ctx) => start.start({ ...ORDER, program: "pi", thread }, ctx));
		const [run] = core.of("terminal.run");
		assert.deepEqual((run?.argv as string[]).slice(-4), ["--session", "old", "--", " @notes"]);
		const labels = run?.labels as Record<string, string>;
		assert.equal(labels["herdr.space"], "sp1");
		assert.equal(labels.where, "One / coordinator");
		const fresh = { ...ORDER, id: "b".repeat(32), program: "pi", thread: { ...thread, session: null } };
		await as(boss, (start, ctx) => start.start(fresh, ctx));
		assert.deepEqual((core.of("terminal.run")[1]?.argv as string[]).slice(-2), ["--", " @notes"]);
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

describe("a start in a new space of another machine", () => {
	const there = (machine: string): StartOrder => ({ ...ORDER, machine, space: null, folder: "~" });

	it("runs there, in the home folder of that machine", async () => {
		core.machines = ["far", "near"].map((name) => ({ name, id: name, state: "connected" }));
		assert.deepEqual(await as(boss, (start, ctx) => start.start(there("far"), ctx)), {
			kind: "started",
			address: "far/t1",
		});
		assert.deepEqual(
			core.of("terminal.run").map(({ on, cwd, argv }) => ({ on, cwd, argv })),
			[{ on: "far", cwd: "/srv/far", argv: [] }],
		);
	});

	it("starts nothing below the home folder when that machine names none", async () => {
		core.machines = [{ name: "far", id: "far", state: "connected" }];
		core.noHome = true;
		const order = { ...there("far"), folder: "~/tmp" };
		const ended = await as(boss, (start, ctx) => start.start(order, ctx));
		assert.deepEqual(ended, { kind: "refused", why: "folder", detail: "~/tmp" });
		assert.deepEqual(core.of("terminal.run"), []);
	});

	it("starts nothing without a connection to it, and says so", async () => {
		core.machines = [{ name: "far", id: "far", state: "unreachable" }];
		const ended = await actionsAs(boss, (actions, ctx) => actions.start(there("far"), ctx));
		assert.deepEqual(ended, { kind: "refused", why: "machine", detail: "far" });
		assert.deepEqual(core.of("terminal.run"), []);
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
		// Another one gets the address between the two looks of the close, with the same program at the same point.
		core.answered = (method) => {
			if (method === "terminal.get") terminal.created_ms = 2;
		};
		assert.equal((await close()).kind, "refused");
		assert.deepEqual(core.of("terminal.kill"), []);

		core.answered = undefined;
		terminal.created_ms = 1;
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
	const closeShell = (created = 1) => as(boss, (start, ctx) => start.closeShell({ address: "t1", created }, ctx));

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

	it("ends no plain shell that got the address of the one that the window shows", async () => {
		await as(boss, (start, ctx) => start.start(ORDER, ctx));
		Object.assign(core.terminals[0]!, SHELL, { created_ms: 2 });
		assert.deepEqual(await closeShell(), { kind: "refused", why: "gone", detail: "" });
		assert.deepEqual(core.of("terminal.kill"), []);
	});

	/** `t1` in the tab `tb1`, started in one folder and now in another one, which it gives. */
	const besideShell = async () => {
		const now = join(home, "now");
		await mkdir(now);
		const pane = { id: "p1", type: "block", content: { terminal: "t1" } };
		const tab = (id: string, ...children: object[]) => ({
			id,
			name: "",
			root: { id: `r${id}`, type: "row", children },
		});
		const layoutOf = (...tabs: object[]) => ({ spaces: [{ id: "sp1", name: "One", folder: home, tabs }] });
		core.layout = { version: 3, value: layoutOf(tab("tb1", pane)) };
		core.terminals.push({
			address: "t1",
			argv: ["/bin/bash"],
			cwd: home,
			labels: { "herdr.space": "sp1", "herdr.tab": "tb1" },
			foreground: { ...SHELL.foreground, cwd: now },
			state: "live",
			created_ms: 1,
			turn: 0,
		});
		return { now, movedAway: layoutOf(tab("tb1"), tab("tb2", pane)) };
	};
	/** The terminals of each tab, in the order of the layout. */
	const terminalsByTab = ({ value } = core.layout) =>
		(value.spaces as { tabs: { root: object }[] }[]).flatMap(({ tabs }) =>
			tabs.map(({ root }) => [...JSON.stringify(root).matchAll(/"terminal":"(\w+)"/g)].map(([, name]) => name)),
		);
	const startShell = (id: string, side: "right" | "tab") =>
		actionsAs(boss, (actions, ctx) => actions.startShell({ id: id.repeat(32), beside: "t1", created: 1, side }, ctx));

	it("starts a shell in the folder where the terminal beside it is now, with few calls", async () => {
		const { now } = await besideShell();
		core.machines = [{ name: "far", id: "a", state: "connected" }];
		for (const [side, id, address] of [
			["right", "f", "t2"],
			["tab", "d", "t3"],
		] as const) {
			core.calls.length = 0;
			core.connections = 0;
			assert.deepEqual(await startShell(id, side), { kind: "started", address });
			assert.equal(core.connections, 1, "one connection");
			assert.ok(core.calls.length <= 7, `${core.calls.length} calls`);
			assert.ok(
				core.of("doc.get").every(({ on }) => on === null),
				"no other machine is waited for",
			);
			assert.equal(core.of("terminal.run")[0]?.cwd, now);
		}
		assert.deepEqual(terminalsByTab(), [["t1", "t2"], ["t3"]]);
	});

	it("starts one shell for one press that arrives twice, at once and after a restart of the Pi", async () => {
		await besideShell();
		const started = { kind: "started", address: "t2" };
		assert.deepEqual(await Promise.all([startShell("f", "right"), startShell("f", "right")]), [started, started]);
		await host.close(context);
		host = await testPlugin(ROOT, { kind: "server" }, context);
		boss = await owner(host, context);
		assert.deepEqual(await startShell("f", "right"), started);
		assert.equal(core.of("terminal.run").length, 1);
	});

	/** Runs `change` once, just after the core answered `method` when `test` holds. */
	const once = (method: string, change: () => void, test = () => true) => {
		core.answered = (answered) => {
			if (answered !== method || !test()) return;
			core.answered = undefined;
			change();
		};
	};
	/** Whether the call just answered was for the list of all terminals, not of those with a label. */
	const wasListed = () => core.calls.at(-1)?.params.labels === undefined;

	for (const side of ["right", "tab"] as const) {
		const isRefused = async () => {
			assert.equal((await startShell("f", side)).kind, "refused");
			assert.deepEqual(core.of("terminal.run"), []);
		};

		it(`starts nothing (${side}) when the terminal ends while the start looks at it`, async () => {
			await besideShell();
			once("terminal.get", () => {
				core.terminals.length = 0;
			});
			await isRefused();
		});

		for (const [when, method, test] of [
			["after the first look", "doc.get", undefined],
			["between the last list and the last layout", "terminal.list", wasListed],
		] as const)
			it(`starts nothing (${side}) when the terminal goes to another tab ${when}`, async () => {
				const { movedAway } = await besideShell();
				const move = () => {
					core.layout = { version: 4, value: movedAway };
				};
				once(method, move, test);
				await isRefused();
			});

		it(`starts nothing (${side}) when another machine with a terminal at the same place gets the name`, async () => {
			await besideShell();
			const [terminal] = core.terminals;
			assert(terminal);
			terminal.address = "far/t1";
			core.machines = [{ name: "far", id: "a", state: "connected" }];
			core.remoteLayouts.set("far", core.layout);
			once("terminal.get", () => Object.assign(terminal, { created_ms: 2, foreground: { name: "bash", cwd: "/" } }));
			const order = { id: "f".repeat(32), beside: "far/t1", created: 1, side };
			const ended = await actionsAs(boss, (actions, ctx) => actions.startShell(order, ctx));
			assert.equal(ended.kind, "refused");
			assert.deepEqual(core.of("terminal.run"), []);
		});

		it(`leaves the layout (${side}) of another machine that gets the name while the terminal starts`, async () => {
			await besideShell();
			core.terminals[0]!.address = "far/t1";
			core.remoteLayouts.set("far", core.layout);
			const start = (id: string) => {
				const order = { id: id.repeat(32), beside: "far/t1", created: 1, side };
				return actionsAs(boss, (actions, ctx) => actions.startShell(order, ctx));
			};
			// Without an id nobody can tell whether another machine got the name.
			core.machines = [{ name: "far", state: "connected" }];
			assert.deepEqual(await start("d"), { kind: "refused", why: "machine", detail: "far" });

			core.machines = [{ name: "far", id: "a", state: "connected" }];
			assert.equal((await start("e")).kind, "started");
			const placed = core.remoteLayouts.get("far");
			assert(placed);
			assert.deepEqual(terminalsByTab(placed), side === "tab" ? [["t1"], ["t2"]] : [["t1", "t2"]]);

			const theirs = {
				version: placed.version,
				value: { spaces: [{ id: "sp9", name: "Theirs", folder: "/", tabs: [] }] },
			};
			once("terminal.run", () => {
				core.machines = [{ name: "far", id: "b", state: "connected" }];
				core.remoteLayouts.set("far", theirs);
			});
			assert.equal((await start("f")).kind, "started");
			assert.deepEqual(core.remoteLayouts.get("far"), theirs);
		});
	}

	it("starts nothing from the form when the chosen terminal goes to another tab between the list and the layout", async () => {
		const { movedAway } = await besideShell();
		const move = () => {
			core.layout = { version: 4, value: movedAway };
		};
		// The page's board asks for that list too, before the start does.
		const hasBegun = () => core.of("terminal.list").some(({ labels }) => labels !== undefined);
		once("terminal.list", move, () => wasListed() && hasBegun());
		const order = { ...ORDER, tab: "tb1", split: "right", beside: "t1" } as const;
		assert.equal((await as(boss, (start, ctx) => start.start(order, ctx))).kind, "refused");
		assert.deepEqual(core.of("terminal.run"), []);
	});

	it("starts nothing when the folder of the terminal is gone", async () => {
		const { now } = await besideShell();
		await rm(now, { recursive: true });
		assert.deepEqual(await startShell("f", "right"), { kind: "refused", why: "folder", detail: now });
		assert.deepEqual(core.of("terminal.run"), []);
	});

	it("retries layout placement on a version conflict during a split", async () => {
		const dir = join(home, "conflict");
		await mkdir(dir);
		const pane = (id: string, terminal: string) => ({ id, type: "block", content: { terminal } });
		const tabWith = (name: string, ...children: object[]) => ({
			id: "tb1",
			name,
			root: { id: "r1", type: "row", children },
		});
		core.layout = {
			version: 4,
			value: { spaces: [{ id: "sp1", name: "One", folder: dir, tabs: [tabWith("Old", pane("p1", "t1"))] }] },
		};
		core.terminals.push({
			address: "t1",
			argv: ["/bin/bash"],
			cwd: dir,
			labels: { "herdr.space": "sp1", "herdr.tab": "tb1" },
			foreground: { ...SHELL.foreground, cwd: dir },
			state: "live",
			created_ms: 1,
			turn: 0,
		});
		core.rival = () => {
			core.layout = {
				version: 5,
				value: { spaces: [{ id: "sp1", name: "One", folder: dir, tabs: [tabWith("Rival", pane("p1", "t1"))] }] },
			};
		};
		const order = { id: "c".repeat(32), beside: "t1", created: 1, side: "right" } as const;
		assert.deepEqual(await actionsAs(boss, (actions, ctx) => actions.startShell(order, ctx)), {
			kind: "started",
			address: "t2",
		});
		const [space] = core.layout.value.spaces as { tabs: { name: string }[] }[];
		assert.equal(space?.tabs[0]?.name, "Rival", "kept rival's concurrent change");
		assert.deepEqual(terminalsByTab(), [["t1", "t2"]]);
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

		const order = { id: "f".repeat(32), beside: "t1", created: 1, side: "down" } as const;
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
			const order = { id: `${index}`.repeat(32), beside: "t1", created: 1, side: "down" } as const;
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

describe("the label where", () => {
	const whereOf = (labels: unknown) => (labels as Record<string, string>).where;

	it("is on the first terminal of a new space from its start, and on no other", async () => {
		const orders: StartOrder[] = [
			{ ...ORDER, id: "1".repeat(32), space: null },
			{ ...ORDER, id: "2".repeat(32), space: null, name: " review " },
			{ ...ORDER, id: "3".repeat(32) },
			{ ...ORDER, id: "4".repeat(32), tab: "tb1" },
		];
		core.layout = { version: 1, value: { spaces: [{ id: "sp1", name: "One", tabs: [{ id: "tb1", name: "" }] }] } };
		for (const order of orders)
			assert.equal((await as(boss, (start, ctx) => start.start(order, ctx))).kind, "started");
		const folder = basename(home);
		assert.deepEqual(
			core.of("terminal.run").map(({ labels }) => whereOf(labels)),
			[`${folder} / 1`, `${folder} / review`, undefined, undefined],
		);
	});

	it("goes in the call that sets the new place of a move, and stays off when hc refuses the move", async () => {
		const tab = (id: string, terminal: string) => {
			const root = { id, type: "row", children: [{ id: `p-${terminal}`, type: "block", content: { terminal } }] };
			return { id, name: "", root };
		};
		const spaces = [
			{ id: "sp1", name: "One", tabs: [tab("tb1", "t1")] },
			{ id: "sp2", name: "Two", tabs: [tab("tb2", "t2")] },
		];
		core.layout = { version: 1, value: { spaces } };
		const labels = { "herdr.space": "sp1", "herdr.tab": "tb1", where: "One / 1" };
		core.terminals.push({ address: "t1", labels, state: "live", created_ms: 1, turn: 0 });
		const order = { address: "t1", created: 1, tab: "tb1", toSpace: "sp2", toTab: "tb2" };
		const placeOf = (one: unknown) => {
			const { "herdr.space": space, "herdr.tab": tab, where } = one as Record<string, string>;
			return { space, tab, where };
		};
		const placements = () =>
			core
				.of("terminal.label")
				.map((params) => placeOf(params.labels))
				.filter(({ space }) => space === "sp2");
		core.answered = (method) => {
			// Another writer is faster at each try.
			if (method === "doc.get") core.layout = { ...core.layout, version: core.layout.version + 1 };
		};
		assert.equal((await as(boss, (start, ctx) => start.move(order, ctx))).kind, "refused");
		assert.deepEqual(placements(), [{ space: "sp2", tab: "tb2", where: "" }]);
		assert.deepEqual(placeOf(core.terminals[0]!.labels), { space: "sp1", tab: "tb1", where: undefined });

		core.answered = undefined;
		core.calls.length = 0;
		core.terminals[0]!.labels = labels;
		assert.deepEqual(await as(boss, (start, ctx) => start.move(order, ctx)), { kind: "changed" });
		assert.deepEqual(placements(), [{ space: "sp2", tab: "tb2", where: "" }]);
		assert.deepEqual(placeOf(core.terminals[0]!.labels), { space: "sp2", tab: "tb2", where: undefined });
	});
});

describe("a move", () => {
	it("leaves the layout of another machine that gets the name after the labels were set", async () => {
		const root = { id: "p1", type: "block", content: { terminal: "t1" } };
		const layoutWith = (name: string) => {
			const old = { id: "sp1", name, tabs: [{ id: "tb1", name, root }] };
			return { version: 2, value: { spaces: [old, { id: "sp2", name, tabs: [] }] } };
		};
		const labels = { "herdr.space": "sp1", "herdr.tab": "tb1" };
		core.terminals.push({ address: "far/t1", labels, state: "live", created_ms: 1, turn: 0 });
		core.machines = [{ name: "far", id: "a", state: "connected" }];
		core.remoteLayouts.set("far", layoutWith("Ours"));
		let isTheirs = false;
		let gotLabel = false;
		core.answered = (method) => {
			if (method !== "terminal.label") return;
			gotLabel ||= isTheirs;
			if (isTheirs) return;
			isTheirs = true;
			core.machines = [{ name: "far", id: "b", state: "connected" }];
			core.remoteLayouts.set("far", layoutWith("Theirs"));
		};
		const order = { address: "far/t1", created: 1, tab: "far/tb1", toSpace: "far/sp2", toTab: null };
		assert.equal((await as(boss, (start, ctx) => start.move(order, ctx))).kind, "refused");
		assert(isTheirs, "the other machine got the name");
		assert(!gotLabel, "their terminal gets no label");
		assert.deepEqual(core.remoteLayouts.get("far"), layoutWith("Theirs"));
	});
});
