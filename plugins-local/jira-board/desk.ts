// One board while a page holds it: reads it on a clock, keeps the last good one, and carries out the presses. After a
// write only that ticket is read again.

import { type Context, type EpochMs, sleep, withAbortSignal } from "@earendil-works/pi-roam/v1";
import { Failure } from "./failure.ts";
import type { Board, BoardNow, Edit, Fresh, Move, Outcome, Trouble } from "./own.ts";
import type { Source } from "./source.ts";

/** The pause between two reads of what changed. */
const AGAIN_MS = 15_000;

/** The longest pause, after reads that failed. */
const SLOW_MS = 5 * 60_000;

/** After this time the board is read whole: only so a ticket that was deleted or moved away leaves it. */
const WHOLE_MS = 10 * 60_000;

/** The same for a board of which a part could not be read. A board over the limit of the client always is one. */
const PARTIAL_MS = 2 * 60_000;

/** The longest sleep in one piece: a timer can not hold any wait that Jira names. */
const QUIET_PIECE_MS = 60 * 60_000;

/** So long after an own rank the lists of Jira can still have the old order: it was seen for 3 s, now and then. */
const SETTLE_MS = 10_000;

/** The reads and writes of one board. `publish` gets each new state. */
export class Desk {
	readonly #source: Source;
	readonly #id: string;
	readonly #publish: (now: BoardNow) => void;
	#board: Board | undefined;
	#at = 0 as EpochMs;
	#wholeAt = 0;
	#partial = false;
	#trouble: Trouble | null = null;
	/** Whether the next read is a whole one, whatever the clock says. */
	#isWholeDue = true;
	/** Until when Jira wants no reads. */
	#quietUntil = 0;
	/** The last own write of a ticket: a slower read that began before must not bring its old card or place back. */
	readonly #fresh = new Map<string, { readonly at: number; readonly beside: Move["beside"] }>();
	/** When Jira took the last own place of a card. */
	#placedAt = 0;
	#wake = () => {};

	constructor(source: Source, id: string, publish: (now: BoardNow) => void) {
		this.#source = source;
		this.#id = id;
		this.#publish = publish;
	}

