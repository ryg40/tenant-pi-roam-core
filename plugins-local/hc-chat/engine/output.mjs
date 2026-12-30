// What the engine writes to standard output, and the errors that end it. "The lines of the engine" in docs/engine.md is the
// contract of these lines.
//
// From the chat bridge of a fork of Herdr (Apache-2.0, see LICENSE), changed for Pi Roam.

import { setTimeout as sleep } from "node:timers/promises";
import { fitLine } from "./fit.mjs";

/** A reader that takes no more bytes does not keep the engine from ending. */
const FLUSH_MS = 1_000;

/** An error with a code and a text of the contract. A page can show it: it names no path and no environment value. */
export class BridgeError extends Error {
	constructor(code, text, exitCode = 1) {
		super(text);
		this.code = code;
		this.exitCode = exitCode;
	}
}

const INTERNAL = "The chat engine failed. Its standard error names the cause.";

const errorFields = (error) =>
	error instanceof BridgeError ? { code: error.code, text: error.message } : { code: "internal", text: INTERNAL };

const exitCodeOf = (error) => (error instanceof BridgeError ? error.exitCode : 1);

/** The output of the modes `list` and `screen`: one JSON document, or one error line. */
export class DocumentOutput {
	write(value) {
		process.stdout.write(`${JSON.stringify(value)}\n`);
	}

	fail(error) {
		this.write({ type: "error", ...errorFields(error) });
		process.exitCode = exitCodeOf(error);
	}
}

/** The output of the mode `stream`: `hello` is its first line and `exit` its last one. */
export class StreamOutput {
	#ended = false;
	#open;
	/** Whether `hello` is written, and a promise of it. */
	opened = false;
	opening = new Promise((resolve) => {
		this.#open = resolve;
	});

	write(type, fields) {
		if (!this.#ended) process.stdout.write(`${fitLine({ type, ...fields })}\n`);
	}

	/** `reason`: why the owner can send nothing, or `null`. `created`: the start of the terminal, or `null`. */
	hello({ agent = null, reason = null, created = null } = {}) {
		this.opened = true;
		this.write("hello", {
			v: 1,
			agent,
			can_send: agent !== null && reason === null,
			read_only_reason: reason,
			created_ms: created,
		});
		this.#open();
	}

	/** Ends the process: it leaves no other work of the engine to end. */
	async exit(reason, exitCode = 0) {
		this.write("exit", { reason });
		this.#ended = true;
		await Promise.race([new Promise((done) => process.stdout.write("", done)), sleep(FLUSH_MS)]);
		process.exit(exitCode);
	}

	async fail(error) {
		if (!this.opened) this.hello();
		this.write("error", errorFields(error));
		await this.exit("error", exitCodeOf(error));
	}
}
