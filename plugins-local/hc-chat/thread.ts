// The thread that the lines of one stream make: its rows, their long texts, and what is known beside them. The lines of
// a snapshot are gathered and shown as one, so a new connection never shows half a thread.

import type { Shown } from "./commands.ts";
import { type Head, type Item, type Question, type Request, type Row, turnOf, type Write } from "./own.ts";
import { countOf, type Fields, fieldsOf, listFrom, questionsOf, textOf, timeOf, wordOf } from "./wire.ts";

/** One place of the rows that changed. */
export type Splice = { readonly at: number; readonly removed: number; readonly rows: readonly Row[] };

/**
 * A change of the shown rows, the newest first: a thread that starts, the same thread read again, or places, each as it is
 * after the ones before it. What one line changes comes at once: a page draws it one time, and never shows a half of it.
 */
export type RowsChange =
	| { readonly kind: "start" }
	| { readonly kind: "again" }
	| { readonly kind: "splices"; readonly splices: readonly Splice[] };

/** Who shows the thread. */
export type ThreadShown = {
	rows(change: RowsChange): void;
	head(change: Partial<Head>): void;
};

/** The turns that a thread keeps: as many as a snapshot of the bridge has. */
const TURNS = 30;

/** The rows of the last turns of a session and the long texts that they leave out. */
class Rows {
	/** The newest first: a live change is at the start. */
	readonly newestFirst: Row[] = [];
	readonly bodies = new Map<string, string>();
	/** The turns of the session before the kept ones. */
	earlier = 0;
	/** The kept turns, the oldest first. The bridge counts them up. */
	readonly #turns: number[] = [];
	#count = 0;
	/**
	 * While building a snapshot (`#building`), rows append oldest-first into `#oldestFirst` (from `#head`) and `#slots`
	 * stores their index there. After `finish()`, rows live in `newestFirst` and `#slots` stores `#front - index` so
	 * prepending at index 0 increments `#front` in O(1) without rewriting the map.
	 */
	#building: boolean;
	readonly #oldestFirst: (Row | undefined)[] = [];
	#head = 0;
	#front = 0;
	readonly #slots = new Map<string, number>();
	/** Keys of tool rows currently in status `"running"`, by turn, so `end(turn)` avoids scanning all rows. */
	readonly #running = new Map<number, Set<string>>();

	constructor(building = false) {
		this.#building = building;
	}

	/** The newest turn, or -1. */
	get newest(): number {
		return this.#turns.at(-1) ?? -1;
	}

	/** Looks up the current row for `key`, or `undefined`. */
	get(key: string): Row | undefined {
		const slot = this.#slots.get(key);
		if (slot === undefined) return undefined;
		return this.#building ? this.#oldestFirst[slot] : this.newestFirst[this.#front - slot];
	}

