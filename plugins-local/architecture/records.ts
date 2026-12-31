// The records of the database in the page: all parts at the start, then only what changed. A value that a person just
// typed shows at once, until the server has it or refuses it.

import type { Mark, Records } from "./contract.ts";
import type { NewValues } from "./core/edit.ts";
import type { RecordRow, Value } from "./core/types.ts";

/** What the page has now. */
export type Loaded = {
	/** Whether all records came. */
	readonly isReady: boolean;
	readonly byId: ReadonlyMap<number, RecordRow>;
	/** The words of a failed read. */
	readonly error: string | undefined;
};

/** Reads one part: the records after `after`, or with `since` the ones that changed. Answers words for a failure. */
export type ReadPart = (since: number | null, after: number) => Promise<Records | string>;

type Guess = { readonly record: number; readonly values: NewValues; until: number | undefined };

/** The records of one page. */
export class RecordStore {
	#base = "";
	#change = -1;
	#rows = new Map<number, RecordRow>();
	readonly #guesses = new Set<Guess>();
	#loaded: Loaded = { isReady: false, byId: new Map(), error: undefined };
	#wanted: Extract<Mark, { kind: "open" }> | undefined;
	#reading = false;
	readonly #listeners = new Set<() => void>();

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => this.#listeners.delete(listener);
	};

	readonly now = (): Loaded => this.#loaded;

	/** Reads until the page has the records of `mark`. */
	async follow(mark: Extract<Mark, { kind: "open" }>, read: ReadPart): Promise<void> {
		this.#wanted = mark;
		if (this.#reading) return;
		this.#reading = true;
		try {
			while (this.#wanted !== undefined && !this.#has(this.#wanted)) {
				const failed = this.#base === this.#wanted.base ? await this.#readChanges(read) : await this.#readAll(read);
				if (failed === undefined) continue;
				this.#show(failed);
				return;
			}
		} finally {
			this.#reading = false;
		}
	}

	/** Shows `values` before the server has them. Answers what ends it: with the change that has them, or a refusal. */
	guess(record: number, values: NewValues): (change: number | undefined) => void {
		const guess: Guess = { record, values, until: undefined };
		this.#guesses.add(guess);
		this.#show();
		return (change) => {
			if (change === undefined || change <= this.#change) this.#guesses.delete(guess);
			else guess.until = change;
			this.#show();
		};
	}

	#has({ base, change }: Extract<Mark, { kind: "open" }>): boolean {
		return this.#base === base && this.#change >= change;
	}

	async #readAll(read: ReadPart): Promise<string | undefined> {
		const rows = new Map<number, RecordRow>();
		let first: Records | undefined;
		for (let after = 0; ; ) {
			const part = await read(null, after);
			if (typeof part === "string") return part;
			first ??= part;
			// Another file is there since the first part: the caller reads again.
			if (part.base !== first.base) return undefined;
			for (const record of part.records) rows.set(record.id, record);
			if (!part.more) break;
			after = lastId(part);
		}
		this.#rows = rows;
		this.#base = first.base;
		// What changed while the parts came is read as a change of the first one.
		this.#change = first.change;
		this.#show();
		return undefined;
	}

	async #readChanges(read: ReadPart): Promise<string | undefined> {
		const since = this.#change;
		let to: number | undefined;
		for (let after = 0; ; ) {
			const part = await read(since, after);
			if (typeof part === "string") return part;
			if (part.base !== this.#base) {
				this.#base = "";
				return undefined;
			}
			to ??= part.change;
			for (const record of part.records) this.#rows.set(record.id, record);
			for (const id of part.gone) this.#rows.delete(id);
			if (!part.more) break;
			after = lastId(part);
		}
		this.#change = to;
		for (const guess of this.#guesses)
			if (guess.until !== undefined && guess.until <= this.#change) this.#guesses.delete(guess);
		this.#show();
		return undefined;
	}

	#show(error?: string): void {
		const byId = new Map([...this.#rows].sort(([a], [b]) => a - b));
		for (const { record, values } of this.#guesses) {
			const row = byId.get(record);
			if (row !== undefined) byId.set(record, { ...row, values: withValues(row.values, values) });
		}
		this.#loaded = { isReady: this.#base !== "", byId, error };
		for (const listener of this.#listeners) listener();
	}
}

const lastId = ({ records, gone }: Records) => Math.max(records.at(-1)?.id ?? 0, gone.at(-1) ?? 0);

function withValues(values: RecordRow["values"], next: NewValues): RecordRow["values"] {
	const all: Record<string, Value> = { ...values };
	for (const [field, value] of Object.entries(next))
		if (value === null) delete all[field];
		else all[field] = value;
	return all;
}
