// The extension that a started Pi gets, in a stand-in for a Pi with the question tool. It writes only into a temporary
// folder.

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { EventEmitter } from "node:events";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import { BACKGROUND_CONTEXT as context, sleep } from "@earendil-works/pi-roam/v1";
import piChat, { type Pi, type SessionContext } from "../extension/pi-chat.ts";

const SESSION = "0199-pi-1";
const FILE = "/work/session.jsonl";
const CALL = "call-1";

const managerOf = (file: string | undefined) => ({ getSessionId: () => SESSION, getSessionFile: () => file });

type Fields = Record<string, unknown>;

let folder: string;
/** What the Pi wrote to its terminal. */
let written: string[];
let pi: StandInPi;
const { HC_TERMINAL_ID, HERDR_CHAT_REQUESTS_DIR } = process.env;

/** A Pi with the tool `ask_user_question`: it takes one answer to a call. */
class StandInPi implements Pi {
	readonly #session = new EventEmitter();
	readonly #events = new EventEmitter();
	readonly answers: unknown[] = [];
	readonly events = {
		on: (channel: string, handler: (data: unknown) => void) => this.#events.on(channel, handler),
		emit: (channel: string, data: unknown) => void this.#events.emit(channel, data),
	};

	constructor() {
		this.events.on("rpiv:ask-user:answer", (data) => {
			const { toolCallId, requestId, answers } = data as Fields;
			const ok = toolCallId === CALL && this.answers.length === 0;
			if (ok) this.answers.push(answers);
			this.events.emit("rpiv:ask-user:answer-result", { ok, requestId, ...(ok ? {} : { code: "not_found" }) });
			if (ok) this.events.emit("rpiv:ask-user:blocked", { active: false, toolCallId });
		});
	}

	on(event: string, handler: (event: unknown, ctx: SessionContext) => void): void {
		this.#session.on(event, handler);
	}

	start(mode = "tui"): void {
		this.#session.emit("session_start", {}, { mode, sessionManager: managerOf(FILE) });
	}

	/** A run starts, as after a prompt in the terminal. */
	run(): void {
		this.#session.emit("agent_start", {}, { mode: "tui", sessionManager: managerOf(FILE) });
	}

	/** Starts with `--no-session`. */
	startWithoutFile(): void {
		this.#session.emit("session_start", {}, { mode: "tui", sessionManager: managerOf(undefined) });
	}

	end(mode = "tui"): void {
		this.#session.emit("session_shutdown", {}, { mode, sessionManager: managerOf(FILE) });
	}

	ask(question = "Which?"): void {
		const options = ["Roses", "Beans"].map((label) => ({ label, description: "" }));
		const questions = [{ question, header: "Pick", multiSelect: false, options }];
		this.events.emit("rpiv:ask-user:prompt", { toolCallId: CALL, questions });
	}
}

/** Another extension in the same Pi, as the one of the Herdr app: it publishes inside the event, and takes its answer. */
function otherExtension(pi: Pi): void {
	pi.events.on("rpiv:ask-user:prompt", (event) => {
		const { toolCallId } = event as Fields;
		const id = `req_${randomBytes(16).toString("hex")}`;
		const expires_at = new Date(Date.now() + 20_000).toISOString();
		const names = { id, session: SESSION, terminal: "t7", tool_call_id: toolCallId };
		mkdirSync(folder, { recursive: true, mode: 0o700 });
		const record = { ...names, status: "pending", expires_at };
		writeFileSync(join(folder, `${id}.json`), JSON.stringify(record), { mode: 0o600 });
		const poll = setInterval(() => {
			if (!existsSync(join(folder, `${id}.answer.json`))) return;
			clearInterval(poll);
			const answers = [{ questionIndex: 0, optionIndexes: [0] }];
			pi.events.emit("rpiv:ask-user:answer", { toolCallId, requestId: id, answers });
		}, 20);
		poll.unref();
	});
}

const read = async (name: string): Promise<Fields> => JSON.parse(await readFile(join(folder, name), "utf8"));

/** The names in the folder, when `done` says that they are all there. */
async function files(done: (names: readonly string[]) => boolean): Promise<string[]> {
	for (let tries = 0; tries < 100; tries++) {
		const names = (await readdir(folder).catch(() => [])).filter((name) => name.startsWith("req_"));
		if (done(names)) return names;
		await sleep(50, context);
	}
	throw new Error(`the folder has only: ${await readdir(folder)}`);
}

/** The records of the call. */
async function recordsOfCall(): Promise<Fields[]> {
	const names = await files((names) => names.some(isRecord));
	const records = await Promise.all(names.filter(isRecord).map(read));
	return records.filter(({ tool_call_id }) => tool_call_id === CALL);
}