	/** Materializes a built snapshot into `newestFirst` once, right before `session.ready`. */
	finish(): void {
		if (!this.#building) return;
		this.#building = false;
		this.#slots.clear();
		this.#front = 0;
		for (let i = this.#oldestFirst.length - 1; i >= this.#head; i--) {
			const row = this.#oldestFirst[i];
			if (row === undefined) continue;
			const at = this.newestFirst.length;
			this.newestFirst.push(row);
			this.#slots.set(row.key, -at);
		}
		this.#oldestFirst.length = 0;
		this.#head = 0;
	}

	/** Starts `turn`, and drops the oldest one when there are too many. Answers the change of a drop. */
	begin(turn: number): Splice | undefined {
		if (this.#turns.includes(turn)) return undefined;
		this.#turns.push(turn);
		if (this.#turns.length <= TURNS) return undefined;
		this.#turns.shift();
		this.earlier++;
		if (this.#building) {
			while (this.#head < this.#oldestFirst.length) {
				const row = this.#oldestFirst[this.#head];
				if (row === undefined) {
					this.#head++;
					continue;
				}
				if (!this.dropped(turnOf(row.key))) break;
				this.#forget(row.key);
				this.#oldestFirst[this.#head] = undefined;
				this.#head++;
			}
			return undefined;
		}
		const at = this.newestFirst.findLastIndex((row) => !this.dropped(turnOf(row.key))) + 1;
		const gone = this.newestFirst.splice(at);
		for (const { key } of gone) this.#forget(key);
		return { at, removed: gone.length, rows: [] };
	}

	/** Whether `turn` is older than the kept ones. */
	dropped(turn: number): boolean {
		const [oldest] = this.#turns;
		return oldest !== undefined && turn < oldest;
	}

	/** Ends `turn`: a call of it that still runs gets no result any more. */
	end(turn: number): Splice[] {
		const keys = this.#running.get(turn);
		if (keys === undefined || keys.size === 0) return [];
		this.#running.delete(turn);
		if (this.#building) {
			for (const key of keys) {
				const index = this.#slots.get(key);
				const row = index === undefined ? undefined : this.#oldestFirst[index];
				if (row !== undefined && row.item.kind === "tool" && row.item.status === "running") {
					this.#oldestFirst[index!] = { ...row, item: { ...row.item, status: "unknown" } };
				}
			}
			return [];
		}
		const indices: number[] = [];
		for (const key of keys) {
			const slot = this.#slots.get(key);
			if (slot !== undefined) indices.push(this.#front - slot);
		}
		indices.sort((a, b) => a - b);
		const changes: Splice[] = [];
		for (const at of indices) {
			const row = this.newestFirst[at];
			if (row === undefined || row.item.kind !== "tool" || row.item.status !== "running") continue;
			const ended: Row = { ...row, item: { ...row.item, status: "unknown" } };
			this.newestFirst[at] = ended;
			changes.push({ at, removed: 1, rows: [ended] });
		}
		return changes;
	}

	/** Puts `item` in place of the row `key`, or as the newest row. Answers the change. */
	put(key: string, item: Item, line: Fields): Splice {
		const slot = this.#slots.get(key);
		const old =
			slot === undefined
				? undefined
				: this.#building
					? this.#oldestFirst[slot]
					: this.newestFirst[this.#front - slot];
		const row: Row = {
			key,
			n: old?.n ?? this.#count++,
			at: old?.at ?? timeOf(line.at),
			cut: line.cut === true || line.truncated === true,
			item,
		};
		this.#trackRunning(key, item);
		if (this.#building) {
			if (slot === undefined) {
				const index = this.#oldestFirst.length;
				this.#oldestFirst.push(row);
				this.#slots.set(key, index);
			} else {
				this.#oldestFirst[slot] = row;
			}
			return { at: 0, removed: old === undefined ? 0 : 1, rows: [row] };
		}
		if (slot === undefined) {
			this.newestFirst.unshift(row);
			this.#front++;
			this.#slots.set(key, this.#front);
			return { at: 0, removed: 0, rows: [row] };
		}
		const at = this.#front - slot;
		this.newestFirst[at] = row;
		return { at, removed: 1, rows: [row] };
	}

	remove(key: string): Splice | undefined {
		this.bodies.delete(key);
		this.#untrackRunning(key);
		const slot = this.#slots.get(key);
		if (slot === undefined) return undefined;
		this.#slots.delete(key);
		if (this.#building) {
			this.#oldestFirst[slot] = undefined;
			return undefined;
		}
		const at = this.#front - slot;
		if (at === 0) {
			this.newestFirst.shift();
			this.#front--;
		} else {
			this.newestFirst.splice(at, 1);
			for (let i = at; i < this.newestFirst.length; i++) this.#slots.set(this.newestFirst[i]!.key, this.#front - i);
		}
		return { at, removed: 1, rows: [] };
	}

	#forget(key: string): void {
		this.bodies.delete(key);
		this.#slots.delete(key);
		this.#untrackRunning(key);
	}

	#trackRunning(key: string, item: Item): void {
		if (item.kind === "tool" && item.status === "running") {
			const turn = turnOf(key);
			let set = this.#running.get(turn);
			if (set === undefined) {
				set = new Set();
				this.#running.set(turn, set);
			}
			set.add(key);
		} else {
			this.#untrackRunning(key);
		}
	}

	#untrackRunning(key: string): void {
		const turn = turnOf(key);
		const set = this.#running.get(turn);
		if (set === undefined) return;
		set.delete(key);
		if (set.size === 0) this.#running.delete(turn);
	}
}

/** The bridge's reasons for a stream that takes no text. */
const READ_ONLY = ["guessed", "no_record", "no_session_file", "unsupported_agent", "other_machine"] as const;

/** What a new session starts with. */
const FRESH: Partial<Head> = {
	guessed: false,
	confirmed: false,
	earlierTurns: 0,
	requests: [],
	note: "",
	waitsFor: "",
	state: "unknown",
	coreTurn: null,
};

/** One thread over all its connections. */
export class Thread {
	readonly #shown: ThreadShown;
	#rows = new Rows();
	/** The rows of the snapshot that is coming in, until its last line. */
	#coming: Rows | undefined;
	#requests: Request[] = [];
	/** Counts the requests that the bridge gave to this object, over its connections. A new object starts at 0 again. */
	#revs = 0;
	#session = "";
	/** The turn counter of hc. A snapshot does not have it, so it is `null` until the first `session.state`. */
	#coreTurn: number | null = null;
	/** What the last `hello` says about writing. */
	#write: Write = "unknown";
	/** Whether the last `hello` leaves open whose chat this is. */
	#unproven = false;

	constructor(shown: ThreadShown) {
		this.#shown = shown;
	}

	/** The shown rows, the newest first. */
	get rows(): readonly Row[] {
		return this.#rows.newestFirst;
	}

	/** The long text of a shown row, or `null`. */
	body(key: string): string | null {
		return this.#rows.bodies.get(key) ?? null;
	}

	/** What a command depends on; `undefined` while a snapshot comes in. */
	get now(): Shown | undefined {
		if (this.#coming !== undefined) return undefined;
		return {
			session: this.#session,
			turn: this.#rows.newest,
			coreTurn: this.#coreTurn,
			canSend: this.#write === "yes",
			guessed: this.#guessed,
			requests: this.#requests,
		};
	}

	/** A new connection starts: the shown rows stay until its snapshot is whole. */
	connect(): void {
		this.#coming = new Rows(true);
		this.#requests = [];
	}

	/** Takes one line. An unknown type is ignored, as the contract says. */
	take(line: Fields): void {
		switch (line.type) {
			case "hello":
				// After `no_session_file`, another `hello` comes before the rows of the right file. Rows without it are a guess.
				this.#unproven = line.read_only_reason === "guessed" || line.read_only_reason === "no_session_file";
				this.#write = line.can_send === true ? "yes" : wordOf(line.read_only_reason, READ_ONLY, "unknown");
				this.#shown.head({ program: textOf(line.agent), terminal: `${countOf(line.created_ms) ?? ""}` });
				if (this.#coming === undefined) this.#shown.head(this.#proven);
				break;
			case "session.changed":
				// The last `hello` still counts: another one comes when the new session differs.
				this.#coming = new Rows(true);
				this.#rows = new Rows();
				this.#requests = [];
				this.#shown.rows({ kind: "start" });
				this.#shown.head({ ...FRESH, link: "connecting" });
				break;
			case "session.snapshot":
				this.#coming = new Rows(true);
				this.#coming.earlier = Math.max(0, (countOf(line.turns_total) ?? 0) - (countOf(line.turns_sent) ?? 0));
				this.#session = textOf(line.session);
				this.#coreTurn = null;
				this.#shown.head({
					...stateOf(line),
					note: "",
					coreTurn: null,
					model: textOf(line.model),
				});
				break;
			case "session.ready": {
				const first = this.rows.length === 0;
				if (this.#coming !== undefined) {
					this.#coming.finish();
					this.#rows = this.#coming;
				}
				this.#coming = undefined;
				this.#shown.rows({ kind: first ? "start" : "again" });
				this.#shown.head({
					link: "live",
					problem: null,
					...this.#proven,
					session: this.#session,
					turn: this.#rows.newest,
					earlierTurns: this.#rows.earlier,
					requests: this.#requests,
				});
				break;
			}
			case "session.state":
				this.#coreTurn = countOf(line.core_turn);
				this.#shown.head({ ...stateOf(line), note: textOf(line.msg), coreTurn: this.#coreTurn });
				break;
			case "request.open":
				this.#request(requestOf(line, ++this.#revs), textOf(line.id));
				break;
			case "request.closed":
				this.#request(undefined, textOf(line.id));
				break;
			default:
				this.#item(line);
				break;
		}
	}

