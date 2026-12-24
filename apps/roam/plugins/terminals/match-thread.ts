// Runs the agents' `match` patterns on terminal output in a worker thread, so a test can be stopped at a time limit. One
// thread serves every wait, one test at a time, each at most `LIMIT_MS`: a test past it ends with its thread, and the next
// test starts another. The thread exits after a while without tests.

import { Worker } from "node:worker_threads";

/** What one test takes: the pattern as a `match` wait has it, and the text. */
type MatchTest = { readonly pattern: string; readonly ignoreCase: boolean; readonly text: string };

/** The thread's reply: whether the pattern matched, or why the engine gave up (a pattern too large for it). */
type MatchReply =
	| { readonly kind: "tested"; readonly found: boolean }
	| { readonly kind: "failed"; readonly why: string };

/** A pattern stopped at the time limit, or one the engine gave up on. */
export class SlowPattern extends Error {}

/** How long one test may take. */
const LIMIT_MS = 1000;

/** How long the thread stays without tests: a wait tests again soon after new output. */
const IDLE_MS = 10_000;

/** Tests patterns off the server's event loop, in the order asked. */
export class MatchThread {
	#worker: Worker | undefined;
	#idle: ReturnType<typeof setTimeout> | undefined;
	/** Settles once every test asked so far is done; never rejects. */
	#last: Promise<unknown> = Promise.resolve();
	#waiting = 0;

	/**
	 * Whether the pattern (multiline) of a test matches its text; rejects with `SlowPattern` for one stopped. `next` gives
	 * the test when its turn comes, and another one for the same turn after each that didn't match; `undefined` ends the
	 * turn and answers `false`.
	 */
	test(next: () => MatchTest | undefined): Promise<boolean> {
		clearTimeout(this.#idle);
		this.#waiting += 1;
		const found = this.#last.then(async () => {
			for (let test = next(); test !== undefined; test = next()) if (await this.#run(test)) return true;
			return false;
		});
		this.#last = found.then(
			() => this.#done(),
			() => this.#done(),
		);
		return found;
	}

	#done(): void {
		this.#waiting -= 1;
		if (this.#waiting > 0) return;
		this.#idle = setTimeout(() => this.#stop(), IDLE_MS);
		this.#idle.unref();
	}

	#stop(): void {
		void this.#worker?.terminate();
		this.#worker = undefined;
	}

	async #run(test: MatchTest): Promise<boolean> {
		const worker = this.#worker ?? (await this.#start());
		const reply = await new Promise<MatchReply | undefined>((resolve, reject) => {
			const settle = () => {
				clearTimeout(limit);
				worker.off("message", answered);
				worker.off("error", failed);
				worker.off("exit", exited);
			};
			const answered = (reply: MatchReply) => {
				settle();
				resolve(reply);
			};
			const failed = (error: unknown) => {
				settle();
				this.#stop();
				reject(error);
			};
			const exited = (code: number) => failed(new Error(`The match thread exited with code ${code}`));
			// The reply may be here already: one turn takes it first.
			const limit = setTimeout(() => {
				setImmediate(() => {
					settle();
					resolve(undefined);
				});
			}, LIMIT_MS);
			worker.on("message", answered);
			worker.on("error", failed);
			worker.on("exit", exited);
			worker.postMessage(test);
		});
		if (reply === undefined) {
			this.#stop();
			throw new SlowPattern(`The pattern was stopped after ${LIMIT_MS} ms`);
		}
		switch (reply.kind) {
			case "tested":
				return reply.found;
			case "failed":
				throw new SlowPattern(reply.why);
		}
	}

	/** A new thread, once it runs: its start doesn't count for a test's limit. */
	async #start(): Promise<Worker> {
		const worker = new Worker(THREAD, { eval: true, execArgv: [], env: {} });
		// The server ends without waiting for it.
		worker.unref();
		await new Promise<void>((resolve, reject) => {
			worker.once("online", resolve);
			worker.once("error", reject);
			worker.once("exit", (code) => reject(new Error(`The match thread exited with code ${code}`)));
		});
		this.#worker = worker;
		return worker;
	}
}

/** The thread's code: text, as a plugin's facet is one built script with no file a thread could load. */
const THREAD = `
const { parentPort } = require("node:worker_threads");
parentPort.on("message", ({ pattern, ignoreCase, text }) => {
	let reply;
	try {
		reply = { kind: "tested", found: new RegExp(pattern, ignoreCase ? "mi" : "m").test(text) };
	} catch (error) {
		reply = { kind: "failed", why: String(error) };
	}
	parentPort.postMessage(reply);
});
`;
