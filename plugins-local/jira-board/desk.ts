// One board while a page holds it: reads it on a clock, keeps the last good one, and carries out the presses. After a
// write only that ticket is read again. It keeps all that Jira gave, and shows what `ticked.ts` lets out.

import { type Context, type EpochMs, sleep, withAbortSignal } from "@earendil-works/pi-roam/v1";
import { Failure } from "./failure.ts";
import type { Interactions } from "./interactions.ts";
import type { Audience, Board, BoardNow, Edit, Fresh, Move, Outcome, Ticket, Trouble } from "./own.ts";
import type { StoredProject } from "./project-store.ts";
import { boardFor, type IsTicked, tickedKeys } from "./ticked.ts";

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
	readonly #jira: Interactions;
	readonly #id: string;
	readonly #publish: (now: BoardNow) => void;
	readonly #ticked: () => readonly StoredProject[];
	#board: Board | undefined;
	#at = 0 as EpochMs;
	#wholeAt = 0;
	#partial = false;
	#trouble: Trouble | null = null;
	/** Whether the next read is a whole one, whatever the clock says. */
	#isWholeDue = true;
	/** Until when Jira wants no reads. */
	#quietUntil = 0;
	/** The last own write of a ticket: a read that is slower, or that Jira answers late, must not bring its old card back. */
	readonly #fresh = new Map<string, { readonly at: number; readonly beside: Move["beside"] }>();
	/** The last place that Jira took for each card: only that one is shown, whichever read of two moves ends last. */
	readonly #places = new Map<string, NonNullable<Move["beside"]>>();
	/** When Jira took the last own place of a card. */
	#placedAt = 0;
	#wake = () => {};
	/** Those who pressed "Read again" and wait for the next whole read. */
	readonly #waiting: ((isRead: boolean) => void)[] = [];

	/** `ticked`: the ticked projects of this Jira, as they are at each call. */
	constructor(
		jira: Interactions,
		id: string,
		publish: (now: BoardNow) => void,
		ticked: () => readonly StoredProject[],
	) {
		this.#jira = jira;
		this.#id = id;
		this.#publish = publish;
		this.#ticked = ticked;
	}

	/** Reads the board on the clock until `ctx` ends. */
	async follow(ctx: Context): Promise<void> {
		try {
			await this.#onClock(ctx);
		} finally {
			this.#answer(false);
		}
	}

	async #onClock(ctx: Context): Promise<void> {
		let pause = AGAIN_MS;
		for (;;) {
			const woken = new Promise<void>((done) => {
				this.#wake = done;
			});
			await this.#read(ctx);
			pause = this.#trouble === null ? AGAIN_MS : Math.min(pause * 2, SLOW_MS);
			// Without its tick the board waits for `settingsChanged`: nobody sees what a read brings.
			const isShown = this.#board === undefined || this.#home !== undefined;
			const waiting = new AbortController();
			const wait = isShown ? pause : QUIET_PIECE_MS;
			await Promise.race([sleep(wait, withAbortSignal(waiting.signal, ctx)).catch(() => {}), woken]);
			waiting.abort();
			// Looked at again after each sleep: the wait can get longer while it runs.
			while (Date.now() < this.#quietUntil && !ctx.abortSignal?.aborted)
				await sleep(Math.min(this.#quietUntil - Date.now(), QUIET_PIECE_MS), ctx).catch(() => {});
			if (ctx.abortSignal?.aborted) return;
		}
	}

	/** Reads the whole board now, or once Jira takes requests again: then the answer is `false` at once. */
	async again(): Promise<boolean> {
		this.#readWhole();
		if (Date.now() < this.#quietUntil) return false;
		return new Promise((done) => this.#waiting.push(done));
	}

	#readWhole(): void {
		this.#isWholeDue = true;
		this.#wake();
	}

	/** Tells those of `waiting` whether the board was read, and all of them when nobody is named. */
	#answer(isRead: boolean, waiting = this.#waiting.splice(0)): void {
		for (const done of waiting) done(isRead);
	}

	/** Shows the board as the ticks and the choices are now. */
	settingsChanged(): void {
		this.#tell();
		if (this.#home !== undefined) this.#wake();
	}

	/** The board, for what needs one. */
	get board(): Board {
		if (this.#board === undefined) throw new Failure("not-sent");
		if (this.#home === undefined) throw new Failure("not-ticked");
		return this.#board;
	}

	/** The row of the project of the board; `undefined`: it is not ticked. */
	get #home(): StoredProject | undefined {
		return this.#ticked().find(({ id }) => id === this.#board?.project.id);
	}

	/** The fields that the ticket shows beside those that it always has. */
	get openFields(): readonly string[] {
		return this.#home?.choices.ticketOn ?? [];
	}

	/** Whether a ticket stands in a project that is ticked now. */
	get isTicked(): IsTicked {
		return tickedKeys(this.#ticked(), this.board.project);
	}

	/** `site` of each write is the one that the person saw. */
	async move(site: string, move: Move): Promise<Outcome> {
		const outcome = await this.#write(
			site,
			move.key,
			(board) => this.#jira.write("move", "page", (source) => source.move(board, move)),
			move.beside,
		);
		if (outcome.kind === "done" && move.beside !== null) this.#placedAt = Date.now();
		// A changed rank is no change of the ticket, so only a whole read tells which place Jira gave it.
		if (outcome.kind === "unplaced" || (outcome.kind === "unknown" && move.beside !== null)) this.#readWhole();
		return outcome;
	}

	async edit(site: string, key: string, edit: Edit): Promise<Outcome> {
		return await this.#write(site, key, (board) =>
			this.#jira.write("change", "page", (source) =>
				source.edit(board, key, edit, (id, isEpic) => this.#shows(id, isEpic)),
			),
		);
	}

	/** Whether the ticket shows the field `id` now: a page can be older than the settings. */
	#shows(id: string, isEpic: boolean): boolean {
		return isEpic ? this.#home?.choices.ticketOff.includes("epic") === false : this.openFields.includes(id);
	}

	async comment(site: string, key: string, text: string, audience: Audience): Promise<Outcome> {
		return await this.#write(site, key, () =>
			this.#jira.write("comment", "page", (source) => source.comment(key, text, audience)),
		);
	}

	/** `complete` gives the ticket the values of the settings. It runs once nothing else speaks against the ticket. */
	async create(fresh: Fresh, complete: (fresh: Fresh, home: StoredProject) => Promise<Fresh>): Promise<Outcome> {
		const board = this.#board;
		if (board === undefined) return NOT_READ;
		const home = this.#home;
		if (home === undefined) return NOT_TICKED;
		if (fresh.project.site !== board.project.site) return OTHER_SITE;
		if (fresh.project.id !== board.project.id) return OTHER_PROJECT;
		const isSeen = fresh.sprint === (board.sprint?.id ?? null) && board.columns.some(({ id }) => id === fresh.column);
		if (!isSeen) return { kind: "changed" };
		let key = "";
		const outcome = await complete(fresh, home)
			.then((whole) =>
				this.#jira.write("make", "page", async (source) => {
					const made = await source.create(board, whole);
					key = made.key;
					return made.outcome;
				}),
			)
			.catch((error) => this.#notSent(error));
		// Outside the sprint it is no card of this board.
		const isCard = key !== "" && !(outcome.kind === "made" && outcome.lacks.includes("sprint"));
		if (isCard) await this.#readOne(key, null);
		else if (outcome.kind === "made" || outcome.kind === "unknown") this.#readWhole();
		return outcome;
	}

	async #write(
		site: string,
		key: string,
		run: (board: Board) => Promise<Outcome>,
		beside: Move["beside"] = null,
	): Promise<Outcome> {
		if (this.#board === undefined) return NOT_READ;
		if (this.#home === undefined) return NOT_TICKED;
		if (site !== this.#board.project.site) return OTHER_SITE;
		const outcome = await run(this.#board).catch((error) => this.#notSent(error));
		if (
			outcome.kind !== "done" &&
			outcome.kind !== "unknown" &&
			outcome.kind !== "changed" &&
			outcome.kind !== "unplaced"
		)
			return outcome;
		if (outcome.kind === "done" && beside !== null) this.#places.set(key, beside);
		// A ticket that is open by its address can be outside the board: a write does not make it a card.
		if (this.#board.tickets.some((one) => one.key === key))
			await this.#readOne(key, outcome.kind === "done" ? beside : null);
		else this.#wake();
		return outcome;
	}

	/** Reads one ticket and puts it at its place. When that fails, the board is read again soon. */
	async #readOne(key: string, moved: Move["beside"]): Promise<void> {
		const before = this.#board;
		if (before === undefined) return;
		// The same object, not the same place: the first of three moves can ask for the place of the third.
		const placeNow = () => (this.#places.get(key) === moved ? moved : null);
		try {
			const ticket = await this.#jira.uncounted((source) => source.ticket(before, key, AbortSignal.timeout(30_000)));
			// Another write or read can have ended meanwhile.
			const board = this.#board ?? before;
			const beside = placeNow();
			this.#fresh.set(key, { at: Date.now(), beside: beside ?? this.#fresh.get(key)?.beside ?? null });
			// Of two reads of one ticket, the answer of the first can come last.
			const shown = board.tickets.find((one) => one.key === key);
			// The place comes before the wake: a read that finds nothing new keeps the order that it began with.
			this.#board = placed(withTicket(board, key, isLater(shown, ticket) ? shown : ticket), key, beside);
			this.#tell();
			this.#wake();
		} catch (error) {
			if (!(error instanceof Failure)) throw error;
			this.#keepQuiet(error);
			const beside = placeNow();
			// Jira took the place all the same, and it can be long until the next read.
			if (beside !== null) {
				this.#fresh.set(key, { at: Date.now(), beside });
				this.#board = placed(this.#board ?? before, key, beside);
				this.#tell();
			}
			this.#readWhole();
		}
	}

	async #read(ctx: Context): Promise<void> {
		const began = Date.now() as EpochMs;
		const signal = ctx.abortSignal ?? AbortSignal.timeout(SLOW_MS);
		// A press during this read waits for the next one.
		const waiting = this.#waiting.splice(0);
		try {
			const last = this.#board;
			if (began - this.#wholeAt > (this.#partial ? PARTIAL_MS : WHOLE_MS)) this.#isWholeDue = true;
			let next =
				last === undefined || this.#isWholeDue
					? undefined
					: await this.#jira.uncounted((source) => source.changes(last, this.#at, signal));
			if (next === undefined) {
				// Before the read: one that is asked for while it runs comes after it.
				this.#isWholeDue = false;
				const reading = this.#jira.read("board", this.#id, (source) => source.board(this.#id, signal));
				const read = await reading.catch((error) => {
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
			this.#waiting.push(...waiting.splice(0));
			if (ctx.abortSignal?.aborted) return;
			if (!(error instanceof Failure)) throw error;
			this.#trouble = error.trouble;
			this.#keepQuiet(error);
		}
		this.#tell();
		if (this.#trouble === null) this.#answer(true, waiting);
		else this.#answer(false);
	}

	/** What became of a write whose read before it failed. */
	#notSent(error: unknown): Outcome {
		if (!(error instanceof Failure)) throw error;
		this.#keepQuiet(error);
		return { kind: "refused", trouble: error.trouble };
	}

	#keepQuiet({ waitMs }: Failure): void {
		this.#quietUntil = Math.max(this.#quietUntil, Date.now() + waitMs);
		// Nobody waits as long as Jira wants to rest.
		if (waitMs > 0) this.#answer(false);
	}

	/** `next` with the tickets that were read after a write, where the read began before that or has an older row. */
	#keepFresh(next: Board, began: EpochMs): Board {
		let board = next;
		for (const [key, { at, beside }] of this.#fresh) {
			const own = this.#board?.tickets.find((one) => one.key === key);
			const row = next.tickets.find((one) => one.key === key);
			if (at >= began) {
				board = placed(withTicket(board, key, own), key, beside);
				continue;
			}
			// The own ticket itself comes from a read that found no change: the lists of Jira can still have the old row.
			const isLate = row === own || isLater(own, row);
			// They are not late for ever: after this time their row counts, whatever its age.
			if (!isLate || began - at > WHOLE_MS) this.#fresh.delete(key);
			else {
				// This read began after the place: from now on the order of Jira counts.
				this.#fresh.set(key, { at, beside: null });
				if (row !== own) board = withTicket(board, key, own);
			}
		}
		return board;
	}

	#tell(): void {
		const home = this.#home;
		if (this.#board !== undefined && home !== undefined)
			this.#publish({
				kind: "board",
				board: boardFor(this.#board, this.isTicked),
				at: this.#at,
				trouble: this.#trouble,
				partial: this.#partial,
				hides: { card: home.choices.cardOff, ticket: home.choices.ticketOff },
			});
		else if (this.#board !== undefined)
			this.#publish({ kind: "failed", trouble: NOT_TICKED.trouble, at: Date.now() as EpochMs });
		else if (this.#trouble !== null)
			this.#publish({ kind: "failed", trouble: this.#trouble, at: Date.now() as EpochMs });
	}
}

const NOT_READ: Outcome = { kind: "refused", trouble: { why: "not-sent", detail: "" } };

/** Nobody ticked the project of the board, or not any more. */
const NOT_TICKED = { kind: "refused", trouble: { why: "not-ticked", detail: "" } } as const;

/** The page showed the board of another Jira. */
const OTHER_SITE: Outcome = { kind: "refused", trouble: { why: "other-site", detail: "" } };

/** The dialog was opened for another project of the same Jira. */
const OTHER_PROJECT: Outcome = { kind: "refused", trouble: { why: "other-project", detail: "" } };

/** Whether `shown` is a later state of a ticket than `read`. */
function isLater(shown: Ticket | undefined, read: Ticket | undefined): boolean {
	return shown !== undefined && read !== undefined && shown.updated > read.updated;
}

/** `board` with `ticket` in the place of the one with this key, at the end when it is new, and without it for none. */
function withTicket(board: Board, key: string, ticket: Ticket | undefined): Board {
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