const isRecord = (name: string) => /^req_[0-9a-f]+\.json$/.test(name);

const answerFor = (id: unknown, label: string) =>
	writeFile(
		join(folder, `${id}.answer.json`),
		JSON.stringify({
			v: 1,
			id,
			session: SESSION,
			terminal: "t7",
			decision: "accept",
			answers: [{ question_index: 0, selected: [label], custom_text: null }],
		}),
		{ mode: 0o600, flag: "wx" },
	);

beforeEach(async () => {
	folder = join(await mkdtemp(join(tmpdir(), "pi-chat-")), "requests");
	process.env.HC_TERMINAL_ID = "t7";
	process.env.HERDR_CHAT_REQUESTS_DIR = folder;
	written = [];
	pi = new StandInPi();
});

afterEach(async () => {
	keepingOutput(() => pi.end());
	for (const [name, value] of Object.entries({ HC_TERMINAL_ID, HERDR_CHAT_REQUESTS_DIR })) {
		if (value === undefined) delete process.env[name];
		else process.env[name] = value;
	}
	await rm(join(folder, ".."), { recursive: true, force: true });
});

/** Runs `step` and keeps what it writes to the terminal. */
function keepingOutput(step: () => void): void {
	const write = mock.method(process.stdout, "write", (text: string) => written.push(text) > 0);
	try {
		step();
	} finally {
		write.mock.restore();
	}
}

/** The records with which a Pi names its session and its process: the name, the app, the title and the message. */
const NAMES = [
	["desktop-chat", "pi", SESSION, FILE],
	["pi-process", "pi", SESSION, `${process.pid}`],
];

/** The records that the Pi wrote to its terminal, by name: their order does not matter. */
function namesWritten(): (string | undefined)[][] {
	const text = (base64 = "") => Buffer.from(base64, "base64").toString();
	const records = [...written.join("").matchAll(/\]7501;([^\p{Cc}]*)/gu)].map(([, record = ""]) => {
		const { id, app, title, msg } = Object.fromEntries(record.split(":").map((field) => field.split(/=(.*)/s, 2)));
		return [id, app, text(title), text(msg)];
	});
	return records.sort();
}

describe("a Pi with this extension", () => {
	it("names its session, and gets one answer to its question", async () => {
		piChat(pi);
		keepingOutput(() => pi.start());
		assert.deepEqual(namesWritten(), NAMES);

		pi.ask();
		const [{ id, status } = {}, ...more] = await recordsOfCall();
		assert.deepEqual([status, more], ["pending", []]);
		await answerFor(id, "Beans");
		await files((names) => names.includes(`${id}.receipt.json`));
		assert.equal((await read(`${id}.receipt.json`)).applied, true);
		assert.equal((await recordsOfCall())[0]?.status, "closed");
		assert.deepEqual(pi.answers, [[{ questionIndex: 0, optionIndexes: [1] }]]);
	});

	it("names its session again when a run starts, because hc can have dropped the records", () => {
		piChat(pi);
		keepingOutput(() => pi.start());
		written = [];
		keepingOutput(() => pi.run());
		assert.deepEqual(namesWritten(), NAMES);
	});

	it("leaves no file of a question when its session has none", async () => {
		piChat(pi);
		keepingOutput(() => pi.startWithoutFile());
		pi.ask();
		// A question is published in a microtask, so before this timer.
		await sleep(0, context);
		assert.equal(existsSync(folder), false);
	});

	it("writes nothing to the output of a run without a screen", () => {
		piChat(pi);
		keepingOutput(() => {
			pi.start("print");
			pi.end("print");
		});
		assert.deepEqual(written, []);
	});

	it("publishes the new words when a call asks anew at once", async () => {
		piChat(pi);
		keepingOutput(() => pi.start());
		pi.ask("Old?");
		pi.ask("New?");
		const waiting = (await recordsOfCall()).filter(({ status }) => status === "pending");
		assert.deepEqual(
			waiting.map(({ questions }) => (questions as Fields[])[0]?.question),
			["New?"],
		);
	});
});

describe("a Pi that also has the extension of the Herdr app", () => {
	for (const order of ["first", "last"])
		it(`has one record and one answer for a question when that one is loaded ${order}`, async () => {
			if (order === "first") otherExtension(pi);
			piChat(pi);
			if (order === "last") otherExtension(pi);
			keepingOutput(() => pi.start());
			pi.ask();
			const [{ id } = {}] = await recordsOfCall();
			await answerFor(id, "Roses");
			for (let tries = 0; pi.answers.length === 0 && tries < 100; tries++) await sleep(20, context);
			assert.equal((await recordsOfCall()).length, 1);
			assert.deepEqual(pi.answers, [[{ questionIndex: 0, optionIndexes: [0] }]]);
		});
});
