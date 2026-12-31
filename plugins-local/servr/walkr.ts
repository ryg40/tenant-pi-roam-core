// Walkr as this plugin uses it: its live server on the computer that holds the data, asked through servr's own pass
// (`bridge.ts`). `passWalkr` reuses one idle-closed Python bridge process (locally or over ssh) so interactive opens,
// switches, polls and submits avoid spawning Python/SSH on every request while keeping single-shot POST guarantees.

import { type ChildProcessByStdio, spawn } from "node:child_process";
import type { Readable, Writable } from "node:stream";
import { arr, bool, int, nullable, obj, type Schema, str } from "@earendil-works/pi-roam/v1";
import { BRIDGE } from "./bridge.ts";
import type { Why } from "./own.ts";
import { ServrFailure } from "./run.ts";
import { type Ask, ask, decodeEnvelope, remoteHost, SSH_OPTIONS, servrOn } from "./store-host.ts";
import type { WalkrWaitingRead } from "./walkr-arrivals.ts";
import { PASS_BODY_MAX, PassAnswer, type PassRequest } from "./walkr-own.ts";

/** Per-request deadline matching `store-host.ts` (longer than Python's 50 s alarm + 10 s connect timeout). */
const ASK_MS = 65_000;
/** Idle lifetime of the persistent bridge worker before it closes stdin and exits cleanly. */
const IDLE_MS = 60_000;
/** Largest compressed frame from the worker (matches `run.ts`). */
const OUTPUT_MAX = 32 * 1024 * 1024;
/** SSH options for the persistent bridge worker: detects a dead link in ~10 s instead of waiting for ASK_MS. */
const WORKER_SSH_OPTIONS = [...SSH_OPTIONS, "-o", "ServerAliveInterval=5", "-o", "ServerAliveCountMax=2"];
/** Static bootstrap reading the length-prefixed `BRIDGE` source from stdin and running `serve()`. No secrets in argv. */
const SERVE_BOOT = 'import sys;ns={};exec(sys.stdin.buffer.read(int(sys.stdin.buffer.readline())),ns);ns["serve"]()';
const BRIDGE_HEADER = Buffer.concat([
	Buffer.from(`${Buffer.byteLength(BRIDGE, "utf8")}\n`, "utf8"),
	Buffer.from(BRIDGE, "utf8"),
]);

const WaitingEntry = obj({ id: str(), title: str(), repo: str() });
const WaitingSnapshot = obj({
	count: nullable(int()),
	waiting: arr(WaitingEntry),
	notWaiting: arr(str()),
	archived: arr(str()),
	limited: bool(),
});

/** Persistent, idle-closed bridge runner owned by `Desk` in `walkr-server.ts`. */
export type WalkrRunner = {
	readonly ask: <T>(
		words: Ask,
		answer: Schema<T>,
		retryOnStaleWorker: boolean,
		onToken?: (token: string | null) => void,
	) => Promise<T>;
	readonly close: () => void;
};

/** Where Walkr is asked: servr's configured folder there, the page token in server memory, and its warm runner. */
export type Walkr = {
	readonly folder: () => string | undefined;
	readonly grant: { token: string | null };
	readonly runner: WalkrRunner;
};

/**
 * Waiting count and sessions on the configured host, for the title-bar link, right rail, and arrival toasts.
 * Reads the Compare and Feedback records once without asking the Walkr server.
 */
export async function waitingSnapshot(folder: string | undefined): Promise<WalkrWaitingRead> {
	const remote = await remoteHost();
	const answer = await ask({ op: "walkr-count", servr: folder }, WaitingSnapshot, undefined, remote);
	return { machine: remote ?? "", ...answer };
}

