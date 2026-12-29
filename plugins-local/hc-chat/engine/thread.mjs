// The turns of one session as lines of the stream. The transcript changes its turns and items in place and says nothing:
// the thread keeps what it wrote, and writes what is new or changed.
//
// From the chat bridge of a fork of Herdr (Apache-2.0, see LICENSE), changed for Pi Roam.

import { isDeepStrictEqual } from "node:util";
import { lineId } from "./fit.mjs";
import { INTERRUPTED, SHOWN_TURNS } from "./transcript.mjs";

/** What the reader of a stream was told of one session. */
export class Thread {
	#output;
	/** The first turn that is shown: nothing more is written of the older ones. */
	#first = 0;
	/** By the ID of the turn: `{ ended, items }`, `items` by their key: the fields written last of each line type. */
	#turns = new Map();
	/** By the line ID of a question: when its answer was written. */
	#answeredAt = new Map();
	/**
	 * By the line ID of a question, for an answer of this stream: `null` while it is on its way, then
	 * `{ answers, isProof }`, the answers that the agent took when `isProof(question)`.
	 */
	receipts = new Map();

	constructor(output) {
		this.#output = output;
	}

	/** Forgets what was written: from here on the thread is the last ones of `turns`. Gives the counts for the snapshot. */
	start(turns) {
		const sent = turns.slice(-SHOWN_TURNS);
		this.#first = sent[0]?.id ?? 0;
		this.#turns.clear();
		this.#answeredAt.clear();
		this.receipts.clear();
		return { turns_total: turns.length, turns_sent: sent.length };
	}

	/** What the stream shows of the question with the line ID `id`: `{ answered, answeredAt }`, or `null`. */
	question(id) {
		for (const { items } of this.#turns.values()) {
			for (const [key, written] of items) {
				if (!written.has("question.open") || lineId(key) !== id) continue;
				return {
					answered: written.get("question.answered") ?? null,
					answeredAt: this.#answeredAt.get(id) ?? null,
				};
			}
		}
		return null;
	}

	/**
	 * Writes what is new. `isOver(turn)` says whether the last turn is over. A turn that is not one of the last
	 * `SHOWN_TURNS` any more gets only its start and its end, so that the reader can count it, and no items.
	 */
	write(turns, isOver) {
		const oldest = turns.at(-SHOWN_TURNS)?.id ?? 0;
		turns.forEach((turn, index) => {
			if (turn.id < this.#first) return;
			let seen = this.#turns.get(turn.id);
			if (seen === undefined) {
				seen = { ended: false, items: new Map() };
				this.#turns.set(turn.id, seen);
				this.#output.write("turn.start", {
					turn: turn.id,
					at: turn.startedAt,
					user: turn.user && {
						text: turn.user.text,
						from: turn.user.from === null ? "owner" : "hc",
						hc_from: turn.user.from,
					},
					notice: turn.notice,
				});
			}
			if (turn.id >= oldest) this.#writeItems(turn, seen);
			const next = turns[index + 1];
			if (seen.ended || (next === undefined && !isOver(turn))) return;
			seen.ended = true;
			const reason = next === undefined ? "idle" : next.notice === INTERRUPTED ? "interrupted" : "next_turn";
			this.#output.write("turn.end", { turn: turn.id, at: turn.endedAt, reason });
		});
		for (const id of this.#turns.keys()) if (id < oldest) this.#turns.delete(id);
		this.#first = Math.max(this.#first, oldest);
	}

	#writeItems(turn, seen) {
		const gone = new Set(seen.items.keys());
		for (const item of turn.items) {
			gone.delete(item.key);
			const written = seen.items.get(item.key) ?? new Map();
			seen.items.set(item.key, written);
			const id = lineId(item.key);
			for (const [type, fields] of linesOf(item, this.receipts.get(id))) {
				if (isDeepStrictEqual(written.get(type), fields)) continue;
				written.set(type, fields);
				if (type === "question.answered") this.#answeredAt.set(id, performance.now());
				// The agent went on with a turn that was over: it ends again.
				seen.ended = false;
				this.#output.write(type, { turn: turn.id, item: id, ...fields });
			}
		}
		for (const key of gone) {
			seen.items.delete(key);
			this.#output.write("item.removed", { turn: turn.id, item: lineId(key) });
		}
	}
}

/** The lines that show an item now, as `[type, fields]`. `receipt`: of `receipts`. */
function linesOf(item, receipt) {
	if (item.kind === "text") return [["message", { text: item.text, at: item.at }]];
	if (item.kind === "thinking") return [["thinking", { text: item.text, at: item.at }]];
	const { question, status } = item;
	if (question === null) {
		const { tool, header, arg, at, output, truncated } = item;
		const start = ["tool.start", { tool, header, arg, at }];
		return status === "running" ? [start] : [start, ["tool.end", { status, output, truncated }]];
	}
	const questions = question.questions.map(({ multiSelect, ...asked }) => ({ ...asked, multi_select: multiSelect }));
	const open = ["question.open", { questions }];
	// The result can come before the receipt of an answer of this stream, which says it more exactly.
	if (status === "running" || receipt === null) return [open];
	return [open, ["question.answered", answeredFields(question, receipt)]];
}

function answeredFields(question, receipt) {
	const { questions, state, answers, note, original } = question;
	const raw = Array.isArray(original) ? { original } : {};
	if (receipt?.isProof(question)) {
		const taken = receipt.answers.map((answer) => ({
			...answer,
			question: questions[answer.question_index].question,
			notes: null,
		}));
		return { state: "answered", answers: taken, ...raw };
	}
	// A note on the questions as a whole.
	const whole = { question_index: null, question: null, selected: [], custom_text: null, notes: note };
	return { state, answers: note === null ? answers : [...answers, whole], ...(state === "answered" ? raw : {}) };
}
