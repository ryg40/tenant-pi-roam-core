// The thread that the lines of one stream make: its rows, their long texts, and what is known beside them. The lines of
// a snapshot are gathered and shown as one, so a new connection never shows half a thread.

import type { Shown } from "./commands.ts";
import { type Head, type Item, type Question, type Request, type Row, turnOf, type Write } from "./own.ts";
import { countOf, type Fields, fieldsOf, listFrom, textOf, timeOf, wordOf } from "./wire.ts";

/** A request as the pages show it, and the engine's name of what it asks. */
export type OpenRequest = { readonly shown: Request; readonly digest: string };

/** A change of the shown rows, the newest first: a thread that starts, the same thread read again, or one place. */
export type RowsChange =
	| { readonly kind: "start" }
	| { readonly kind: "again" }
	| { readonly kind: "splice"; readonly at: number; readonly removed: number; readonly rows: readonly Row[] };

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

	/** The newest turn, or -1. */
	get newest(): number {
		return this.#turns.at(-1) ?? -1;
	}

	/** Starts `turn`, and drops the oldest one when there are too many. Answers the change of a drop. */
	begin(turn: number): RowsChange | undefined {
		if (this.#turns.includes(turn)) return undefined;
		this.#turns.push(turn);
		if (this.#turns.length <= TURNS) return undefined;
		this.#turns.shift();
		this.earlier++;
		const at = this.newestFirst.findLastIndex((row) => !this.dropped(turnOf(row.key))) + 1;
		const gone = this.newestFirst.splice(at);
		for (const { key } of gone) this.bodies.delete(key);
		return { kind: "splice", at, removed: gone.length, rows: [] };
	}

	/** Whether `turn` is older than the kept ones. */
	dropped(turn: number): boolean {
		const [oldest] = this.#turns;
		return oldest !== undefined && turn < oldest;
	}

	/** Ends `turn`: a call of it that still runs gets no result any more. */
	end(turn: number): RowsChange[] {
		return this.newestFirst.flatMap((row, at): RowsChange[] => {
			const { item } = row;
			if (turnOf(row.key) !== turn || item.kind !== "tool" || item.status !== "running") return [];
			const ended: Row = { ...row, item: { ...item, status: "unknown" } };
			this.newestFirst[at] = ended;
			return [{ kind: "splice", at, removed: 1, rows: [ended] }];
		});
	}

	/** Puts `item` in place of the row `key`, or as the newest row. Answers the change. */
	put(key: string, item: Item, line: Fields): RowsChange {
		const place = this.newestFirst.findIndex((row) => row.key === key);
		const old = this.newestFirst[place];
		const row: Row = {
			key,
			n: old?.n ?? this.#count++,
			at: old?.at ?? timeOf(line.at),
			cut: line.cut === true || line.truncated === true,
			item,
		};
		const at = Math.max(0, place);
		const removed = old === undefined ? 0 : 1;
		this.newestFirst.splice(at, removed, row);
		return { kind: "splice", at, removed, rows: [row] };
	}

	remove(key: string): RowsChange | undefined {
		this.bodies.delete(key);
		const at = this.newestFirst.findIndex((row) => row.key === key);
		if (at === -1) return undefined;
		this.newestFirst.splice(at, 1);
		return { kind: "splice", at, removed: 1, rows: [] };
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
	#requests: readonly OpenRequest[] = [];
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
		this.#coming = new Rows();
		this.#requests = [];
	}

	/** Takes one line. An unknown type is ignored, as the contract says. */
	take(line: Fields): void {
		switch (line.type) {
			case "hello":
				// After `no_session_file`, another `hello` comes before the rows of the right file. Rows without it are a guess.
				this.#unproven = line.read_only_reason === "guessed" || line.read_only_reason === "no_session_file";
				this.#write = line.can_send === true ? "yes" : wordOf(line.read_only_reason, READ_ONLY, "unknown");
				this.#shown.head({ program: textOf(line.agent) });
				if (this.#coming === undefined) this.#shown.head(this.#proven);
				break;
			case "session.changed":
				// The last `hello` still counts: another one comes when the new session differs.
				this.#coming = new Rows();
				this.#rows = new Rows();
				this.#requests = [];
				this.#shown.rows({ kind: "start" });
				this.#shown.head({ ...FRESH, link: "connecting" });
				break;
			case "session.snapshot":
				this.#coming = new Rows();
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
				if (this.#coming !== undefined) this.#rows = this.#coming;
				this.#coming = undefined;
				this.#shown.rows({ kind: first ? "start" : "again" });
				this.#shown.head({
					link: "live",
					problem: null,
					...this.#proven,
					session: this.#session,
					turn: this.#rows.newest,
					earlierTurns: this.#rows.earlier,
					requests: this.#requests.map(({ shown }) => shown),
				});
				break;
			}
			case "session.state":
				this.#coreTurn = countOf(line.core_turn);
				this.#shown.head({ ...stateOf(line), note: textOf(line.msg), coreTurn: this.#coreTurn });
				break;
			case "request.open":
				this.#request({ shown: requestOf(line, ++this.#revs), digest: textOf(line.digest) }, textOf(line.id));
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

	#request(request: OpenRequest | undefined, id: string): void {
		const others = this.#requests.filter(({ shown }) => shown.id !== id);
		this.#requests = request === undefined ? others : [...others, request];
		if (this.#coming === undefined) this.#shown.head({ requests: this.#requests.map(({ shown }) => shown) });
	}

	#item(line: Fields): void {
		const rows = this.#coming ?? this.#rows;
		const turn = countOf(line.turn);
		if (turn === null || rows.dropped(turn)) return;
		const drop = line.type === "turn.start" ? rows.begin(turn) : undefined;
		this.#change(drop);
		if (line.type === "turn.start" && this.#coming === undefined)
			this.#shown.head({ earlierTurns: rows.earlier, turn: rows.newest });
		if (line.type === "turn.end") for (const change of rows.end(turn)) this.#change(change);
		else this.#change(itemChange(rows, line));
	}

	/** Shows a change of the rows, except of a snapshot that is still coming in. */
	#change(change: RowsChange | undefined): void {
		if (change !== undefined && this.#coming === undefined) this.#shown.rows(change);
	}
}

/** The change that an item line makes; `undefined`: none. */
function itemChange(rows: Rows, line: Fields): RowsChange | undefined {
	const key = keyOf(line);
	const old = rows.newestFirst.find((row) => row.key === key)?.item;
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
			return rows.put(key, { kind: "question", state, questions: answered(questions, line.answers) }, line);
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

function questionsOf(value: unknown): Question[] {
	return listFrom(value).map((question) => ({
		header: textOf(question.header),
		text: textOf(question.question),
		multi: question.multi_select === true,
		options: listFrom(question.options).map(({ label, description }) => ({
			label: textOf(label),
			description: textOf(description),
		})),
		answer: "",
	}));
}

/** The questions with their answers. An answer for no question of the list gets a question of its own. */
function answered(questions: readonly Question[], value: unknown): Question[] {
	const all = [...questions];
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
	return all;
}
