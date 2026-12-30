// Builds the turns of a session from the rows of its file. The rows of each harness differ, so its descriptor
// (`harness.rows`) reads them and calls the methods here.
//
// From the chat bridge of a fork of Herdr (Apache-2.0, see LICENSE), changed for Pi Roam.

import { hcNoteOf, hcSenderOf, unpasted } from "./hc-note.mjs";
import { parseObject } from "./lines.mjs";
import { questionOf } from "./questions.mjs";
import { argumentOf, headerOf, outputOf } from "./tool-text.mjs";

/** The notice turn that starts where the owner stopped the turn before it. */
export const INTERRUPTED = "Request interrupted";

/** The last turns that a stream shows. The outputs of the tools of the older ones are dropped: they can be very large. */
export const SHOWN_TURNS = 30;

/** The turns of one session file, its model and its thinking level. */
export class Transcript {
	#harness;
	#keptTurns;
	/** The oldest first. */
	turns = [];
	model = null;
	level = null;
	#itemsById = new Map();
	/** The turn of each tool call, by the ID of the call. */
	#turnsByCall = new Map();
	/** What each message of the agent gave so far, by its ID: one message can come in several rows. */
	#messages = new Map();
	/** The texts of the last row without an ID and without a stop reason. */
	#openRow = null;
	#nextTurn = 1;
	#nextItem = 1;

	constructor(harness, keptTurns = SHOWN_TURNS) {
		this.#harness = harness;
		this.#keptTurns = keptTurns;
	}

