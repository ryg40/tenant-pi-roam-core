// The commands on standard input: one JSON object in each line, `{ id, type, ... }`. Each line gets one `command.result`
// with that ID, one command after the other, and the first one after `hello`.
//
// From the chat bridge of a fork of Herdr (Apache-2.0, see LICENSE), changed for Pi Roam.

import { ENDING, refused, unconfirmed } from "./guard.mjs";
import { parseObject, splitLines } from "./lines.mjs";

/** The longest line, without its line feed. */
const COMMAND_BYTES = 65_536;

/** The most lines that wait at one time. */
const MAX_WAITING = 32;

/** Takes the lines of the owner's commands and runs them. */
export class Commands {
	#output;
	#handlers;
	#bind;
	#waiting = [];
	#running = null;
	#ending = new AbortController();

	/**
	 * `handlers`: by the type of a command, `(command, signal, bound)` gives `{ result, reason }`. The end of the engine
	 * aborts `signal` and does not stop a handler: it looks at the signal directly before a step that acts. `bind()` runs
	 * when a line comes, and gives what the line acts on.
	 */
	constructor(output, handlers, bind) {
		this.#output = output;
		this.#handlers = handlers;
		this.#bind = bind;
		output.opening.then(() => this.#work());
	}

	/** Takes the lines of `input` until it ends, also while a command runs. */
	async read(input) {
		for await (const line of splitLines(input, COMMAND_BYTES)) {
			const command = line === null ? null : parseObject(line);
			if (this.#waiting.length === MAX_WAITING) this.#answer(command, refused("Too many commands wait."));
			else this.#waiting.push({ command, bound: this.#bind() });
			this.#work();
		}
	}

	/** The end starts: from here on no handler is called. */
	close() {
		this.#ending.abort();
	}

	/** Answers each command that has no answer yet. */
	finish() {
		this.close();
		const command = this.#running;
		this.#running = null;
		if (command !== null) this.#answer(command, unconfirmed(ENDING));
		this.#work();
	}

	/** Runs up to the first command with a handler at once, so `finish` needs no wait. */
	async #work() {
		while (this.#output.opened && this.#running === null && this.#waiting.length > 0) {
			const { command, bound } = this.#waiting.shift();
			const reason = this.#refusal(command);
			if (reason !== null) {
				this.#answer(command, refused(reason));
				continue;
			}
			this.#running = command;
			const answer = await this.#run(command, bound);
			// `finish` gave the answer.
			if (this.#running !== command) return;
			this.#running = null;
			this.#answer(command, answer);
			if (answer.listOpen || (command.when === "model" && answer.result === "unconfirmed")) {
				const stop = refused("Check the terminal after the model change, then try again.");
				for (const waiting of this.#waiting.splice(0)) this.#answer(waiting.command, stop);
			}
		}
	}

	#refusal(command) {
		if (typeof command?.id !== "string") return "The command has no id.";
		if (typeof command.type !== "string" || !Object.hasOwn(this.#handlers, command.type))
			return "The chat engine does not know this command.";
		return this.#ending.signal.aborted ? ENDING : null;
	}

	async #run(command, bound) {
		try {
			return await this.#handlers[command.type](command, this.#ending.signal, bound);
		} catch (error) {
			console.error(error);
			return unconfirmed("The chat engine failed. Its standard error names the cause.");
		}
	}

	#answer(command, { result, reason, way }) {
		const id = typeof command?.id === "string" ? command.id : null;
		this.#output.write("command.result", way === undefined ? { id, result, reason } : { id, result, reason, way });
	}
}
