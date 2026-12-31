// The plugin with its own engine, on a computer that has only a scripted `hc` and one session of Pi: no Herdr home, and
// no file of the Herdr app. Each test types and answers only in a temporary folder.
import assert from "node:assert/strict";
import { type ChildProcess, execFile, execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import {
	appendFile,
	mkdir,
	mkdtemp,
	readdir,
	readFile,
	rename,
	rm,
	symlink,
	truncate,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { afterEach, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { BACKGROUND_CONTEXT as context, sleep, until } from "@earendil-works/pi-roam/v1";
import { owner, type TestServer, within } from "@earendil-works/pi-roam/v1/testing";
import { isCommandr } from "../commandr.ts";
import { HcInbox, HcList, HcThread, HcTimeline, type Row } from "../own.ts";
import { chatServer, engineIn } from "./chat-server.ts";

const execFileAsync = promisify(execFile);

const SESSION = "0199-pi-1";
const REQUEST = `req_${"a".repeat(32)}`;

/** What the engine reads of the environment. No test reads the owner's own files. */
const NAMES = ["PATH", "HOME", "HERDR_CHAT_REQUESTS_DIR", "HERDR_APP_HOME", "XDG_CONFIG_HOME", "PI_CODING_AGENT_DIR"];
const before = new Map(NAMES.map((name) => [name, process.env[name]]));

let base: string;
let session: string;
let host: TestServer;
let engines: ChildProcess[];

const now = () => new Date().toISOString();
const message = (id: string, message: object) => ({ type: "message", id, timestamp: now(), message });
const write = (rows: readonly object[]) => appendFile(session, rows.map((row) => `${JSON.stringify(row)}\n`).join(""));

/** Writes a file that a program reads meanwhile: that one never finds half of it. */
const replace = async (path: string, value: object) => {
	await writeFile(`${path}.new`, JSON.stringify(value), { mode: 0o600 });
	await rename(`${path}.new`, path);
};

/**
 * Writes what `hc` says: the terminal `t7` with the session, in `status`, and a text that a person did not send. `pid`: the
 * process in front; `writer`: the one that the record of the Pi names.
 */
const terminal = (
	status: object,
	draft?: string,
	record = { title: SESSION, msg: session },
	{ pid = 11, writer = 11, role = "", mismatch = false } = {},
) =>
	replace(join(base, "state.json"), {
		mismatch,
		drafts: draft === undefined ? {} : { t7: { text: draft, lastKey: Date.now() - 61_000 } },
		terminals: [
			{
				address: "t7",
				id: "x",
				state: "live",
				created_ms: 1,
				pid: 10,
				cwd: "/work",
				name: "worker-7",
				title: "Beds",
				labels: { "herdr.space": "s1", "skill.role": role },
				turn: 1,
				foreground: { pid, name: "pi", argv: ["pi"], cwd: "/work" },
				status: { app: "pi", ...status },
				records: {
					"desktop-chat": { ...record, app: "pi" },
					"pi-process": { title: record.title, msg: `${writer}`, app: "pi" },
				},
			},
		],
	});

/** Another session with a file, as the record of its Pi names it. */
const newSession = async () => {
	const next = { title: "0199-pi-2", msg: session.replace("s.jsonl", "s2.jsonl") };
	const rows = [
		{ type: "session", id: next.title, timestamp: now(), cwd: "/work" },
		message("a", { role: "user", content: "Prune the trees" }),
	];
	await writeFile(next.msg, rows.map((row) => `${JSON.stringify(row)}\n`).join(""));
	return next;
};

/** Whether a row shows exactly `text`. */
const says = (rows: readonly Row[], text: string) =>
	rows.some(({ item }) => (item.kind === "message" || item.kind === "prompt") && item.text === text);

/** The calls of `hc` that typed something. */
const typed = async () =>
	(await readFile(join(base, "state.json.typed"), "utf8").catch(() => "")).split("\n").filter(Boolean);

/** An engine of its own, as another program runs one: its lines, and a way to answer. */
const engine = () => {
	const child = spawn(process.execPath, [join(engineIn(base), "main.mjs"), "stream", "t7"], {
		stdio: ["pipe", "pipe", "ignore"],
	});
	engines.push(child);
	const lines: {
		readonly type?: string;
		readonly id?: string;
		readonly item?: string;
		readonly result?: string;
		readonly reason?: string;
		readonly way?: string;
		readonly session?: string;
		readonly digest?: string;
		readonly can_send?: boolean;
	}[] = [];
	createInterface({ input: child.stdout }).on("line", (line) => lines.push(JSON.parse(line)));
	const line = async (type: string, session?: string) => {
		for (let tries = 0; tries < 200; tries++) {
			const found = lines.find((each) => each.type === type && (session ?? each.session) === each.session);
			if (found !== undefined) return found;
			await sleep(50, context);
		}
		throw new Error(`no line ${type}: ${JSON.stringify(lines)}`);
	};
	return { child, line };
};

beforeEach(async () => {
	engines = [];
	base = await mkdtemp(join(tmpdir(), "hc-chat-"));
	const home = join(base, "home");
	const sessions = join(home, ".pi/agent/sessions/--work--");
	session = join(sessions, "s.jsonl");
	for (const folder of [sessions, join(base, "bin")]) await mkdir(folder, { recursive: true });
	await mkdir(join(base, "requests"), { mode: 0o700 });
	const script = fileURLToPath(new URL("stand-in-hc.mjs", import.meta.url));
	const hc = `#!/bin/sh\nexec '${process.execPath}' '${script}' '${base}/state.json' "$@"\n`;
	await writeFile(join(base, "bin/hc"), hc, { mode: 0o755 });
	await write([
		{ type: "session", id: SESSION, timestamp: now(), cwd: "/work" },
		message("a", { role: "user", content: "Plant the beds" }),
		message("b", { role: "assistant", stopReason: "stop", content: [{ type: "text", text: "Done." }] }),
	]);
	await terminal({ state: "idle" });
	for (const name of NAMES) delete process.env[name];
	process.env.PATH = `${join(base, "bin")}:${before.get("PATH")}`;
	process.env.HOME = home;
	process.env.HERDR_CHAT_REQUESTS_DIR = join(base, "requests");
	host = await chatServer(base);
});

afterEach(async () => {
	for (const engine of engines) engine.kill();
	await host?.close(context);
	for (const [name, value] of before)
		if (value === undefined) delete process.env[name];
		else process.env[name] = value;
	await rm(base, { recursive: true, force: true });
});

describe("a computer without the Herdr app", () => {
	it("has the list, the chat and the prompts of a session of Pi", async () => {
		await host.host.root(
			async (ctx) => {
				const { inbox } = await ctx.get(HcInbox, {});
				const list = await until(inbox, (now) => now.kind !== "reading", within("the list", ctx));
				assert.ok(list.kind === "list", JSON.stringify(list));
				assert.deepEqual(
					list.agents.map(({ address, name, program, space }) => [address, name, program, space]),
					[["t7", "worker-7", "pi", "Garden"]],
				);
				const { head, list: rows } = await ctx.get(HcThread, { address: "t7" });
				const { session, write } = await until(head, (now) => now.link === "live", within("the chat", ctx));
				assert.deepEqual([session, write], [SESSION, "yes"]);
				const shown = await until(rows, (now) => now.rows.length === 2, within("the rows", ctx));
				assert.deepEqual(
					shown.rows.map(({ item }) => (item.kind === "message" || item.kind === "prompt") && item.text),
					["Done.", "Plant the beds"],
				);
				const { timeline } = await ctx.get(HcTimeline, { address: "t7" });
				const { prompts } = await until(timeline, (now) => now.link === "live", within("the prompts", ctx));
				assert.deepEqual(
					prompts.map(({ text, state, reply }) => [text, state, reply]),
					[["Plant the beds", "done", "Done."]],
				);
			},
			context,
			{ principal: await owner(host, context) },
		);
		const made = await readdir(join(base, "home"), { recursive: true });
		assert.deepEqual(
			made.filter((path) => path.includes("herdr")),
			[],
			"nothing was made for or by the Herdr app",
		);
	});
});

describe("a text for the agent", () => {
	it("stays out of an unfinished Pi input even after hc stops waiting for it", async () => {
		await terminal({ state: "idle" }, "unfinished note\n─────────────\n");
		await host.host.root(
			async (ctx) => {
				const { head, send } = await ctx.get(HcThread, { address: "t7" });
				const { session } = await until(head, (now) => now.link === "live", within("the chat", ctx));
				const held = await send({ session, text: "Water them", when: "idle" }, ctx);
				assert.deepEqual([held.result, held.why], ["refused", "bridge"]);
				assert.deepEqual(await typed(), []);
				await terminal({ state: "idle" });
				const sent = await send({ session, text: "Water them", when: "idle" }, ctx);
				assert.equal(sent.result, "accepted", sent.reason);
				const calls = await typed();
				assert.equal(calls.length, 1);
				assert.match(calls[0] ?? "", /"send".*"t7"/);
			},
			context,
			{ principal: await owner(host, context) },
		);
	});
});

describe("a text for a coordinator", () => {
	it("goes only to one that leads now, into an empty input, also while it works, and other texts go to each agent", async () => {
		await host.host.root(
			async (ctx) => {
				const { head, send } = await ctx.get(HcThread, { address: "t7" });
				const { session } = await until(head, (now) => now.link === "live", within("the chat", ctx));
				const text = { session, text: "Water them", to: "coordinator" } as const;
				await terminal({ state: "idle" }, undefined, undefined, { role: "retired-coordinator" });
				const retired = await send(text, ctx);
				assert.equal(retired.result, "refused");
				assert.ok(retired.reason);
				assert.deepEqual(await typed(), []);
				assert.equal((await send({ session, text: "By hand" }, ctx)).result, "accepted");
				for (const state of ["idle", "working"]) {
					await terminal({ state }, "unfinished note", undefined, { role: "coordinator" });
					const held = await send(text, ctx);
					assert.equal(held.result, "refused", state);
					assert.ok(held.reason);
				}
				assert.equal((await typed()).length, 1);
				await terminal({ state: "working" }, undefined, undefined, { role: "coordinator" });
				assert.equal((await send(text, ctx)).result, "accepted");
				assert.deepEqual(
					(await typed()).map((line) => JSON.parse(line).at(-1)),
					["By hand", "Water them"],
				);
			},
			context,
			{ principal: await owner(host, context) },
		);
	});
});

describe("the coordinators that can take a text", () => {
	it("are not those whose program takes none on another computer", async () => {
		const path = join(base, "state.json");
		await terminal({ state: "idle" }, undefined, undefined, { role: "coordinator" });
		const { terminals, ...state } = JSON.parse(await readFile(path, "utf8"));
		await replace(path, { ...state, terminals: [...terminals, { ...terminals[0], address: "laptop/t7" }] });
		await host.host.root(
			async (ctx) => {
				const { agents } = await ctx.get(HcList, {});
				const addresses = ["t7", "laptop/t7"];
				const { rows } = await until(
					agents,
					(now) => addresses.every((address) => now.rows.some((row) => row.address === address)),
					within("the agents", ctx),
				);
				const takes = (address: string) => rows.find((row) => row.address === address)?.takesText;
				assert.equal(takes("t7"), true);
				assert.equal(takes("laptop/t7"), false);
			},
			context,
			{ principal: await owner(host, context) },
		);
	});
});

describe("a terminal whose agent names no session", () => {
	/** Changes the terminal as `hc` does when `name` runs in front with `status` and without a record. */
	const runs = async (pid: number, name: string, status: object | null) => {
		const path = join(base, "state.json");
		const { terminals, ...state } = JSON.parse(await readFile(path, "utf8"));
		const foreground = { pid, name, argv: [name], cwd: "/work" };
		await replace(path, { ...state, terminals: [{ ...terminals[0], foreground, status, records: {} }] });
	};
	const IDLE = { app: "pi", state: "idle" };

	it("takes no text until an agent there names its session", async () => {
		await host.host.root(
			async (ctx) => {
				const { head, send } = await ctx.get(HcThread, { address: "t7" });
				const { session: first } = await until(head, (now) => now.write === "yes", within("the chat", ctx));
				await runs(10, "bash", null);
				await until(head, (now) => now.write === "unsupported_agent", within("the shell", ctx));
				assert.equal((await send({ session: first, text: "Water them" }, ctx)).result, "refused");
				assert.deepEqual(await typed(), []);
				// The same Pi after `fg`.
				await runs(11, "pi", IDLE);
				await until(head, (now) => now.write === "no_record", within("the Pi without a name", ctx));
				await terminal({ state: "idle" });
				await until(head, (now) => now.write === "yes" && now.confirmed, within("the name", ctx));
				// Another Pi with a session of its own.
				await runs(10, "bash", null);
				await until(head, (now) => now.write === "unsupported_agent", within("the shell again", ctx));
				const next = await newSession();
				await terminal({ state: "idle" }, undefined, next, { pid: 12, writer: 12 });
				await until(
					head,
					(now) => now.session === next.title && now.write === "yes" && now.link === "live",
					within("the next agent", ctx),
				);
				assert.equal((await send({ session: next.title, text: "Water them" }, ctx)).result, "accepted");
			},
			context,
			{ principal: await owner(host, context) },
		);
	});

	it("takes no text after its Pi stopped its screen, until that Pi names the session again", async () => {
		await host.host.root(
			async (ctx) => {
				const { head, send } = await ctx.get(HcThread, { address: "t7" });
				const { session } = await until(head, (now) => now.write === "yes", within("the chat", ctx));
				// An external editor, or another TUI mode: the same process clears its status, and hc its records with it.
				await runs(11, "pi", null);
				await until(head, (now) => now.write === "no_record", within("the Pi without its screen", ctx));
				await runs(11, "pi", IDLE);
				const back = await until(head, (now) => now.state === "idle", within("its screen again", ctx));
				assert.equal(back.write, "no_record");
				await terminal({ state: "idle" });
				await until(head, (now) => now.write === "yes" && now.confirmed, within("the name", ctx));
				assert.equal((await send({ session, text: "Water them" }, ctx)).result, "accepted");
			},
			context,
			{ principal: await owner(host, context) },
		);
	});

	it("keeps the message box while a Pi goes on to its next session with `/new`", async () => {
		await host.host.root(
			async (ctx) => {
				const { head, list } = await ctx.get(HcThread, { address: "t7" });
				await until(head, (now) => now.write === "yes" && now.confirmed, within("the chat", ctx));
				const seen = new Set<string>();
				const next = await newSession();
				const arrived = until(
					head,
					(now) => {
						seen.add(now.write);
						return now.session === next.title && now.link === "live";
					},
					within("the next session", ctx),
				);
				// The Pi takes both records away, and writes both for the next session.
				await runs(11, "pi", IDLE);
				await until(head, (now) => !now.confirmed, within("the moment without a name", ctx));
				// Each read decides about the text. This row shows that one ended in that moment.
				await write([message("c", { role: "user", content: "Before the new one" })]);
				await until(list, (now) => says(now.rows, "Before the new one"), within("a read", ctx));
				await terminal({ state: "idle" }, undefined, next);
				await arrived;
				// Each other word puts a line in place of the box.
				assert.deepEqual([...seen], ["yes"]);
			},
			context,
			{ principal: await owner(host, context) },
		);
	});
});

describe("commands that need an idle agent", () => {
	for (const [model, expected] of [
		["unknown", "accepted"],
		["late", "accepted"],
		["stuck", "refused"],
	] as const) {
		it(`keeps a queued message out of Pi's model list (${model}): ${expected}`, async () => {
			await host.host.root(
				async (ctx) => {
					const { head, send } = await ctx.get(HcThread, { address: "t7" });
					const { session } = await until(head, (now) => now.link === "live", within("the chat", ctx));
					const text = `/model test/${model}`;
					const change = send({ session, text, when: "model" }, ctx);
					await until(head, (now) => now.commandWaits, within("the model change", ctx));
					const message = send({ session, text: "Water them" }, ctx);
					assert.equal((await change).result, "refused");
					assert.equal((await message).result, expected);
					assert.deepEqual(
						(await typed()).map((line) => JSON.parse(line).at(-1)),
						expected === "accepted" ? [text, "esc", "Water them"] : [text, "esc"],
					);
				},
				context,
				{ principal: await owner(host, context) },
			);
		});
	}

	it("rechecks the turn, the terminal input and the session, then follows the model in the file", async () => {
		await host.host.root(
			async (ctx) => {
				const { head, send } = await ctx.get(HcThread, { address: "t7" });
				const { session } = await until(head, (now) => now.link === "live", within("the chat", ctx));
				const model = { session, text: "/model test/second", when: "model" } as const;
				await terminal({ state: "working" });
				assert.equal((await send(model, ctx)).result, "refused");
				assert.equal((await send({ session, text: "Next", when: "idle" }, ctx)).why, "other_turn");
				await terminal({ state: "idle" }, undefined, undefined, { mismatch: true });
				const held = await send({ session, text: "Next", when: "idle" }, ctx);
				assert.deepEqual([held.result, held.why], ["refused", "bridge"]);
				assert.ok(held.reason);
				await terminal({ state: "idle" }, undefined, undefined, { role: "retired-coordinator" });
				assert.equal((await send({ session, text: "Next", when: "idle" }, ctx)).result, "refused");
				await terminal({ state: "idle" }, "half a sentence");
				assert.equal((await send(model, ctx)).result, "refused");
				await terminal({ state: "idle" });
				assert.equal((await send({ ...model, session: "old" }, ctx)).result, "refused");
				assert.deepEqual(await typed(), []);
				assert.equal((await send(model, ctx)).result, "accepted");
				assert.deepEqual(
					(await typed()).map((line) => JSON.parse(line).at(-1)),
					[model.text],
				);
				await write([{ type: "model_change", provider: "test", modelId: "actual" }]);
				await until(head, (now) => now.model === "test/actual", within("the model in the file", ctx));
			},
			context,
			{ principal: await owner(host, context) },
		);
	});
});

describe("the thinking level in the file of Pi", () => {
	it("stands beside the model from its row on, and only as a short plain word", async () => {
		const level = (id: string, parentId: string, thinkingLevel: string) => ({
			type: "thinking_level_change",
			id,
			parentId,
			timestamp: now(),
			thinkingLevel,
		});
		await write([
			{ type: "model_change", id: "c", parentId: "b", timestamp: now(), provider: "test", modelId: "first" },
		]);
		await host.host.root(
			async (ctx) => {
				const { head } = await ctx.get(HcThread, { address: "t7" });
				const first = await until(head, (now) => now.link === "live", within("the chat", ctx));
				assert.deepEqual([first.model, first.level], ["test/first", ""]);
				await write([level("d", "c", "medium")]);
				await until(head, (now) => now.level === "medium", within("the level medium", ctx));
				await write([level("e", "d", "off")]);
				await until(head, (now) => now.level === "off", within("the level off", ctx));
				await write([level("f", "e", "<b>not a level</b>")]);
				const last = await until(head, (now) => now.level === "", within("no level", ctx));
				assert.equal(last.model, "test/first");
			},
			context,
			{ principal: await owner(host, context) },
		);
	});
});

describe("a text for the session before", () => {
	it("is refused, and nothing is typed", async () => {
		const next = join(session, "../next.jsonl");
		await writeFile(
			next,
			`${JSON.stringify({ type: "session", id: "0199-pi-2", timestamp: now(), cwd: "/work" })}\n`,
		);
		const { child, line } = engine();
		await line("session.ready", SESSION);
		await terminal({ state: "idle" }, undefined, { title: "0199-pi-2", msg: next });
		await line("session.ready", "0199-pi-2");
		child.stdin.write(`${JSON.stringify({ id: "1", type: "prompt.send", session: SESSION, text: "Water them" })}\n`);
		assert.equal((await line("command.result")).result, "refused");
		assert.deepEqual(await typed(), []);
	});
});

describe("the terminals that ended", () => {
	it("leave out a kept one whose program was lost: hc gives it a shell again", async () => {
		const each = { created_ms: 1, state: "finished", keep: true };
		const terminals = [
			{ ...each, address: "t1", reason: "holder_lost" },
			{ ...each, address: "t2", reason: "killed" },
			{ ...each, address: "t3", reason: "server_stop", keep: false },
		];
		await writeFile(join(base, "state.json"), JSON.stringify({ terminals }));
		const child = spawn(process.execPath, [join(engineIn(base), "main.mjs"), "terminals"]);
		engines.push(child);
		const [line] = await once(createInterface({ input: child.stdout }), "line");
		const known: { readonly address: string; readonly ended: boolean }[] = JSON.parse(line).terminals;
		assert.deepEqual(
			known.map(({ address, ended }) => [address, ended]),
			[
				["t1", false],
				["t2", true],
				["t3", true],
			],
		);
	});
});

describe("the chat before a handoff", () => {
	const label = async () => {
		const prior = join(session, "../prior.jsonl");
		const gone = join(session, "../gone.jsonl");
		const before = [
			{ address: "t6", created_ms: 2, name: "Gardener", app: "pi", session: "t6", file: prior, until_ms: 9 },
			{ address: "t5", created_ms: 1, name: "Ben", app: "pi", session: "t5", file: gone, until_ms: 4 },
		];
		const file = join(base, "state.json");
		const [live] = JSON.parse(await readFile(file, "utf8")).terminals;
		await replace(file, { terminals: [{ ...live, labels: { "skill.before": JSON.stringify(before) } }] });
		return prior;
	};

	it("continues from the page the reader kept when the server restarted", async () => {
		await label();
		await host.host.root(
			async (ctx) => {
				const { head, more } = await ctx.get(HcThread, { address: "t7" });
				const { terminal } = await until(head, (now) => now.link === "live", within("the chat", ctx));
				// The page already has the first handoff. Neither file is on disk.
				const next = await more({ terminal, offset: 1 }, ctx);
				assert.deepEqual(next?.rows[0]?.item, { kind: "handoff", from: "Ben", to: "Gardener", file: "missing" });
				assert.equal(next?.more, false);
			},
			context,
			{ principal: await owner(host, context) },
		);
	});

	it("offers the earlier chat when the label arrives after the snapshot", async () => {
		await host.host.root(
			async (ctx) => {
				const { head, list } = await ctx.get(HcThread, { address: "t7" });
				const now = await until(head, (now) => now.link === "live", within("the chat", ctx));
				assert.equal(now.hasParent, false);
				(await list.watch(ctx)).start(async () => {});
				const shown = await until(list, (now) => says(now.rows, "Done."), within("the rows", ctx));
				await label();
				await until(head, (now) => now.hasParent, within("the handoff label", ctx));
				assert.deepEqual(list.value.rows, shown.rows);
			},
			context,
			{ principal: await owner(host, context) },
		);
	});

	it("reads each predecessor on demand, in pages, without changing where commands go", async () => {
		const prior = await label();
		await host.host.root(
			async (ctx) => {
				const { head, list, body, more, send, stop, answer } = await ctx.get(HcThread, { address: "t7" });
				const now = await until(head, (now) => now.link === "live", within("the chat", ctx));
				assert.equal(now.hasParent, true);
				const shown = await until(list, (now) => says(now.rows, "Done."), within("only live rows", ctx));
				assert.deepEqual(
					shown.rows.map(({ item }) => item.kind),
					["message", "prompt"],
				);
				// The file appears only after the live snapshot. The turn and item IDs repeat across the handoff.
				const prompts = Array.from({ length: 63 }, (_, i) => `Plant ${i}`);
				const entries = [
					{ type: "session", id: "t6" },
					message("check", { role: "assistant", content: [{ type: "toolCall", id: "c", name: "bash" }] }),
					message("result", { role: "toolResult", toolCallId: "c", content: "Pump ready." }),
					...prompts.map((text) => message(text, { role: "user", content: text })),
					message("a", { role: "assistant", content: [{ type: "thinking", thinking: "Tend" }] }),
					message("b", { role: "assistant", content: "Watered." }),
				];
				await writeFile(prior, entries.map((row) => `${JSON.stringify(row)}\n`).join(""));
				const earlier = (offset: number) => more({ terminal: now.terminal, offset }, ctx);
				const first = await earlier(0);
				assert.ok(first?.more);
				assert.equal(first.rows[0]?.at, 9);
				assert.deepEqual(first.rows[0]?.item, { kind: "handoff", from: "Gardener", to: "worker-7", file: "read" });
				assert.equal(await body({ key: first.rows[2]!.key }, ctx), "Tend");
				const second = await earlier(first.rows.length);
				assert.ok(second?.more);
				const chat = [...first.rows, ...second.rows].reverse();
				assert.equal(await body({ key: chat[0]!.key }, ctx), "Pump ready.");
				assert.deepEqual(
					chat.flatMap(({ item }) => (item.kind === "prompt" ? [item.text] : [])),
					prompts,
				);
				const older = await earlier(chat.length);
				assert.equal(older?.more, false);
				assert.equal(older?.rows[0]?.at, 4);
				assert.deepEqual(older?.rows[0]?.item, { kind: "handoff", from: "Ben", to: "Gardener", file: "missing" });
				const session = "t6";
				const stale = [
					await send({ session, text: "No" }, ctx),
					await stop({ session, turn: now.turn, coreTurn: now.coreTurn }, ctx),
					await answer({ session, request: "r", rev: 1, decision: "accept", answers: [] }, ctx),
				];
				for (const outcome of stale) assert.equal(outcome.result, "refused");
				assert.deepEqual(await typed(), []);
				assert.equal((await send({ session: SESSION, text: "Yes" }, ctx)).result, "accepted");
				assert.match((await typed())[0] ?? "", /"send".*"t7"/);
			},
			context,
			{ principal: await owner(host, context) },
		);
	});
});

describe("the first message of a Pi", () => {
	it("goes only to the process that its record names", async () => {
		const record = { title: "0199-pi-new", msg: join(session, "../none-yet.jsonl") };
		const text = `${JSON.stringify({ id: "1", type: "prompt.send", session: record.title, text: "Water them" })}\n`;
		await terminal({ state: "idle" }, undefined, record);
		const open = [engine(), engine()] as const;
		for (const { line } of open) {
			await line("session.ready", record.title);
			assert.equal((await line("hello")).can_send, true);
		}
		open[0].child.stdin.write(text);
		assert.equal((await open[0].line("command.result")).result, "accepted");
		await terminal({ state: "idle" }, undefined, record, { pid: 12 });
		// An engine that comes later has seen only the new process.
		const late = engine();
		await late.line("session.ready", record.title);
		for (const { child, line } of [open[1], late]) {
			child.stdin.write(text);
			assert.equal((await line("command.result")).result, "refused");
		}
		assert.equal((await typed()).length, 1);
	});
});

describe("a question in the folder of the requests", () => {
	const options = [{ label: "Roses", description: "First\r\nchoice" }, { label: "Beans" }];
	const asked = { question: "Which?", header: "Pick", options, multiSelect: false };
	let record: string;

	/** Writes the record with the words `question`. */
	const publish = (question: string, { id = REQUEST, call = "c9", leaseMs = 60_000 } = {}) =>
		replace(join(base, "requests", `${id}.json`), {
			v: 1,
			type: "request.open",
			id,
			session: SESSION,
			terminal: "t7",
			kind: "question",
			agent: "pi",
			status: "pending",
			tool_call_id: call,
			created_at: now(),
			expires_at: new Date(Date.now() + leaseMs).toISOString(),
			questions: [
				{
					question,
					header: "Pick",
					multi_select: false,
					options: options.map(({ label, description }) => ({
						label,
						description: description?.replace(/\r\n/g, "\n").replace(/\r/g, "") ?? null,
					})),
				},
			],
		});

	const answerCall = (id: string, call: string, answer: string) =>
		write([
			message(id, {
				role: "toolResult",
				toolCallId: call,
				toolName: "ask_user_question",
				content: [{ type: "text", text: answer }],
				details: { answers: [{ questionIndex: 0, question: "Which?", answer }] },
			}),
		]);

	/** The agent waits for the answer to "Which?". */
	beforeEach(async () => {
		record = join(base, "requests", REQUEST);
		await write([
			message("q", { role: "user", content: "Ask me" }),
			message("e", {
				role: "assistant",
				stopReason: "toolUse",
				content: [
					{
						type: "toolCall",
						id: "c9",
						name: "ask_user_question",
						arguments: { questions: [asked] },
					},
				],
			}),
		]);
		await publish("Which?");
		await terminal({ state: "blocked", kind: "question" });
	});

	const answerLine = (digest: string | undefined, label: string | undefined) =>
		`${JSON.stringify({
			id: "1",
			type: "request.respond",
			request_id: REQUEST,
			digest,
			session: SESSION,
			decision: "accept",
			answers: [{ question_index: 0, selected: [label], custom_text: null }],
		})}\n`;

	it("gets no answer when its words changed after they were shown", async () => {
		const { child, line } = engine();
		const { digest } = await line("request.open");
		await publish("Which one stays out?");
		child.stdin.write(answerLine(digest, "Roses"));
		assert.equal((await line("command.result")).result, "refused");
		assert.deepEqual(await readdir(join(base, "requests")), [`${REQUEST}.json`]);
	});

	it("gets one answer from two engines", async () => {
		const both = [engine(), engine()];
		const shown = await Promise.all(both.map(({ line }) => line("request.open")));
		assert.deepEqual(
			shown.map(({ id }) => id),
			[REQUEST, REQUEST],
		);
		for (const [index, { child }] of both.entries())
			child.stdin.write(answerLine(shown[index]?.digest, options[index]?.label));
		// The agent takes the first answer that it finds, and gives its receipt.
		let answer = "";
		for (let tries = 0; answer === "" && tries < 200; tries++) {
			answer = await readFile(`${record}.answer.json`, "utf8").catch(() => "");
			if (answer === "") await sleep(20, context);
		}
		await replace(`${record}.receipt.json`, {
			v: 1,
			id: REQUEST,
			session: SESSION,
			terminal: "t7",
			decision: "accept",
			applied: true,
			code: null,
		});
		const results = await Promise.all(both.map(({ line }) => line("command.result")));
		assert.deepEqual(results.map(({ result }) => result).sort(), ["accepted", "refused"], JSON.stringify(results));
		const winner = results.findIndex(({ result }) => result === "accepted");
		assert.equal(results[winner]?.way, "record");
		assert.match(answer, new RegExp(options[winner]?.label ?? "none"), "the accepted answer is the one that counts");
		assert.equal(await readFile(`${record}.answer.json`, "utf8"), answer);
	});

	it("keeps item and digest across the end of the lease while open and after a restart, terminal-only for Pi", async () => {
		const principal = await owner(host, context);
		const { fromRecord, fromCall } = await host.host.root(
			async (ctx) => {
				const { head, answer } = await ctx.get(HcThread, { address: "t7" });
				const live = await until(
					head,
					(now) => now.link === "live" && now.requests[0]?.id === REQUEST,
					within("record request", ctx),
				);
				const fromRecord = live.requests[0];
				assert.ok(fromRecord !== undefined);
				assert.notEqual(fromRecord.item, "");
				assert.notEqual(fromRecord.digest, "");
				assert.deepEqual(fromRecord.decisions, ["accept"]);
				assert.equal(fromRecord.freeText, true);
				await publish("Which?", { leaseMs: -60_000 });
				const expired = await until(
					head,
					(now) => now.link === "live" && now.requests[0] !== undefined && now.requests[0].id !== REQUEST,
					within("expired record request", ctx),
				);
				const fromCall = expired.requests[0];
				assert.ok(fromCall !== undefined);
				assert.ok(fromCall.id.startsWith("call_"), `expected call_ id, got ${fromCall.id}`);
				assert.equal(fromCall.item, fromRecord.item);
				assert.equal(fromCall.digest, fromRecord.digest);
				assert.deepEqual(fromCall.decisions, []);
				assert.equal(fromCall.freeText, false);
				const refused = await answer(
					{
						session: SESSION,
						request: fromCall.id,
						rev: fromCall.rev,
						decision: "accept",
						answers: [{ question: 0, selected: ["Roses"], text: null }],
					},
					ctx,
				);
				assert.equal(refused.result, "refused");
				assert.deepEqual(await typed(), []);
				await terminal({ state: "working" });
				await until(head, (now) => now.requests.length === 0, within("closed after block ended", ctx));
				return { fromRecord, fromCall };
			},
			context,
			{ principal },
		);
		await terminal({ state: "blocked", kind: "question" });
		await host.host.root(
			async (ctx) => {
				const { head, list } = await ctx.get(HcThread, { address: "t7" });
				const live = await until(
					head,
					(now) => now.link === "live" && now.requests[0] !== undefined,
					within("restarted call request", ctx),
				);
				const restarted = live.requests[0];
				assert.ok(restarted !== undefined);
				assert.equal(restarted.id, fromCall.id);
				assert.equal(restarted.item, fromRecord.item);
				assert.equal(restarted.digest, fromRecord.digest);
				assert.deepEqual(restarted.decisions, []);
				assert.equal(restarted.freeText, false);
				await answerCall("r1", "c9", "Roses");
				await terminal({ state: "idle" });
				const rows = await until(
					list,
					(now) => now.rows.some(({ item }) => item.kind === "question" && item.state === "answered"),
					within("answered row", ctx),
				);
				await until(head, (now) => now.requests.length === 0, within("closed answered request", ctx));
				const answered = rows.rows.find(({ item }) => item.kind === "question" && item.state === "answered");
				assert.ok(answered !== undefined);
				assert.equal(answered.key.slice(answered.key.indexOf("|") + 1), fromRecord.item);
				assert.equal(answered.item.kind, "question");
				assert.equal(answered.item.questions[0]?.original, undefined);
			},
			context,
			{ principal },
		);
	});

	it("gives two different items when the same words are asked twice", async () => {
		const principal = await owner(host, context);
		const secondId = `req_${"b".repeat(32)}`;
		await host.host.root(
			async (ctx) => {
				const { head } = await ctx.get(HcThread, { address: "t7" });
				const open = (id: string) =>
					until(head, (now) => now.link === "live" && now.requests[0]?.id === id, within(`request ${id}`, ctx));
				const first = (await open(REQUEST)).requests[0];
				assert.ok(first !== undefined);
				assert.notEqual(first.item, "");
				await answerCall("r1", "c9", "Roses");
				await write([
					message("e2", {
						role: "assistant",
						stopReason: "toolUse",
						content: [
							{
								type: "toolCall",
								id: "c10",
								name: "ask_user_question",
								arguments: { questions: [asked] },
							},
						],
					}),
				]);
				await publish("Which?", { id: secondId, call: "c10" });
				const second = (await open(secondId)).requests[0];
				assert.ok(second !== undefined);
				assert.notEqual(second.item, "");
				assert.notEqual(second.item, first.item);
			},
			context,
			{ principal },
		);
	});

	it("shows an open spool question on the inbox list and answers it once with the thread checks", async () => {
		// A symlinked spool record with its own matching id must be ignored by `list.mjs` (`O_NOFOLLOW`).
		await rm(`${record}.json`);
		const linkTarget = join(base, "outside.json");
		const linkedId = `req_${"c".repeat(32)}`;
		await writeFile(
			linkTarget,
			JSON.stringify({
				v: 1,
				type: "request.open",
				id: linkedId,
				session: SESSION,
				terminal: "t7",
				kind: "question",
				agent: "pi",
				status: "pending",
				tool_call_id: "c9",
				created_at: now(),
				expires_at: new Date(Date.now() + 60_000).toISOString(),
				questions: [
					{
						question: "From symlink?",
						header: "Pick",
						multi_select: false,
						options: [{ label: "Roses", description: null }],
					},
				],
			}),
			{ mode: 0o600 },
		);
		await symlink(linkTarget, join(base, "requests", `${linkedId}.json`));

		const principal = await owner(host, context);
		await host.host.root(
			async (ctx) => {
				const { meta, agents, again, answer } = await ctx.get(HcList, {});
				await until(meta, (now) => now.kind === "list", within("inbox list without real record", ctx));
				const initial = await until(
					agents,
					(now) => now.rows.some((row) => row.address === "t7"),
					within("t7 listed without real record", ctx),
				);
				assert.equal(initial.rows.find((row) => row.address === "t7")?.question, null);

				await publish("Which?");
				await again(ctx);
				const listed = await until(
					agents,
					(now) => now.rows.find((row) => row.address === "t7")?.question?.id === REQUEST,
					within("inbox question", ctx),
				);
				const q = listed.rows.find((row) => row.address === "t7")?.question;
				assert.ok(q !== null && q !== undefined);
				assert.equal(q.session, SESSION);
				assert.ok(q.digest !== "");
				const baseArgs = {
					address: "t7",
					session: q.session,
					request: q.id,
					digest: q.digest,
					decision: "accept",
					answers: [{ question: 0, selected: ["Roses"], text: null }],
				};
				// Wrong session and wrong digest are refused without touching the spool.
				assert.equal((await answer({ ...baseArgs, session: "other-session" }, ctx)).result, "refused");
				assert.equal((await answer({ ...baseArgs, digest: "0".repeat(64) }, ctx)).result, "refused");
				await assert.rejects(readFile(`${record}.answer.json`, "utf8"), { code: "ENOENT" });

				// Valid answer goes through the live thread stream and spool; receipt confirms it.
				const pending = answer(baseArgs, ctx);
				let written = "";
				for (let tries = 0; written === "" && tries < 200; tries++) {
					written = await readFile(`${record}.answer.json`, "utf8").catch(() => "");
					if (written === "") await sleep(20, context);
				}
				assert.match(written, /Roses/);
				await replace(`${record}.receipt.json`, {
					v: 1,
					id: REQUEST,
					session: SESSION,
					terminal: "t7",
					decision: "accept",
					applied: true,
					code: null,
				});
				const accepted = await pending;
				assert.equal(accepted.result, "accepted");
				// One time only: a repeat call with the same question is refused.
				const repeat = await answer(baseArgs, ctx);
				assert.equal(repeat.result, "refused");
				assert.equal(await readFile(`${record}.answer.json`, "utf8"), written);
			},
			context,
			{ principal },
		);
	});

	it("refuses an old inbox card after the live question words change and writes no answer file", async () => {
		const principal = await owner(host, context);
		await host.host.root(
			async (ctx) => {
				const { meta, agents, answer } = await ctx.get(HcList, {});
				await until(meta, (now) => now.kind === "list", within("inbox list", ctx));
				const listed = await until(
					agents,
					(now) => now.rows.find((row) => row.address === "t7")?.question?.id === REQUEST,
					within("old inbox question", ctx),
				);
				const old = listed.rows.find((row) => row.address === "t7")?.question;
				assert.ok(old !== null && old !== undefined);
				assert.equal(old.questions[0]?.text, "Which?");

				await publish("Which one stays out?");

				const outcome = await answer(
					{
						address: "t7",
						session: old.session,
						request: old.id,
						digest: old.digest,
						decision: "accept",
						answers: [{ question: 0, selected: ["Roses"], text: null }],
					},
					ctx,
				);
				assert.deepEqual([outcome.result, outcome.why], ["refused", "gone"]);
				await assert.rejects(readFile(`${record}.answer.json`, "utf8"), { code: "ENOENT" });

				// After "gone", the inbox list refreshes at once so the dead card is replaced with the live words.
				await until(
					agents,
					(now) =>
						now.rows.find((row) => row.address === "t7")?.question?.questions[0]?.text === "Which one stays out?",
					within("refreshed inbox question", ctx),
				);
			},
			context,
			{ principal },
		);
	});
});

describe("coordinator links in the inbox list", () => {
	it("links workers by skill.coordinator or parent, refuses invalid labels, and never nests coordinators", async () => {
		const makeTerm = (address: string, role: string, extra: Record<string, unknown> = {}) => ({
			address,
			id: address,
			state: "live",
			created_ms: 1,
			pid: 10,
			cwd: "/work",
			name: address,
			title: "",
			labels: { "herdr.space": "s1", "skill.role": role },
			turn: 1,
			foreground: { pid: 11, name: "pi", argv: ["pi"], cwd: "/work" },
			status: { app: "pi", state: "idle" },
			...extra,
		});
		await replace(join(base, "state.json"), {
			drafts: {},
			terminals: [
				makeTerm("t1", "coordinator"),
				makeTerm("t2", "worker", {
					labels: { "herdr.space": "s1", "skill.role": "worker", "skill.coordinator": "t1" },
				}),
				makeTerm("t3", "scout", { parent: "t1", labels: { "skill.role": "scout" } }),
				makeTerm("t4", "worker", {
					parent: "t1",
					labels: { "herdr.space": "s1", "skill.role": "worker", "skill.coordinator": "bad/label" },
				}),
				makeTerm("t5", "coordinator", { parent: "t1" }),
			],
		});
		const principal = await owner(host, context);
		await host.host.root(
			async (ctx) => {
				const { meta, agents } = await ctx.get(HcList, {});
				await until(meta, (now) => now.kind === "list", within("list", ctx));
				const listed = await until(agents, (now) => now.rows.length === 5, within("five agents", ctx));
				const links = Object.fromEntries(listed.rows.map((row) => [row.address, row.coordinator]));
				assert.deepEqual(links, { t1: "", t2: "t1", t3: "t1", t4: "", t5: "" });
			},
			context,
			{ principal },
		);
	});
});

describe("Commandr in the inbox list", () => {
	it("is a coordinator in the space of that name, and in one without a name its folder names it", async () => {
		const coordinator = (address: string, cwd: string, labels: Record<string, string>) => ({
			address,
			id: address,
			state: "live",
			created_ms: 1,
			pid: 10,
			cwd,
			name: address,
			labels: { "skill.role": "coordinator", ...labels },
			turn: 1,
			foreground: { pid: 11, name: "claude", argv: ["claude"], cwd },
			status: { app: "claude-code", state: "working" },
		});
		await replace(join(base, "state.json"), {
			drafts: {},
			terminals: [
				// hc has no folder of its space, and no window of Herdr wrote `where`: the start folder names it.
				coordinator("t1", "/work/commandr", { "herdr.space": "unlisted" }),
				coordinator("t2", "/work", { "herdr.space": "labelled", where: "\u{1F9ED} Commandr / 1" }),
				// The name of a space goes before the folder.
				coordinator("t3", "/work/commandr", { "herdr.space": "s1", where: "Garden / 1" }),
				// hc has the space with a folder and without a name: that folder goes before the start folder.
				coordinator("t4", "/work/shop", { "herdr.space": "unnamed" }),
			],
		});
		await host.host.root(
			async (ctx) => {
				const { agents } = await ctx.get(HcList, {});
				const own = ["t1", "t2", "t3", "t4"];
				const { rows } = await until(
					agents,
					(now) => own.every((address) => now.rows.some((row) => row.address === address)),
					within("the agents", ctx),
				);
				assert.deepEqual(
					new Set(rows.filter(isCommandr).map(({ address }) => address)),
					// On macOS the engine does not read the spaces of hc, so `t4` has the name of its start folder there.
					new Set(process.platform === "darwin" ? ["t1", "t2"] : ["t1", "t2", "t4"]),
				);
			},
			context,
			{ principal: await owner(host, context) },
		);
	});
});

describe("a Pi that names no session", () => {
	/** The terminal `t7` of such a Pi, whose process `pid` runs in `cwd`. */
	const unnamed = (cwd: string, pid: number) =>
		replace(join(base, "state.json"), {
			drafts: {},
			terminals: [
				{
					address: "t7",
					id: "x",
					state: "live",
					created_ms: 1,
					pid: 10,
					cwd,
					name: "worker-7",
					labels: { "herdr.space": "s1" },
					turn: 1,
					foreground: { pid, name: "pi", argv: ["pi"], cwd },
					status: { app: "pi", state: "working" },
					records: {},
				},
			],
		});

	const other = async (cwd: string, text: string) => {
		const folder = join(base, `home/.pi/agent/sessions/-${cwd.replaceAll("/", "-")}--`);
		await mkdir(folder, { recursive: true });
		const rows = [
			{ type: "session", id: "0199-pi-other", timestamp: now(), cwd },
			message("o1", { role: "user", content: text }),
		];
		await writeFile(join(folder, "other.jsonl"), rows.map((row) => `${JSON.stringify(row)}\n`).join(""));
	};

	it("shows no chat any more once a second session can be its own", async () => {
		await unnamed("/work", 11);
		await host.host.root(
			async (ctx) => {
				const { head, list } = await ctx.get(HcThread, { address: "t7" });
				await until(list, (now) => says(now.rows, "Done."), within("the guessed chat", ctx));
				await until(head, (now) => now.write === "guessed", within("the guess is told", ctx));
				await other("/work", "Another Pi");
				await write([
					message("late", {
						role: "assistant",
						stopReason: "stop",
						content: [{ type: "text", text: "Not proved" }],
					}),
				]);
				const left = await until(
					list,
					(now) => !says(now.rows, "Done.") || says(now.rows, "Not proved"),
					within("the guess ends", ctx),
				);
				assert.deepEqual(left.rows, []);
			},
			context,
			{ principal: await owner(host, context) },
		);
	});

	it("shows the chat of the agent that took the place of the first", async () => {
		await unnamed("/work", 11);
		await host.host.root(
			async (ctx) => {
				const { list } = await ctx.get(HcThread, { address: "t7" });
				await until(list, (now) => says(now.rows, "Done."), within("the first chat", ctx));
				await other("/else", "Second agent");
				await unnamed("/else", 12);
				const next = await until(list, (now) => says(now.rows, "Second agent"), within("the second chat", ctx));
				assert.equal(says(next.rows, "Done."), false);
				assert.equal(says(next.rows, "Plant the beds"), false);
			},
			context,
			{ principal: await owner(host, context) },
		);
	});
});

describe("an answer of the finder that comes late", () => {
	it("shows nothing of the agent that ran when the finder started", async () => {
		const file = async (cwd: string, text: string) => {
			const folder = join(base, `home/.pi/agent/sessions/-${cwd.replaceAll("/", "-")}--`);
			await mkdir(folder, { recursive: true });
			const rows = [
				{ type: "session", id: `0199-pi${cwd.replaceAll("/", "-")}`, timestamp: now(), cwd },
				message(text, { role: "user", content: text }),
			];
			await writeFile(join(folder, "s.jsonl"), rows.map((row) => `${JSON.stringify(row)}\n`).join(""));
		};
		await file("/first", "First agent");
		await file("/next", "Next agent");
		// It fails when a line of the first agent comes.
		await execFileAsync(process.execPath, [fileURLToPath(new URL("late-guess.mjs", import.meta.url))], {
			env: process.env,
			timeout: 15_000,
		});
	});
});

describe("local session file reading and watching", () => {
	const twoTerminals = (secondSession: string, secondFile: string) =>
		replace(join(base, "state.json"), {
			drafts: {},
			terminals: [
				{
					address: "t7",
					id: "x",
					state: "live",
					created_ms: 1,
					pid: 10,
					cwd: "/work",
					name: "worker-7",
					title: "Beds",
					labels: { "herdr.space": "s1" },
					turn: 1,
					foreground: { pid: 11, name: "pi", argv: ["pi"], cwd: "/work" },
					status: { app: "pi", state: "working" },
					records: {
						"desktop-chat": { title: SESSION, msg: session, app: "pi" },
						"pi-process": { title: SESSION, msg: "11", app: "pi" },
					},
				},
				{
					address: "t8",
					id: "y",
					state: "live",
					created_ms: 2,
					pid: 20,
					cwd: "/work",
					name: "worker-8",
					title: "Other",
					labels: { "herdr.space": "s1" },
					turn: 1,
					foreground: { pid: 21, name: "pi", argv: ["pi"], cwd: "/work" },
					status: { app: "pi", state: "working" },
					records: {
						"desktop-chat": { title: secondSession, msg: secondFile, app: "pi" },
						"pi-process": { title: secondSession, msg: "21", app: "pi" },
					},
				},
			],
		});

	it("delivers new lines without spawning python3 after open", async () => {
		// Not `which`: with pyenv that is a shim, which would find this stand-in first on PATH and call it without end.
		const realPython = execFileSync("python3", ["-c", "import sys; print(sys.executable)"], {
			encoding: "utf8",
		}).trim();
		const spawns = join(base, "py-spawns.log");
		await writeFile(join(base, "bin/python3"), `#!/bin/sh\necho x >> '${spawns}'\nexec '${realPython}' "$@"\n`, {
			mode: 0o755,
		});
		await terminal({ state: "working" });
		await host.host.root(
			async (ctx) => {
				const { head, list } = await ctx.get(HcThread, { address: "t7" });
				await until(head, (now) => now.link === "live", within("live chat", ctx));
				await until(list, (now) => says(now.rows, "Done."), within("initial rows", ctx));
				const beforeSpawns = (await readFile(spawns, "utf8").catch(() => ""))
					.trim()
					.split("\n")
					.filter(Boolean).length;
				await write([
					message("w1", { role: "assistant", stopReason: "stop", content: [{ type: "text", text: "Fast!" }] }),
				]);
				await until(
					list,
					(now) => now.rows.some(({ item }) => item.kind === "message" && item.text === "Fast!"),
					within("watched row", ctx),
				);
				await sleep(1_500, ctx);
				const afterSpawns = (await readFile(spawns, "utf8").catch(() => ""))
					.trim()
					.split("\n")
					.filter(Boolean).length;
				assert.equal(afterSpawns, beforeSpawns, "open local chat must not spawn python3 while watching");
			},
			context,
			{ principal: await owner(host, context) },
		);
	});

	it("ends only the bad chat cleanly when a pipe replaces its session file", async () => {
		const otherId = "0199-pi-other";
		const otherFile = join(session, "../other.jsonl");
		await writeFile(
			otherFile,
			`${[
				{ type: "session", id: otherId, timestamp: now(), cwd: "/work" },
				message("o1", { role: "user", content: "Stay live" }),
			]
				.map((r) => JSON.stringify(r))
				.join("\n")}\n`,
		);
		await twoTerminals(otherId, otherFile);
		await host.host.root(
			async (ctx) => {
				const bad = await ctx.get(HcThread, { address: "t7" });
				const good = await ctx.get(HcThread, { address: "t8" });
				await until(bad.head, (now) => now.link === "live", within("bad chat live", ctx));
				await until(good.head, (now) => now.link === "live", within("good chat live", ctx));
				const fifoTmp = `${session}.fifo`;
				execFileSync("mkfifo", [fifoTmp]);
				await rename(fifoTmp, session);
				const lost = await until(bad.head, (now) => now.link === "lost", within("pipe ends chat", ctx));
				assert.deepEqual([lost.link, lost.problem?.code, lost.state], ["lost", "read_failed", "unknown"]);
				await appendFile(
					otherFile,
					`${JSON.stringify(message("o2", { role: "assistant", stopReason: "stop", content: [{ type: "text", text: "Still alive" }] }))}\n`,
				);
				await until(
					good.list,
					(now) => now.rows.some(({ item }) => item.kind === "message" && item.text === "Still alive"),
					within("other chat continues", ctx),
				);
			},
			context,
			{ principal: await owner(host, context) },
		);
	});

	it("refuses a symlink pointing outside the session folder with a clear state", async () => {
		const outside = join(base, "outside.jsonl");
		await writeFile(
			outside,
			`${[
				{ type: "session", id: SESSION, timestamp: now(), cwd: "/work" },
				message("sec", {
					role: "assistant",
					stopReason: "stop",
					content: [{ type: "text", text: "Secret outside" }],
				}),
			]
				.map((r) => JSON.stringify(r))
				.join("\n")}\n`,
		);
		await host.host.root(
			async (ctx) => {
				const { head, list } = await ctx.get(HcThread, { address: "t7" });
				await until(head, (now) => now.link === "live", within("chat live", ctx));
				const linkTmp = `${session}.link`;
				await symlink(outside, linkTmp);
				await rename(linkTmp, session);
				const lost = await until(head, (now) => now.link === "lost", within("symlink ends chat", ctx));
				assert.deepEqual([lost.link, lost.problem?.code, lost.state], ["lost", "read_failed", "unknown"]);
				const shown = await until(list, () => true, within("rows after symlink", ctx));
				assert.equal(
					shown.rows.some(({ item }) => item.kind === "message" && item.text.includes("Secret outside")),
					false,
				);
			},
			context,
			{ principal: await owner(host, context) },
		);
	});

	it("reopens a replaced file, a shortened file, and waits for half a line", async () => {
		await terminal({ state: "working" });
		await host.host.root(
			async (ctx) => {
				const { head, list } = await ctx.get(HcThread, { address: "t7" });
				await until(head, (now) => now.link === "live", within("chat live", ctx));
				await until(list, (now) => says(now.rows, "Done."), within("initial rows", ctx));

				// Half a line split inside a multi-byte UTF-8 character (`€` = 0xe2 0x82 0xac).
				const full = Buffer.from(
					`${JSON.stringify(message("h1", { role: "assistant", stopReason: "stop", content: [{ type: "text", text: "Price €42" }] }))}\n`,
					"utf8",
				);
				const splitAt = full.indexOf(0x82);
				assert.ok(splitAt > 0);
				await appendFile(session, full.subarray(0, splitAt));
				await sleep(100, ctx);
				const partial = await until(list, () => true, within("rows during partial line", ctx));
				assert.equal(
					partial.rows.some(({ item }) => item.kind === "message" && item.text.includes("Price")),
					false,
					"half a line must wait for its rest",
				);
				await appendFile(session, full.subarray(splitAt));
				await until(
					list,
					(now) => now.rows.some(({ item }) => item.kind === "message" && item.text === "Price €42"),
					within("completed half line", ctx),
				);

				// Atomic replacement (new device:inode).
				const headerLine = `${JSON.stringify({ type: "session", id: SESSION, timestamp: now(), cwd: "/work" })}\n`;
				const replacedFirst = `${JSON.stringify(message("r1", { role: "user", content: "Replaced prompt" }))}\n`;
				const replacedSecond = `${JSON.stringify(message("r2", { role: "assistant", stopReason: "stop", content: [{ type: "text", text: "Replaced answer" }] }))}\n`;
				await writeFile(`${session}.tmp`, headerLine + replacedFirst + replacedSecond);
				await rename(`${session}.tmp`, session);
				await until(
					list,
					(now) =>
						now.rows.some(({ item }) => item.kind === "message" && item.text === "Replaced answer") &&
						!now.rows.some(({ item }) => item.kind === "message" && item.text === "Price €42"),
					within("replaced file rows", ctx),
				);

				// Follow-up write to the new inode still wakes the watcher.
				await write([
					message("r3", {
						role: "assistant",
						stopReason: "stop",
						content: [{ type: "text", text: "After rename" }],
					}),
				]);
				await until(
					list,
					(now) => now.rows.some(({ item }) => item.kind === "message" && item.text === "After rename"),
					within("append after rename", ctx),
				);

				// Shortened file (truncated in place, same inode, size < offset).
				await truncate(session, Buffer.byteLength(headerLine + replacedFirst, "utf8"));
				const shortened = await until(
					list,
					(now) =>
						says(now.rows, "Replaced prompt") &&
						!says(now.rows, "Replaced answer") &&
						!says(now.rows, "After rename"),
					within("shortened file rows", ctx),
				);
				assert.ok(shortened.rows.some(({ item }) => item.kind === "prompt" && item.text === "Replaced prompt"));
			},
			context,
			{ principal: await owner(host, context) },
		);
	});

	it("falls back to 1 s polling on watcher error and shows silent changes within a few seconds", async () => {
		const helper = fileURLToPath(new URL("watch-fallback.mjs", import.meta.url));
		for (const mode of ["throw", "emit-error", "silent"] as const) {
			// It fails when the line does not come within its time.
			await execFileAsync(process.execPath, [helper, mode, SESSION, session], {
				env: process.env,
				timeout: 15_000,
			});
		}
	});
});
