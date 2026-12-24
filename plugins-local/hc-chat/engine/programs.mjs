// Runs other programs: on this machine, or through `hc exec` on another one. Never through a shell.
//
// From the chat bridge of a fork of Herdr (Apache-2.0, see LICENSE), changed for Pi Roam.

import { spawn } from "node:child_process";
import { statSync } from "node:fs";
import { homedir } from "node:os";
import { parseObject } from "./lines.mjs";
import { BridgeError } from "./output.mjs";

/** The most bytes of an output that are kept, and of the answer of `hc exec`, which holds both outputs in base64. */
const OUTPUT_BYTES = 8 * 1024 * 1024;
const REMOTE_BYTES = 12 * 1024 * 1024;

/** How much longer `hc exec` may take than its program: the other machine ends the program first and says so. */
const REMOTE_GRACE_MS = 5_000;

/** The programs that run now, each with a promise that settles when it has ended. */
const children = new Map();

/**
 * Runs a program: `{ code, stdout, stderr, stdoutCut }`. `machine`: another machine that runs it. `input`: its standard
 * input. Rejects when it takes longer than `limit` ms, and, with `notStarted`, when it cannot start.
 */
export function exec(command, args, { machine = null, limit, input = null }) {
	return machine === null ? runHere(command, args, { limit, input }) : runThere(machine, command, args, limit, input);
}

/**
 * Runs `hc`, as from no terminal: with the `HC_TERMINAL_ID` of the program that started the engine, a send would come
 * from that terminal, and a read would count as seen by it.
 */
export function runHc(args, { limit = 30_000, input = null, maxBytes = OUTPUT_BYTES } = {}) {
	return runHere("hc", args, { limit, input, maxBytes, env: hcEnv() });
}

/** The environment for `hc` with which it never starts a core of its own: its state folder is no folder. */
export function hcEnv() {
	if (!statSync("/dev/null", { throwIfNoEntry: false })?.isCharacterDevice()) {
		throw new BridgeError("unsupported", "The chat engine cannot keep hc from starting a core on this system.");
	}
	const { HC_TERMINAL_ID: _own, ...env } = process.env;
	return { ...env, XDG_STATE_HOME: "/dev/null" };
}

function runHere(command, args, { limit, input, maxBytes = OUTPUT_BYTES, env = process.env }) {
	return new Promise((resolve, reject) => {
		const child = spawn(command, args, {
			cwd: homedir(),
			env,
			stdio: [input === null ? "ignore" : "pipe", "pipe", "pipe"],
		});
		children.set(child, ended(child));
		const stdout = collect(child.stdout, maxBytes);
		const stderr = collect(child.stderr, maxBytes);
		const timer = setTimeout(() => {
			stopProgram(child);
			reject(new Error(`${command} took longer than ${limit / 1000} s and was stopped`));
		}, limit);
		child.on("error", (error) => {
			children.delete(child);
			clearTimeout(timer);
			reject(Object.assign(new Error(`cannot run ${command}: ${error.message}`), { notStarted: true }));
		});
		child.on("close", (code) => {
			children.delete(child);
			clearTimeout(timer);
			resolve({ code: code ?? -1, stdout: stdout.text(), stderr: stderr.text(), stdoutCut: stdout.cut() });
		});
		if (input === null) return;
		child.stdin.on("error", () => {});
		child.stdin.end(input);
	});
}

async function runThere(machine, command, args, limit, input) {
	const stdin = input === null ? [] : ["-i"];
	const hcArgs = ["exec", ...stdin, "--json", "--on", machine, "--timeout", `${limit / 1000}`, "--", command, ...args];
	const res = await runHc(hcArgs, { limit: limit + REMOTE_GRACE_MS, input, maxBytes: REMOTE_BYTES });
	const data = parseObject(res.stdout) ?? parseObject(res.stderr);
	if (data === null) throw new Error(`hc exec: ${res.stderr.trim() || `exit ${res.code}`}`);
	if (data.error) throw new Error(data.error.message || "hc exec failed");
	if (data.timed_out === true) throw new Error(`${command} took longer than ${limit / 1000} s on the other machine`);
	const stdout = Buffer.from(data.stdout ?? "", "base64");
	const stderr = Buffer.from(data.stderr ?? "", "base64");
	return {
		code: typeof data.code === "number" ? data.code : -1,
		stdout: stdout.toString("utf8", 0, OUTPUT_BYTES),
		stderr: stderr.toString("utf8", 0, OUTPUT_BYTES),
		stdoutCut: stdout.length > OUTPUT_BYTES,
	};
}

/** Takes the first `maxBytes` of a stream; the rest is read and dropped. */
function collect(stream, maxBytes) {
	const chunks = [];
	let room = maxBytes;
	stream.on("data", (chunk) => {
		if (room > 0) chunks.push(chunk.subarray(0, room));
		room -= chunk.length;
	});
	return { text: () => Buffer.concat(chunks).toString("utf8"), cut: () => room < 0 };
}

/** Settles when `child` has ended, or when it never started. An `error` of a started child comes before its end. */
export function ended(child) {
	if (child.pid === undefined || child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
	return new Promise((resolve) => child.once("exit", resolve));
}

/** Ends each program of `exec` and `runHc` that runs now. Settles when each one has ended. */
export function stopPrograms() {
	const ends = [...children.values()];
	for (const child of children.keys()) stopProgram(child);
	return Promise.all(ends);
}

function stopProgram(child) {
	child.kill("SIGKILL");
	// A program that it started can hold the pipes open.
	child.stdin?.destroy();
	child.stdout.destroy();
	child.stderr.destroy();
}
