// The plugin with its own engine, on a computer that has only a scripted `hc` and one session of Pi: no Herdr home, and
// no file of the Herdr app. Each test types and answers only in a temporary folder.
import assert from "node:assert/strict";
import { type ChildProcess, spawn } from "node:child_process";
import { appendFile, mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { afterEach, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, sleep, until } from "@earendil-works/pi-roam/v1";
import { owner, type TestServer, within } from "@earendil-works/pi-roam/v1/testing";
import { HcInbox, HcThread, HcTimeline } from "../own.ts";
import { chatServer, engineIn } from "./chat-server.ts";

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
	{ pid = 11, writer = 11 } = {},
) =>
	replace(join(base, "state.json"), {
		drafts: draft === undefined ? {} : { t7: draft },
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
				foreground: { pid, name: "pi", argv: ["pi"], cwd: "/work" },
				status: { app: "pi", ...status },
				records: {
					"desktop-chat": { ...record, app: "pi" },
					"pi-process": { title: record.title, msg: `${writer}`, app: "pi" },
				},
			},
		],
	});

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
		readonly result?: string;
		readonly reason?: string;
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
	it("is held while a person has an unsent text in the terminal, and goes in without one", async () => {
		await terminal({ state: "idle" }, "half a sen");
		await host.host.root(
			async (ctx) => {
				const { head, send } = await ctx.get(HcThread, { address: "t7" });
				const { session } = await until(head, (now) => now.link === "live", within("the chat", ctx));
				const held = await send({ session, text: "Water them" }, ctx);
				assert.deepEqual([held.result, held.why], ["refused", "bridge"]);
				assert.deepEqual(await typed(), []);
				await terminal({ state: "idle" });
				const sent = await send({ session, text: "Water them" }, ctx);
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
	const options = [{ label: "Roses" }, { label: "Beans" }];
	let record: string;

	/** Writes the record with the words `question`. */
	const publish = (question: string) =>
		replace(`${record}.json`, {
			v: 1,
			type: "request.open",
			id: REQUEST,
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
					question,
					header: "Pick",
					multi_select: false,
					options: options.map((each) => ({ ...each, description: null })),
				},
			],
		});

	/** The agent waits for the answer to "Which?". */
	beforeEach(async () => {
		record = join(base, "requests", REQUEST);
		const asked = { question: "Which?", header: "Pick", options };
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
						arguments: { questions: [{ ...asked, multiSelect: false }] },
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
		assert.match(answer, new RegExp(options[winner]?.label ?? "none"), "the accepted answer is the one that counts");
		assert.equal(await readFile(`${record}.answer.json`, "utf8"), answer);
	});
});