	/** Reads the board on the clock until `ctx` ends. */
	async follow(ctx: Context): Promise<void> {
		let pause = AGAIN_MS;
		for (;;) {
			const woken = new Promise<void>((done) => {
				this.#wake = done;
			});
			await this.#read(ctx);
			pause = this.#trouble === null ? AGAIN_MS : Math.min(pause * 2, SLOW_MS);
			const waiting = new AbortController();
			await Promise.race([sleep(pause, withAbortSignal(waiting.signal, ctx)).catch(() => {}), woken]);
			waiting.abort();
			// Looked at again after each sleep: the wait can get longer while it runs.
			while (Date.now() < this.#quietUntil && !ctx.abortSignal?.aborted)
				await sleep(Math.min(this.#quietUntil - Date.now(), QUIET_PIECE_MS), ctx).catch(() => {});
			if (ctx.abortSignal?.aborted) return;
		}
	}

	/** Reads the whole board now, or once Jira takes requests again. */
	again(): void {
		this.#isWholeDue = true;
		this.#wake();
	}

	/** The board, for what needs one. */
	get board(): Board {
		if (this.#board === undefined) throw new Failure("not-sent");
		return this.#board;
	}

	async move(move: Move): Promise<Outcome> {
		const outcome = await this.#write(move.key, (board) => this.#source.move(board, move), move.beside);
		if (outcome.kind === "done" && move.beside !== null) this.#placedAt = Date.now();
		// A changed rank is no change of the ticket, so only a whole read tells which place Jira gave it.
		if (outcome.kind === "unplaced" || (outcome.kind === "unknown" && move.beside !== null)) this.again();
		return outcome;
	}

	async edit(key: string, edit: Edit): Promise<Outcome> {
		return await this.#write(key, (board) => this.#source.edit(board, key, edit));
	}

	async comment(key: string, text: string): Promise<Outcome> {
		return await this.#write(key, () => this.#source.comment(key, text));
	}

	async create(fresh: Fresh): Promise<Outcome> {
		const board = this.#board;
		if (board === undefined) return NOT_READ;
		const isSeen = fresh.sprint === (board.sprint?.id ?? null) && board.columns.some(({ id }) => id === fresh.column);
		if (!isSeen) return { kind: "changed" };
		const { outcome, key } = await this.#source
			.create(board, fresh)
			.catch((error) => ({ outcome: this.#notSent(error), key: "" }));
		// Outside the sprint it is no card of this board.
		const isCard = key !== "" && !(outcome.kind === "made" && outcome.lacks.includes("sprint"));
		if (isCard) await this.#readOne(key, null);
		else if (outcome.kind === "made" || outcome.kind === "unknown") this.again();
		return outcome;
	}

	async #write(key: string, run: (board: Board) => Promise<Outcome>, beside: Move["beside"] = null): Promise<Outcome> {
		if (this.#board === undefined) return NOT_READ;
		const outcome = await run(this.#board).catch((error) => this.#notSent(error));
		if (
			outcome.kind !== "done" &&
			outcome.kind !== "unknown" &&
			outcome.kind !== "changed" &&
			outcome.kind !== "unplaced"
		)
			return outcome;
		// A ticket that is open by its address can be outside the board: a write does not make it a card.
		if (this.#board.tickets.some((one) => one.key === key))
			await this.#readOne(key, outcome.kind === "done" ? beside : null);
		else this.#wake();
		return outcome;
	}

	/** Reads one ticket and puts it at its place. When that fails, the board is read again soon. */
	async #readOne(key: string, beside: Move["beside"]): Promise<void> {
		const before = this.#board;
		if (before === undefined) return;
		try {
			const ticket = await this.#source.ticket(before, key, AbortSignal.timeout(30_000));
			// Another write or read can have ended meanwhile.
			const board = this.#board ?? before;
			this.#fresh.set(key, { at: Date.now(), beside: beside ?? this.#fresh.get(key)?.beside ?? null });
			// The place comes before the wake: a read that finds nothing new keeps the order that it began with.
			this.#board = placed(withTicket(board, key, ticket), key, beside);
			this.#tell();
			this.#wake();
		} catch (error) {
			if (!(error instanceof Failure)) throw error;
			this.#keepQuiet(error);
			// Jira took the place all the same, and it can be long until the next read.
			if (beside !== null) {
				this.#fresh.set(key, { at: Date.now(), beside });
				this.#board = placed(this.#board ?? before, key, beside);
				this.#tell();
			}
			this.again();
		}
	}

	async #read(ctx: Context): Promise<void> {
		const began = Date.now() as EpochMs;
		const signal = ctx.abortSignal ?? AbortSignal.timeout(SLOW_MS);
		try {
			const last = this.#board;
			if (began - this.#wholeAt > (this.#partial ? PARTIAL_MS : WHOLE_MS)) this.#isWholeDue = true;
			let next =
				last === undefined || this.#isWholeDue ? undefined : await this.#source.changes(last, this.#at, signal);
			if (next === undefined) {
				// Before the read: one that is asked for while it runs comes after it.
				this.#isWholeDue = false;
				const read = await this.#source.board(this.#id, signal).catch((error) => {
					this.#isWholeDue = true;
					throw error;
				});
				next = read.board;
				this.#partial = read.partial;
				this.#wholeAt = began;
			}
			const fresh = this.#keepFresh(next, began);
			if (next !== last && last !== undefined && began - this.#placedAt < SETTLE_MS) {
				// The order of this read can be the old one: the shown one stays, and the next read is a whole one.
				this.#board = inOrderOf(fresh, this.#board ?? last);
				this.#isWholeDue = true;
			} else this.#board = fresh;
			this.#at = began;
			this.#trouble = null;
		} catch (error) {
			if (ctx.abortSignal?.aborted) return;
			if (!(error instanceof Failure)) throw error;
			this.#trouble = error.trouble;
			this.#keepQuiet(error);
		}
		this.#tell();
	}

	/** What became of a write whose read before it failed. */
	#notSent(error: unknown): Outcome {
		if (!(error instanceof Failure)) throw error;
		this.#keepQuiet(error);
		return { kind: "refused", trouble: error.trouble };
	}

	#keepQuiet({ waitMs }: Failure): void {
		this.#quietUntil = Math.max(this.#quietUntil, Date.now() + waitMs);
	}

	/** `next` with the tickets that were read after a write while the read was on its way. */
	#keepFresh(next: Board, began: EpochMs): Board {
		let board = next;
		for (const [key, { at, beside }] of this.#fresh) {
			if (at < began) this.#fresh.delete(key);
			else {
				const own = this.#board?.tickets.find((one) => one.key === key);
				board = placed(withTicket(board, key, own), key, beside);
			}
		}
		return board;
	}

	#tell(): void {
		if (this.#board !== undefined)
			this.#publish({
				kind: "board",
				board: this.#board,
				at: this.#at,
				trouble: this.#trouble,
				partial: this.#partial,
			});
		else if (this.#trouble !== null)
			this.#publish({ kind: "failed", trouble: this.#trouble, at: Date.now() as EpochMs });
	}
}

const NOT_READ: Outcome = { kind: "refused", trouble: { why: "not-sent", detail: "" } };

/** `board` with `ticket` in the place of the one with this key, at the end when it is new, and without it for none. */
function withTicket(board: Board, key: string, ticket: Board["tickets"][number] | undefined): Board {
	const at = board.tickets.findIndex((one) => one.key === key);
	if (ticket === undefined) return at < 0 ? board : counted({ ...board, tickets: board.tickets.toSpliced(at, 1) });
	return counted({ ...board, tickets: at < 0 ? [...board.tickets, ticket] : board.tickets.with(at, ticket) });
}

/** `board` with the counts of its epics. The next read of what changed sees nothing new after an own write. */
function counted(board: Board): Board {
	const epics = board.epics.map((epic) => {
		const its = board.tickets.filter((one) => one.epic === epic.key);
		const done = its.filter((one) => one.status.stage === "done").length;
		return epic.all === its.length && epic.done === done ? epic : { ...epic, all: its.length, done };
	});
	return { ...board, epics };
}

/** `board` with the ticket `key` right before or after another one; `null`: where it is. */
function placed(board: Board, key: string, beside: Move["beside"]): Board {
	if (beside === null) return board;
	const ticket = board.tickets.find((one) => one.key === key);
	const rest = board.tickets.filter((one) => one.key !== key);
	const at = rest.findIndex((one) => one.key === beside.key);
	if (ticket === undefined || at < 0) return board;
	return { ...board, tickets: rest.toSpliced(beside.side === "before" ? at : at + 1, 0, ticket) };
}

/** `board` with the tickets that `shown` has too in its order; the others stay where they are. */
function inOrderOf(board: Board, shown: Board): Board {
	const place = new Map(shown.tickets.map(({ key }, at) => [key, at]));
	const known = board.tickets
		.filter(({ key }) => place.has(key))
		.sort((a, b) => (place.get(a.key) ?? 0) - (place.get(b.key) ?? 0))
		.values();
	return { ...board, tickets: board.tickets.map((one) => (place.has(one.key) ? (known.next().value ?? one) : one)) };
}
