// What changed in the rows of one chat since the phone asked last. Each row has the number of its last change, so an
// answer of the long poll holds only the rows that the phone does not have yet.

import { CHAT_PAGE_MAX, CHAT_ROWS_BYTES, type ChatRowWord, rowWordOf } from "./chat-wire.ts";
import type { HcChatRow } from "./joints.ts";
import { sameJson } from "./wire.ts";

/** The most removed rows that are kept: a phone that is further behind gets the newest page anew. */
const GONE_MAX = 500;

export type RowsPage = { readonly rows: readonly ChatRowWord[]; readonly more: boolean };
export type RowsChange = {
	/** The oldest change first. */
	readonly rows: readonly ChatRowWord[];
	readonly gone: readonly string[];
	/** What the phone has after this change: less than `RowLog.seq` when not all fits into one answer. */
	readonly seq: number;
};

/** The rows of one chat with the order of their changes. */
export class RowLog {
	/** The newest first. */
	#rows: readonly HcChatRow[] = [];
	#byKey: ReadonlyMap<string, HcChatRow> = new Map();
	readonly #seqs = new Map<string, number>();
	#gone: { readonly key: string; readonly seq: number }[] = [];
	#goneFrom = 0;
	/** Counts the numberings of the rows: a chat that is read anew counts its rows from 0 again. */
	run = 1;
	seq = 0;

	get rows(): readonly HcChatRow[] {
		return this.#rows;
	}

	/** Takes the rows as they are now, the newest first. Whether something changed. */
	update(next: readonly HcChatRow[]): boolean {
		if (next === this.#rows) return false;
		const before = this.#byKey;
		const now = new Map(next.map((row) => [row.key, row]));
		const start = this.seq;
		if (isOtherRun(before, next)) {
			this.run++;
			this.#seqs.clear();
			this.#gone = [];
			this.#goneFrom = ++this.seq;
			for (const { key } of next) this.#seqs.set(key, this.seq);
		} else {
			for (const key of before.keys()) {
				if (now.has(key)) continue;
				this.#seqs.delete(key);
				this.#gone.push({ key, seq: ++this.seq });
			}
			for (let at = next.length - 1; at >= 0; at--) {
				const row = next[at]!;
				const old = before.get(row.key);
				if (old === row || (old !== undefined && sameJson(old, row))) continue;
				this.#seqs.set(row.key, ++this.seq);
			}
			while (this.#gone.length > GONE_MAX) this.#goneFrom = this.#gone.shift()!.seq;
		}
		this.#rows = next;
		this.#byKey = now;
		return this.seq !== start;
	}

	/** The newest `limit` rows, or those before the row `before`: fewer when they are long. */
	page(limit: number, before = Number.POSITIVE_INFINITY): RowsPage {
		const from = this.#rows.findIndex(({ n }) => n < before);
		if (from < 0) return { rows: [], more: false };
		const rows = fitting(this.#rows.slice(from, from + limit));
		return { rows, more: from + rows.length < this.#rows.length };
	}

	/** What changed after `seq`; `undefined` when that is not known any more, or is more than a page. */
	since(seq: number): RowsChange | undefined {
		if (seq < this.#goneFrom || seq > this.seq) return undefined;
		const changed = this.#rows.filter(({ key }) => this.#seqs.get(key)! > seq);
		if (changed.length > CHAT_PAGE_MAX) return undefined;
		changed.sort((a, b) => this.#seqs.get(a.key)! - this.#seqs.get(b.key)!);
		const rows = fitting(changed);
		const to = rows.length === changed.length ? this.seq : this.#seqs.get(rows.at(-1)!.key)!;
		// Only the last change of a key: a row that came back in this answer is not gone, and one that went twice is so once.
		const sent = new Set(rows.map(({ key }) => key));
		const gone = this.#gone.filter((each) => each.seq > seq && each.seq <= to && !sent.has(each.key));
		return { rows, gone: [...new Set(gone.map(({ key }) => key))], seq: to };
	}
}

/**
 * Whether `next` counts its rows in another way than `before`: the first rows, another session, or the same one read
 * anew. The phone then gets the newest page, and not each row one by one.
 */
function isOtherRun(before: ReadonlyMap<string, HcChatRow>, next: readonly HcChatRow[]): boolean {
	if (before.size === 0) return next.length > 0;
	let shared = false;
	for (const { key, n } of next) {
		const old = before.get(key);
		if (old === undefined) continue;
		if (old.n !== n) return true;
		shared = true;
	}
	return !shared;
}

/** The first of `rows` that fit into one answer, and at least one. */
function fitting(rows: readonly HcChatRow[]): ChatRowWord[] {
	const out: ChatRowWord[] = [];
	let bytes = 0;
	for (const row of rows) {
		const word = rowWordOf(row);
		bytes += Buffer.byteLength(JSON.stringify(word));
		if (out.length > 0 && bytes > CHAT_ROWS_BYTES) break;
		out.push(word);
	}
	return out;
}