/** Passes one GET or POST for Walkr's page through `bridge.ts` and servr's own allow list. */
export async function passWalkr(walkr: Walkr, request: PassRequest, protocol: number): Promise<PassAnswer> {
	const isGet = request.method === "GET";
	let body: unknown;
	if (isGet) {
		if (request.body !== undefined) throw new ServrFailure("refused", "A GET request takes no body.");
	} else {
		body = request.body ?? {};
		if (Buffer.byteLength(JSON.stringify(body), "utf8") > PASS_BODY_MAX) {
			return { kind: "body-too-large" };
		}
	}
	// Never retry a POST if the worker drops mid-request: the write may already have reached Walkr.
	return await walkr.runner.ask(
		{
			op: "walkr-pass",
			servr: walkr.folder(),
			token: walkr.grant.token,
			method: request.method,
			path: request.path,
			...(isGet ? {} : { body }),
			protocol,
		},
		PassAnswer,
		isGet,
		(token) => {
			walkr.grant.token = token;
		},
	);
}

type ActiveWorker = {
	readonly child: ChildProcessByStdio<Writable, Readable, null>;
	readonly remote: string | null;
	readonly servr: string;
	used: boolean;
	alive: boolean;
	kill: () => void;
	exchange: (line: Buffer) => Promise<Buffer>;
};

