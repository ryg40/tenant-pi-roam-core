// Runs the chat engine (`engine/`) as a child program: one answer (`list`, `screen`) or its stream of lines. Never through
// a shell. Its standard input takes the commands of the owner (`commands.ts`), and nothing else.

import { type ChildProcess, type ChildProcessByStdio, spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Readable, Writable } from "node:stream";
import { pluginFile } from "@earendil-works/chord/plugins";
import type { Context } from "@earendil-works/pi-roam/v1";
import type { Commands } from "./commands.ts";
import { HARNESS_ENVIRONMENT } from "./harnesses.ts";
import { BRIDGE_CODES, isAddress, type Problem } from "./own.ts";
import { type Fields, fieldsOf, textOf } from "./wire.ts";

/** The longest wait for one answer. The engine itself waits at most 4 seconds for hc. */
const ANSWER_MS = 10_000;

/** The longest answer: more than a screen (64 KiB) and a list of thousands of terminals. */
const ANSWER_MAX = 8 * 1024 * 1024;

/** The longest line of the stream in characters: the engine's 262,144 bytes, with room. */
const LINE_MAX = 512 * 1024;

/** How long the engine has to end after its signal: it needs 2 seconds at most. */
const END_MS = 2500;

/** How long a command that is on its way may take when the last page closes: a phone locks right after a send. */
const FINISH_MS = 20_000; // Pi can spend 15 seconds refreshing its list after a model command.

/**
 * What the engine gets of the environment: what it and hc need to find their files, the family of the Pi for a `pi-roam`,
 * and no secret of the Pi.
 */
const ENVIRONMENT = [
	"PATH",
	"HOME",
	"USER",
	"LANG",
	"LC_ALL",
	"XDG_RUNTIME_DIR",
	"XDG_CONFIG_HOME",
	"HC_SOCKET",
	"HC_SESSION",
	"HERDR_CHAT_REQUESTS_DIR",
	"PI_CODING_AGENT_DIR",
	"PI_ROAM_FAMILY",
	...HARNESS_ENVIRONMENT,
];

/** A failure of the engine as the page shows it. */
export class BridgeError extends Error {
	readonly problem: Problem;
	constructor(code: Problem["code"], text = "") {
		super(`the chat engine: ${code} ${text}`);
		this.problem = { code, text };
	}
}

/** The Herdr home of the Pi's user: its chat pane keeps the pictures of its messages there. */
export function herdrHome(): string {
	const config = process.env.XDG_CONFIG_HOME || join(homedir(), ".config");
	return process.env.HERDR_APP_HOME || join(config, "herdr-app");
}

/** The answer of the modes `list`, `terminals` and `screen`. Throws a `BridgeError`. */
export async function ask(args: readonly ["list" | "terminals"] | readonly ["screen", string], ctx: Context) {
	const child = start(args, ctx);
	let silent = false;
	const timer = setTimeout(() => {
		silent = true;
		kill(child);
	}, ANSWER_MS);
	try {
		let answer = "";
		for await (const chunk of child.stdout) {
			answer += chunk;
			if (answer.length > ANSWER_MAX) throw new BridgeError("protocol", "a too long answer");
		}
		if (silent) throw new BridgeError("silent");
		const line = answer.trim();
		if (line === "") throw new BridgeError("ended");
		const fields = parsed(line);
		if (fields.type === "error") throw bridgeError(fields);
		return fields;
	} finally {
		clearTimeout(timer);
		end(child);
	}
}

/**
 * The lines of a live stream or a single read of a previous chat. Only a live stream gets commands.
 * Throws a `BridgeError`.
 */
export async function* stream(
	args: readonly ["stream", string] | readonly ["history", string, string, string],
	ctx: Context,
	commands?: Commands,
): AsyncGenerator<Fields> {
	const child = start(args, ctx, () => (commands?.busy ? FINISH_MS : 0));
	commands?.connect((line) => void child.stdin.write(line));
	// The first line comes as fast as an answer does. After it, a stream may be quiet for as long as its agent is.
	let silent = false;
	const timer = setTimeout(() => {
		silent = true;
		kill(child);
	}, ANSWER_MS);
	try {
		let rest = "";
		for await (const chunk of child.stdout) {
			// Only the line feed ends a line; a text may hold other line separators.
			const lines = (rest + chunk).split("\n");
			rest = lines.pop() ?? "";
			if (rest.length > LINE_MAX) throw new BridgeError("protocol", "a too long line");
			if (lines.length > 0) clearTimeout(timer);
			for (const line of lines) {
				yield parsed(line);
			}
		}
		if (silent) throw new BridgeError("silent");
	} finally {
		clearTimeout(timer);
		commands?.lost();
		end(child);
	}
}

