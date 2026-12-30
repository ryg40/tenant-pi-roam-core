// The one door to a Jira, and the one place that counts. A write counts by its answer. A read counts nothing by itself:
// `seen` counts it, when a person or an agent got what they asked for, and `question` all that one question needed.
// Nobody else has the `Source`.

import { BACKGROUND_CONTEXT, reportError } from "@earendil-works/pi-roam/v1";
import type { By, Kind, WriteKind } from "./kinds.ts";
import type { Outcome } from "./own.ts";
import type { Source } from "./source.ts";
import { type Tally, tallied, untallied } from "./tally.ts";

/** One interaction that ended well. It says nothing of who asked, and nothing of what stands in Jira. */
export type Interaction = { readonly kind: Kind; readonly by: By } & Readonly<Tally>;

type ReadKind = Exclude<Kind, WriteKind>;

/** Several reads that are one interaction. */
export type Reads = {
	readonly read: <T>(run: (source: Source) => Promise<T>) => Promise<T>;
	/** Counts them, one time; nothing when none was needed. */
	readonly ended: () => void;
};

/** The answers of a write after which something is done in Jira, if only a part of it. */
const DONE: ReadonlySet<string> = new Set<Outcome["kind"]>(["done", "made", "unplaced"]);

/** The interactions with one Jira. */
export class Interactions {
	readonly #source: Source;
	readonly #record: ((one: Interaction) => Promise<unknown>) | undefined;
	/** What the last answer about each thing took, by its kind and id. It stays in memory. */
	readonly #last = new Map<string, Tally>();

	/** `record` keeps the count. `undefined`: nothing counts, as with the demo. */
	constructor(source: Source, record?: (one: Interaction) => Promise<unknown>) {
		this.#source = source;
		this.#record = record;
	}

	/** Reads what somebody can ask for. `id`: which one of its kind, for `seen`. */
	async read<T>(kind: ReadKind, id: string, run: (source: Source) => Promise<T>): Promise<T> {
		const tally: Tally = { requests: 0, sent: 0, received: 0 };
		const answer = await tallied(tally, () => run(this.#source));
		this.#last.set(`${kind} ${id}`, tally);
		return answer;
	}

	/** Counts that somebody got what they asked for, with the size of the last answer. Without an answer nobody did. */
	seen(kind: ReadKind, id: string, by: By): void {
		const tally = this.#last.get(`${kind} ${id}`);
		if (tally !== undefined) this.#count({ kind, by, ...tally });
	}

	/** What one question to an agent needs: all its reads together are one ticket that an agent read, once it `ended`. */
	question(): Reads {
		const tally: Tally = { requests: 0, sent: 0, received: 0 };
		let hasRead = false;
		return {
			read: async (run) => {
				const answer = await tallied(tally, () => run(this.#source));
				hasRead = true;
				return answer;
			},
			ended: () => {
				if (hasRead) this.#count({ kind: "ticket", by: "agent", ...tally });
			},
		};
	}

	/** Changes what somebody asked for. A refusal, a question back and a lost answer do not count. */
	async write<T extends { readonly kind: string }>(
		kind: WriteKind,
		by: By,
		run: (source: Source) => Promise<T>,
	): Promise<T> {
		const tally: Tally = { requests: 0, sent: 0, received: 0 };
		const answer = await tallied(tally, () => run(this.#source));
		if (DONE.has(answer.kind)) this.#count({ kind, by, ...tally });
		return answer;
	}

	/** Reads what nobody asks for: what changed, one card after a write, and what fills in a list or something kept. */
	uncounted<T>(run: (source: Source) => Promise<T>): Promise<T> {
		return untallied(() => run(this.#source));
	}

	/** Nobody waits for the count, and one that fails takes nothing from the person. */
	#count(one: Interaction): void {
		this.#record?.(one).catch((error) =>
			reportError("jira-board: an interaction was not counted", error, BACKGROUND_CONTEXT),
		);
	}
}