/** Creates one serial, idle-closed Python bridge runner for Walkr requests. */
export function createWalkrRunner(): WalkrRunner {
	let worker: ActiveWorker | null = null;
	let idleTimer: NodeJS.Timeout | undefined;
	let closed = false;
	let tail: Promise<unknown> = Promise.resolve();

	const clearIdle = () => {
		if (idleTimer !== undefined) {
			clearTimeout(idleTimer);
			idleTimer = undefined;
		}
	};

	const dropWorker = () => {
		clearIdle();
		if (worker !== null) {
			const old = worker;
			worker = null;
			old.kill();
		}
	};

	const armIdle = () => {
		clearIdle();
		if (closed || worker === null) return;
		idleTimer = setTimeout(() => {
			idleTimer = undefined;
			if (worker === null) return;
			const old = worker;
			worker = null;
			old.alive = false;
			try {
				old.child.stdin.end();
			} catch {}
			const fallback = setTimeout(() => old.kill(), 1000);
			fallback.unref();
			old.child.once("exit", () => clearTimeout(fallback));
		}, IDLE_MS);
		idleTimer.unref();
	};

	const spawnWorker = (remote: string | null, servr: string): ActiveWorker => {
		const program = remote === null ? "python3" : "ssh";
		const args =
			remote === null
				? ["-I", "-B", "-c", SERVE_BOOT]
				: [...WORKER_SSH_OPTIONS, "--", remote, `python3 -I -B -c '${SERVE_BOOT}'`];
		const child = spawn(program, args, { detached: true, stdio: ["pipe", "pipe", "ignore"] });
		let buf: Buffer = Buffer.alloc(0);
		let expectedLen: number | null = null;
		let pending: {
			readonly resolve: (frame: Buffer) => void;
			readonly reject: (err: Error) => void;
			readonly timer: NodeJS.Timeout;
		} | null = null;

		const kill = () => {
			state.alive = false;
			try {
				if (child.pid !== undefined) process.kill(-child.pid, "SIGKILL");
			} catch {}
		};

		const failPending = (why: Why, detail = "") => {
			state.alive = false;
			if (pending !== null) {
				const cur = pending;
				pending = null;
				clearTimeout(cur.timer);
				cur.reject(new ServrFailure(why, detail));
			}
		};

		const abort = (why: Why) => {
			kill();
			failPending(why);
		};

		const tryDeliver = () => {
			while (pending !== null) {
				if (expectedLen === null) {
					const nl = buf.indexOf(10);
					if (nl < 0) {
						if (buf.length > 32) abort("unreadable");
						return;
					}
					const lenText = buf.subarray(0, nl).toString("ascii");
					if (!/^\d+$/.test(lenText)) return abort("unreadable");
					const len = Number(lenText);
					if (len > OUTPUT_MAX) return abort("too-large");
					expectedLen = len;
					buf = buf.subarray(nl + 1);
				}
				if (buf.length < expectedLen) return;
				const frame = buf.subarray(0, expectedLen);
				buf = buf.subarray(expectedLen);
				expectedLen = null;
				const cur = pending;
				pending = null;
				clearTimeout(cur.timer);
				cur.resolve(frame);
			}
		};

		const state: ActiveWorker = {
			child,
			remote,
			servr,
			used: false,
			alive: true,
			kill,
			exchange: (line) =>
				new Promise<Buffer>((resolve, reject) => {
					if (closed || !state.alive) {
						reject(new ServrFailure(closed || remote === null ? "failed" : "connection"));
						return;
					}
					const timer = setTimeout(() => {
						kill();
						failPending("timeout");
					}, ASK_MS);
					pending = { resolve, reject, timer };
					child.stdin.write(line);
					tryDeliver();
				}),
		};

		child.stdout.on("data", (chunk: Buffer) => {
			if (!state.alive) return;
			buf = buf.length === 0 ? chunk : Buffer.concat([buf, chunk]);
			tryDeliver();
		});
		child.stdin.on("error", () => {});
		child.on("error", (error: NodeJS.ErrnoException) => {
			const missing = error.code === "ENOENT" || error.code === "EACCES";
			failPending(missing ? "no-program" : "failed", program);
		});
		child.on("close", (code) => {
			if (worker === state) worker = null;
			if (remote !== null && code === 255) failPending("connection");
			else if (remote !== null && code === 127) failPending("no-program", "python3");
			else failPending(remote === null ? "failed" : "connection");
		});
		child.stdin.write(BRIDGE_HEADER);
		return state;
	};

	const runOne = async <T>(
		words: Ask,
		answer: Schema<T>,
		retryOnStaleWorker: boolean,
		onToken?: (token: string | null) => void,
	): Promise<T> => {
		if (closed) throw new ServrFailure("failed");
		const remote = await remoteHost();
		const servr = await servrOn(remote, words.servr);
		if (closed) throw new ServrFailure("failed");
		clearIdle();
		const line = Buffer.from(`${Buffer.from(JSON.stringify({ ...words, servr })).toString("base64")}\n`, "ascii");

		const runOnWorker = async (): Promise<Buffer> => {
			for (let attempt = 0; attempt < 2; attempt++) {
				if (closed) throw new ServrFailure("failed");
				if (
					worker === null ||
					!worker.alive ||
					worker.remote !== remote ||
					worker.servr !== servr ||
					worker.child.exitCode !== null ||
					worker.child.stdin.destroyed
				) {
					dropWorker();
					if (closed) throw new ServrFailure("failed");
					worker = spawnWorker(remote, servr);
				}
				const current = worker;
				const wasUsed = current.used;
				try {
					const frame = await current.exchange(line);
					if (closed) {
						dropWorker();
						throw new ServrFailure("failed");
					}
					current.used = true;
					return frame;
				} catch (error) {
					if (worker === current) dropWorker();
					const workerEnded =
						error instanceof ServrFailure &&
						(error.failure.why === "failed" || error.failure.why === "connection");
					// Retry a GET once only when an already-used worker ended, never after timeout, too-large, or unreadable.
					if (attempt === 0 && retryOnStaleWorker && wasUsed && workerEnded && !closed) continue;
					throw error;
				}
			}
			throw new ServrFailure("failed");
		};

		try {
			const result = await decodeEnvelope(await runOnWorker(), answer, onToken);
			if (closed) throw new ServrFailure("failed");
			return result;
		} finally {
			if (closed) dropWorker();
			else armIdle();
		}
	};

	return {
		ask: <T>(
			words: Ask,
			answer: Schema<T>,
			retryOnStaleWorker: boolean,
			onToken?: (token: string | null) => void,
		) => {
			if (closed) return Promise.reject(new ServrFailure("failed"));
			const next = tail.then(() => runOne(words, answer, retryOnStaleWorker, onToken));
			tail = next.catch(() => {});
			return next;
		},
		close: () => {
			closed = true;
			dropWorker();
		},
	};
}