	/** Takes the next rows of the file, as text. */
	push(lines) {
		for (const line of lines) {
			const row = parseObject(line);
			if (row === null) continue;
			// The reader puts this row in place of one that is too long to read.
			if (row.type === "chat_skipped") this.notice("one long entry skipped", null);
			else if (Object.hasOwn(this.#harness.rows, row.type)) this.#harness.rows[row.type](this, row, line);
		}
	}

	/** The item of the call with this ID in any turn, or `null`. */
	call(id) {
		return this.#itemsById.get(id) ?? null;
	}

	/** Starts a turn that no prompt started. */
	notice(text, at) {
		return this.#begin({ user: null, notice: text }, at);
	}

	/** Starts the turn of a prompt. */
	prompt(raw, at) {
		this.#openRow = null;
		const text = unpasted(raw);
		const note = hcNoteOf(text);
		const from = note?.from ?? hcSenderOf(text);
		return this.#begin({ user: { text: note?.text ?? text, from }, notice: null }, at);
	}

	#begin(start, at) {
		const turn = {
			id: this.#nextTurn++,
			...start,
			startedAt: at,
			endedAt: at,
			items: [],
			runningTools: 0,
			/** The text that ended the turn, and the message that it came in. */
			reply: null,
			replyMessage: null,
			/** The place in `items` from which on the agent works again after its reply, when it does. */
			reopenedAt: null,
		};
		this.turns.push(turn);
		for (const item of this.turns.at(-1 - this.#keptTurns)?.items ?? []) if (item.kind === "tool") item.output = "";
		return turn;
	}

	/** The last turn; a new one when there is none. */
	current(at) {
		const turn = this.turns.at(-1) ?? this.#begin({ user: null, notice: null }, at);
		turn.startedAt ??= at;
		return turn;
	}

	touch(turn, at) {
		if (at === null) return;
		turn.startedAt ??= at;
		if (turn.endedAt === null || at >= turn.endedAt) turn.endedAt = at;
	}

	/** A row of a user ends the attempt of the agent before it. */
	userRow() {
		this.#openRow = null;
	}

	/**
	 * One row of a message of the agent. `blocks`: `{ kind: "text" | "thinking", text }` and
	 * `{ kind: "call", id, tool, input }`. `stop`: `null` while the message is open, else `failed`, `tool` or `end`.
	 * `turnOf(turn)` gives the turn for a new message. Gives `{ turn, replied, calls, added }`.
	 */
	agentRow({ id, at, blocks, stop, turnOf = (turn) => turn }) {
		const openRow = this.#openRow;
		this.#openRow = null;
		let message = id === null ? undefined : this.#messages.get(id);
		// A failed stop ended that attempt: a later row of the same ID is another try, in the turn of now.
		if (message === undefined || message.failed) {
			message = { turn: turnOf(this.current(at)), texts: [], calls: false, failed: false };
			if (id !== null) this.#messages.set(id, message);
		}
		const { turn } = message;
		this.touch(turn, at);
		const first = turn.items.length;
		const failed = stop === "failed";
		if (failed) this.#fail(turn, message, id, openRow);
		for (const block of blocks) {
			if (block.kind === "call") {
				message.calls = true;
				this.#call(turn, block, at);
				continue;
			}
			const text = block.text.trim();
			if (text === "" || failed) continue;
			if (block.kind === "text") message.texts.push(text);
			this.#text(turn, block.kind, text, id, at);
		}
		const calls = stop === "tool" || message.calls;
		const replied = !calls && !failed && message.texts.length > 0;
		if (replied) {
			turn.reply = message.texts.join("\n\n");
			turn.replyMessage = id;
			turn.reopenedAt = null;
		} else if ((calls || failed) && id !== null && turn.replyMessage === id) {
			// A later row of the same message has a call, or it failed: that text was no reply.
			turn.reply = null;
			turn.replyMessage = null;
		}
		if (id === null && stop === null) {
			const items = turn.items.slice(first).filter(({ kind }) => kind !== "tool");
			this.#openRow = { turn, items, reply: replied ? turn.reply : null };
		}
		return { turn, replied, calls, added: turn.items.length > first };
	}

	/** Takes back the texts of a failed attempt: those of its message, or of the open row without an ID right before it. */
	#fail(turn, message, id, openRow) {
		message.failed = true;
		message.texts = [];
		if (id !== null) {
			turn.items = turn.items.filter((item) => item.kind === "tool" || item.message !== id);
		} else if (openRow?.turn === turn) {
			turn.items = turn.items.filter((item) => !openRow.items.includes(item));
			if (openRow.reply !== null && turn.replyMessage === null && turn.reply === openRow.reply) turn.reply = null;
		}
	}

	#text(turn, kind, text, message, at) {
		const last = turn.items.at(-1);
		if (last?.kind === kind && message !== null && last.message === message) {
			if (last.text !== text) last.text += `\n\n${text}`;
			last.at ??= at;
			return;
		}
		const key = `${kind === "text" ? "text" : "think"}:${turn.id}:${this.#nextItem++}`;
		turn.items.push({ kind, key, message, text, at });
	}

	#call(turn, { id, tool, input }, at) {
		if (id !== null && this.#itemsById.has(id)) return;
		const item = this.#tool(turn, id, tool, input);
		item.at = at;
		if (tool === this.#harness.questionTool) item.question = questionOf(input);
		turn.runningTools += 1;
	}

	/** The row of a tool result. Gives its item. `extra` is what `harness.takeAnswers` reads of an answered question. */
	result({ id, tool, content, failed, at, extra }) {
		this.#openRow = null;
		const turn = this.current(at);
		this.touch(turn, at);
		const item = (id !== null && this.#itemsById.get(id)) || this.#tool(turn, id, tool ?? "tool", null);
		const owner = this.#turnsByCall.get(id) ?? turn;
		if (item.status === "running") {
			owner.runningTools = Math.max(0, owner.runningTools - 1);
		}
		item.status = failed ? "error" : "ok";
		Object.assign(item, outputOf(content, extra?.output));
		if (item.question !== null)
			this.#harness.takeAnswers(item.question, { ...extra, failed, text: item.output.trim() });
		// The result of a call in a turn that is not shown any more.
		if (owner.id <= this.turns.at(-1).id - this.#keptTurns) item.output = "";
		return item;
	}

	#tool(turn, id, tool, input) {
		const item = {
			kind: "tool",
			key: id === null ? `tool:${turn.id}:${this.#nextItem++}` : callKey(id),
			id,
			tool,
			arg: argumentOf(input),
			header: headerOf(tool, input),
			status: "running",
			output: "",
			truncated: false,
			at: null,
			question: null,
		};
		turn.items.push(item);
		if (id !== null) {
			this.#itemsById.set(id, item);
			this.#turnsByCall.set(id, turn);
		}
		return item;
	}
}

/** The key of the item of a call. The chat bridge of Herdr names it in the same way: both claim a question by it. */
export const callKey = (id) => `tool:${id}`;

/**
 * The newest tool call that still runs, or `null`. A turn with a reply is over, except for what the agent did after it
 * went on (`reopenedAt`).
 */
export function runningCall(turns) {
	const turn = turns.at(-1);
	if (turn === undefined || turn.notice === INTERRUPTED) return null;
	if (turn.reply !== null && turn.reopenedAt === null) return null;
	const items = turn.reply === null ? turn.items : turn.items.slice(turn.reopenedAt);
	return items.findLast(({ kind, status }) => kind === "tool" && status === "running") ?? null;
}

/** A time of a session file in milliseconds, or `null`. */
export function timeOf(value) {
	if (typeof value === "number" && Number.isFinite(value)) return value > 1e12 ? value : value * 1000;
	const at = typeof value === "string" ? Date.parse(value) : Number.NaN;
	return Number.isFinite(at) ? at : null;
}

/** A thinking level as the session file names it, or `null` when it is no short plain word. */
export const levelOf = (value) => (typeof value === "string" && /^[\w-]{1,20}$/.test(value) ? value : null);

/** The text of a message: a text, or the texts of its blocks. */
export function textIn(content) {
	if (typeof content === "string") return content.trim();
	if (!Array.isArray(content)) return "";
	const texts = content.filter((block) => block?.type === "text" && typeof block.text === "string");
	return texts
		.map(({ text }) => text)
		.join("\n")
		.trim();
}