/** The error that a line of the type `error` tells. */
export function bridgeError(fields: Fields): BridgeError {
	const code = BRIDGE_CODES.find((known) => known === fields.code);
	return code === undefined
		? new BridgeError("other", textOf(fields.text) || textOf(fields.code))
		: new BridgeError(code, textOf(fields.text));
}

type Running = ChildProcessByStdio<Writable, Readable, null>;

/** Starts the engine; `ctx` ends it, `grace` milliseconds later. */
function start(args: readonly string[], ctx: Context, grace: () => number = () => 0): Running {
	const address = args[1];
	// The last check before the command line, whatever called.
	if (address !== undefined && !isAddress(address)) throw new BridgeError("protocol", "no address");
	const env = {
		...Object.fromEntries(ENVIRONMENT.flatMap((name) => (process.env[name] ? [[name, process.env[name]]] : []))),
		...coreSocket(),
	};
	// Standard input stays an open pipe: it closes when the Pi dies, and then the engine ends.
	const child = spawn(process.execPath, [pluginFile("engine/main.mjs"), ...args], {
		env,
		shell: false,
		stdio: ["pipe", "pipe", "ignore"],
		// A process group of its own, so that `kill` reaches the programs that the engine started.
		detached: true,
	});
	child.stdout.setEncoding("utf8");
	const stop = () => {
		const wait = grace();
		if (wait === 0) end(child);
		else setTimeout(() => end(child), wait).unref();
	};
	ctx.abortSignal?.addEventListener("abort", stop, { once: true });
	child.once("close", () => ctx.abortSignal?.removeEventListener("abort", stop));
	// An engine that something else killed leaves its programs behind. Only now is the ID of the group sure to be its own:
	// later it can belong to another program.
	child.once("exit", () => killGroup(child));
	// A program that cannot start closes its output too: the reader sees an end.
	child.on("error", () => {});
	child.stdin.on("error", () => {});
	if (ctx.abortSignal?.aborted) end(child);
	return child;
}

/**
 * Without `XDG_RUNTIME_DIR`: where the core of this account listens, for a program that starts `hc`. `hc` gets no state
 * folder here, so it finds neither a socket there nor the file with the place. Else `hc` finds the socket itself.
 */
function coreSocket(): { readonly HC_SOCKET?: string } {
	const { HC_SOCKET, HC_SESSION, XDG_RUNTIME_DIR, XDG_STATE_HOME } = process.env;
	if (HC_SOCKET || XDG_RUNTIME_DIR) return {};
	const session = HC_SESSION || "default";
	// Without a runtime folder, as on macOS, hc listens in its state folder. It stays there when the runtime folder comes
	// later, and core.lock says so. Any other place in that file can belong to another hc by now.
	const state = `${XDG_STATE_HOME || `${homedir()}/.local/state`}/herdr-core/${session}`;
	const own = `${state}/${session}.sock`;
	const stayed = existsSync(`${state}/core.lock`) && readFileSync(`${state}/core.lock`, "utf8") === own;
	const runtime = `/run/user/${process.getuid?.() ?? 0}`;
	return { HC_SOCKET: stayed || !existsSync(runtime) ? own : `${runtime}/herdr-core/${session}.sock` };
}

/** Ends the engine: its signal first, and by force when it does not follow. */
function end(child: ChildProcess): void {
	if (hasEnded(child) || child.killed) return;
	child.stdin?.end();
	child.kill("SIGTERM");
	const timer = setTimeout(() => kill(child), END_MS);
	child.once("exit", () => clearTimeout(timer));
}

/** Ends the engine by force, with the programs that it started: it cannot end them itself then. */
function kill(child: ChildProcess): void {
	if (!hasEnded(child)) killGroup(child);
}

function hasEnded(child: ChildProcess): boolean {
	return child.exitCode !== null || child.signalCode !== null;
}

/** Only for an engine that runs, or at its `exit`. */
function killGroup(child: ChildProcess): void {
	if (child.pid === undefined) return;
	try {
		process.kill(-child.pid, "SIGKILL");
	} catch {
		// The group is gone already.
	}
}

function parsed(line: string): Fields {
	let value: unknown;
	try {
		value = JSON.parse(line);
	} catch {
		throw new BridgeError("protocol", "no JSON");
	}
	return fieldsOf(value);
}