	get #guessed(): boolean {
		// A session with no name was found by a guess.
		return this.#unproven || this.#session === "";
	}

	/** Whose chat this is, and so whether the owner can write: a guess is never written to. */
	get #proven(): Pick<Head, "guessed" | "write"> {
		const guessed = this.#guessed;
		return { guessed, write: guessed && this.#write === "yes" ? "guessed" : this.#write };
	}

	#request(request: Request | undefined, id: string): void {
		const others = this.#requests.filter((each) => each.id !== id);
		this.#requests = request === undefined ? others : [...others, request];
		if (this.#coming === undefined) this.#shown.head({ requests: this.#requests });
	}

	#item(line: Fields): void {
		const rows = this.#coming ?? this.#rows;
		const turn = countOf(line.turn);
		if (turn === null || rows.dropped(turn)) return;
		const starts = line.type === "turn.start";
		if (line.type === "turn.end") this.#change(rows.end(turn));
		// The new row before the drop, so that the places go up: with others Chord sends all rows again.
		else this.#change([itemChange(rows, line), starts ? rows.begin(turn) : undefined]);
		if (starts && this.#coming === undefined) this.#shown.head({ earlierTurns: rows.earlier, turn: rows.newest });
	}

	/** Shows what one line changed in the rows, except of a snapshot that is still coming in. */
	#change(made: readonly (Splice | undefined)[]): void {
		const splices = made.filter((each) => each !== undefined);
		if (splices.length > 0 && this.#coming === undefined) this.#shown.rows({ kind: "splices", splices });
	}
}

