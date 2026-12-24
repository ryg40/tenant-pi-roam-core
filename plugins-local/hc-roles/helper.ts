// Runs `herdr-role-set` of tenant-pi, which owns every rule of a role set, on the machine of the space. No shell, a time
// limit and a limit on its output; here in a process group of its own, on another machine through hc.

import { spawn } from "node:child_process";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";
import { CoreLost, CoreRefusal, type Json, json, text, withCore } from "./core.ts";

/** How a run ended. `stopped`: this plugin ended it, or a signal did, so what it did is not known. */
export type Ran =
	| { readonly kind: "ended"; readonly code: number; readonly lines: readonly Json[] }
	| { readonly kind: "stopped"; readonly why: string; readonly lines: readonly Json[] }
	| { readonly kind: "missing"; readonly why: string };

/** The program. The installer of the kit links it into `~/.local/bin`, which the path of a service can lack. */
const HELPER = "herdr-role-set";

/** The most bytes that it may print. */
const OUTPUT_MAX = 4 * 1024 * 1024;

/** From the request to end until the group is killed. */
const GRACE_MS = 3_000;

/** How long the output is read after the program ended: a child that it left behind can hold it open for good. */
const DRAIN_MS = 1_000;

/** Runs the helper of `machine` with `args`. It prints one JSON object on each line; other lines are left out. */
export function runHelper(args: readonly string[], timeoutMs: number, machine: string): Promise<Ran> {
	return machine === "" ? runHere(args, timeoutMs) : runThere(args, timeoutMs, machine);
}

/** The longest run that hc allows on another machine. */
const THERE_MAX_S = 600;

/** The path from the home folder, where hc starts a program: a session of ssh has no `~/.local/bin` in its path. */
async function runThere(args: readonly string[], timeoutMs: number, on: string): Promise<Ran> {
	const timeout = Math.min(timeoutMs / 1000, THERE_MAX_S);
	const params = { argv: [`.local/bin/${HELPER}`, ...args], on, timeout };
	try {
		const ran = await withCore((call) => call("machine.exec", params, timeout * 1000 + 5_000));
		const lines = linesOf(Buffer.from(text(ran.stdout), "base64").toString("utf8"));
		if (ran.timed_out === true) return { kind: "stopped", why: `no answer after ${timeout} seconds`, lines };
		if (typeof ran.code !== "number") return { kind: "stopped", why: `ended by signal ${ran.signal}`, lines };
		return { kind: "ended", code: ran.code, lines };
	} catch (error) {
		if (!(error instanceof CoreLost || error instanceof CoreRefusal)) throw error;
		const never = error instanceof CoreLost ? error.why === "no-core" : NEVER_RAN.has(error.kind);
		return never ? { kind: "missing", why: error.message } : { kind: "stopped", why: error.message, lines: [] };
	}
}

/** The refusals of hc that say that the program did not begin. After any other the end is not known. */
const NEVER_RAN = new Set(["spawn_failed", "machine_unknown", "invalid_params"]);

function runHere(args: readonly string[], timeoutMs: number): Promise<Ran> {
	const { promise, resolve } = Promise.withResolvers<Ran>();
	const path = [process.env.PATH, join(homedir(), ".local", "bin")].filter(Boolean).join(delimiter);
	const child = spawn(HELPER, args, {
		cwd: homedir(),
		detached: true,
		env: { ...process.env, PATH: path },
		stdio: ["ignore", "pipe", "ignore"],
	});
	const chunks: Buffer[] = [];
	let size = 0;
	let stopped = "";
	let killer: NodeJS.Timeout | undefined;
	let drain: NodeJS.Timeout | undefined;
	const signal = (name: NodeJS.Signals) => {
		try {
			// The group: it runs other programs as children.
			if (child.pid !== undefined) process.kill(-child.pid, name);
		} catch {
			// It ended meanwhile.
		}
	};
	const end = (ran: Ran) => {
		clearTimeout(timer);
		clearTimeout(killer);
		clearTimeout(drain);
		resolve(ran);
	};
	const stop = (why: string) => {
		if (stopped !== "") return;
		stopped = why;
		signal("SIGTERM");
		killer = setTimeout(() => {
			signal("SIGKILL");
			end({ kind: "stopped", why, lines: linesOf(Buffer.concat(chunks).toString("utf8")) });
		}, GRACE_MS);
	};
	const timer = setTimeout(() => stop(`no answer after ${timeoutMs / 1000} seconds`), timeoutMs);
	child.stdout.on("data", (chunk: Buffer) => {
		size += chunk.length;
		if (size > OUTPUT_MAX) stop("too much output");
		else chunks.push(chunk);
	});
	child.on("error", ({ message }) => end({ kind: "missing", why: message }));
	child.on("exit", () => {
		drain = setTimeout(() => child.stdout.destroy(), DRAIN_MS);
	});
	child.on("close", (code, name) => {
		const lines = linesOf(Buffer.concat(chunks).toString("utf8"));
		if (stopped !== "" || code === null) end({ kind: "stopped", why: stopped || `ended by ${name}`, lines });
		else end({ kind: "ended", code, lines });
	});
	return promise;
}

function linesOf(output: string): Json[] {
	return output.split("\n").flatMap((line) => {
		if (!line.startsWith("{")) return [];
		try {
			return [json(JSON.parse(line))];
		} catch {
			return [];
		}
	});
}

/** A text of the helper for a person: one line without control or format characters, at most 300 characters. */
export function lineOf(value: unknown): string {
	if (typeof value !== "string") return "";
	const line = value
		.replace(/[\p{Cf}\p{Cs}]/gu, "")
		.replace(/[\p{Cc}\s]+/gu, " ")
		.trim();
	const cut = Array.from(line);
	return cut.length <= 300 ? line : `${cut.slice(0, 299).join("")}…`;
}

/** What a run said: its answer, or why there is none. */
export type Said = { readonly kind: "answer"; readonly answer: Json } | { readonly kind: "none"; readonly why: string };

/** The answer of a read: the last line of a run that ended well. */
export function answerOf(ran: Ran): Said {
	if (ran.kind !== "ended") return { kind: "none", why: `${HELPER}: ${ran.why}` };
	const answer = ran.lines.at(-1);
	if (answer?.version !== 1)
		return { kind: "none", why: `${HELPER}: exit code ${ran.code}, and no answer that can be read` };
	if (ran.code !== 0 || answer.ok !== true)
		return { kind: "none", why: lineOf(answer.error) || `${HELPER}: exit code ${ran.code}` };
	return { kind: "answer", answer };
}