/** The change that an item line makes; `undefined`: none. */
function itemChange(rows: Rows, line: Fields): Splice | undefined {
	const key = keyOf(line);
	const oldRow = rows.get(key);
	const old = oldRow?.item;
	switch (line.type) {
		case "turn.start": {
			const user = line.user === null ? undefined : fieldsOf(line.user);
			const notice = textOf(line.notice);
			if (user !== undefined) {
				const from = user.from === "hc" ? textOf(user.hc_from) || "hc" : "";
				return rows.put(key, { kind: "prompt", text: textOf(user.text), from }, line);
			}
			return notice === "" ? undefined : rows.put(key, { kind: "notice", text: notice }, line);
		}
		case "message":
			return rows.put(key, { kind: "message", text: textOf(line.text) }, line);
		case "thinking": {
			const text = textOf(line.text);
			rows.bodies.set(key, text);
			return rows.put(key, { kind: "thinking", size: text.length }, line);
		}
		case "tool.start": {
			const { tool, header, arg } = line;
			const start = { tool: textOf(tool), header: textOf(header), arg: textOf(arg) };
			return rows.put(key, { kind: "tool", ...start, status: "running", size: 0 }, line);
		}
		case "tool.end": {
			const start = old?.kind === "tool" ? old : { tool: "", header: "", arg: "" };
			const output = textOf(line.output);
			rows.bodies.set(key, output);
			const { tool, header, arg } = start;
			const status = line.status === "error" ? "error" : "ok";
			return rows.put(key, { kind: "tool", tool, header, arg, status, size: output.length }, line);
		}
		case "question.open":
			return rows.put(key, { kind: "question", state: "open", questions: questionsOf(line.questions) }, line);
		case "question.answered": {
			const questions = old?.kind === "question" ? old.questions : [];
			const state = line.state === "cancelled" ? "cancelled" : "answered";
			const cut = oldRow?.cut === true || line.cut === true || line.truncated === true;
			const orig = !cut && state === "answered" ? originalOf(line.original, questions.length) : undefined;
			return rows.put(key, { kind: "question", state, questions: answered(questions, line.answers, orig) }, line);
		}
		case "item.removed":
			return rows.remove(key);
		default:
			return undefined;
	}
}

/** The key of a line's row: its turn and item; the turn's own row has no item. */
function keyOf({ turn, item }: Fields): string {
	return `${countOf(turn) ?? ""}|${textOf(item)}`;
}

function stateOf(line: Fields): Pick<Head, "state" | "waitsFor" | "confirmed"> {
	return {
		confirmed: line.confirmed === true,
		state: wordOf(line.state, ["blocked", "working", "idle", "done", "error", "unknown"], "unknown"),
		waitsFor: wordOf(line.kind, ["question", "permission", "auth", ""], ""),
	};
}

function requestOf(line: Fields, rev: number): Request {
	const respond = fieldsOf(line.respond);
	// Only these ways are the bridge's to answer; any other one is the terminal's.
	const here = line.method === "hook" || line.method === "keys";
	return {
		id: textOf(line.id),
		rev,
		item: textOf(line.item),
		digest: textOf(line.digest),
		kind: wordOf(line.kind, ["question", "permission", "auth"], "permission"),
		summary: textOf(line.summary),
		tool: textOf(line.tool),
		arg: textOf(line.arg),
		argCut: line.arg_truncated === true,
		questions: questionsOf(line.questions),
		decisions: here && Array.isArray(respond.decisions) ? respond.decisions.map(textOf).filter(Boolean) : [],
		freeText: here && respond.free_text === true,
	};
}

/** Exact original answer strings from a complete, uncut `question.answered` line, or `undefined`. */
function originalOf(value: unknown, count: number): readonly string[] | undefined {
	if (count === 0 || !Array.isArray(value) || value.length !== count) return undefined;
	const out: string[] = [];
	for (const entry of value) {
		if (typeof entry !== "string" || entry.trim() === "") return undefined;
		out.push(entry);
	}
	return out;
}

/** The questions with their answers. An answer for no question of the list gets a question of its own. */
function answered(questions: readonly Question[], value: unknown, original: readonly string[] | undefined): Question[] {
	const all: Question[] = questions.map(({ original: _drop, ...question }) => ({ ...question, answer: "" }));
	for (const answer of listFrom(value)) {
		const selected = Array.isArray(answer.selected) ? answer.selected.map(textOf) : [];
		const words = [...selected, textOf(answer.custom_text), textOf(answer.notes)].filter((text) => text !== "");
		if (words.length === 0) continue;
		const place = countOf(answer.question_index) ?? all.length;
		const question = all[place];
		const text = words.join(", ");
		if (question === undefined)
			all.push({ header: "", text: textOf(answer.question), multi: false, options: [], answer: text });
		else all[place] = { ...question, answer: text };
	}
	if (original !== undefined && all.length === questions.length) {
		for (let i = 0; i < questions.length; i++) all[i] = { ...all[i]!, original: original[i]! };
	}
	return all;
}
