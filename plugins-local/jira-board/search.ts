// The search for a first prompt: no model takes part. It keeps the passages that have the most of the words, and none with
// something private in it.

import { setImmediate as nextTurn } from "node:timers/promises";
import { dayOf } from "./documents.ts";
import type { Message, Paragraph, Passage, SourceKind } from "./passages.ts";
import { isPrivate } from "./private.ts";
import { SOURCES } from "./sources.ts";

/** The most passages that go to the model. */
const FOUND_MAX = 40;

/** The most of them out of sessions: there are thousands, and they would leave no place for a document. */
const SAID_MAX = 20;

/** The most characters of a heading. It is cut last: the look for something private needs all of it. */
const HEADING_MAX = 100;

/** How many of each kind are kept while it reads. */
const POOL = 200;

/** How long the search works before all else on the server has its turn, also "Stop" and the limit of time. */
const TURN_MS = 20;

/** A passage that goes to the model, under a short name. */
export type Found = Omit<Passage, "whole"> & { readonly id: string };

/** What a search gave. */
export type Search = {
	readonly found: readonly Found[];
	/** How many passages with one of the words stay here, for something private in them. */
	readonly held: number;
};

/** `has`: the places of its words. `isNear`: it has none, but answers a message that has them. */
type Hit = { readonly passage: Passage; readonly has: readonly number[]; readonly isNear: boolean };

/** Searches the sources of the repository at `folder` for `words`. `reads` hears which kind it reads now. */
export async function search(
	folder: string,
	words: readonly string[],
	reads: (kind: SourceKind) => void,
	signal: AbortSignal,
): Promise<Search> {
	const wanted = words.map((word) => word.toLowerCase());
	const counts = wanted.map(() => 0);
	const best: Hit[] = [];
	let held = 0;
	let turn = performance.now();
	/** The last paragraph that was checked: a long one has many passages, one after the other. */
	let checked: { readonly whole: Paragraph; readonly stays: boolean } | undefined;
	for (const { kind, read } of SOURCES) {
		reads(kind);
		let pool: Hit[] = [];
		const seen = new Set<string>();
		/** The last message with a word in it. */
		let last: { readonly message: Message; readonly has: readonly number[] } | undefined;
		for await (const passage of read(folder, signal)) {
			if (performance.now() - turn > TURN_MS) {
				await nextTurn();
				turn = performance.now();
			}
			signal.throwIfAborted();
			const text = passage.text.toLowerCase();
			const has = wanted.flatMap((word, index) => (text.includes(word) ? [index] : []));
			for (const index of has) counts[index]! += 1;
			const { message } = passage;
			// "Leave it, we do it with the ticket" is a decision, and has no word of the ticket.
			const isNear = has.length === 0 && last !== undefined && message?.answers === last.message;
			const words = isNear ? (last?.has ?? has) : has;
			if (message !== undefined && has.length > 0) last = { message, has };
			if (words.length === 0) continue;
			const { whole, path, heading } = passage;
			if (checked?.whole !== whole)
				checked = { whole, stays: isPrivate(whole.text) || isPrivate(`${path}\n${heading}`) };
			if (checked.stays) {
				held += 1;
				continue;
			}
			// The same words come again in many sessions.
			if (seen.has(passage.text)) continue;
			seen.add(passage.text);
			pool.push({ passage, has: words, isNear });
			if (pool.length < POOL * 2) continue;
			pool = pool.sort((a, b) => b.has.length - a.has.length || newest(a, b)).slice(0, POOL);
			seen.clear();
			for (const { passage } of pool) seen.add(passage.text);
		}
		best.push(...pool);
	}
	// A word that stands in every second passage says little about any of them.
	const worth = ({ has, isNear }: Hit) =>
		has.reduce((sum, index) => sum + 1 / Math.log2(2 + counts[index]!), 0) * (isNear ? 0.5 : 1);
	let said = 0;
	const chosen = best
		.map((hit) => ({ hit, worth: worth(hit) }))
		.sort((a, b) => b.worth - a.worth || newest(a.hit, b.hit))
		.filter(({ hit }) => hit.passage.kind !== "said" || ++said <= SAID_MAX)
		.slice(0, FOUND_MAX);
	return {
		found: await named(
			folder,
			chosen.map(({ hit }) => hit.passage),
			signal,
		),
		held,
	};
}

const newest = (a: Hit, b: Hit) => b.passage.date.localeCompare(a.passage.date);

/** `passages` with their names, and the documents with their day. */
async function named(folder: string, passages: readonly Passage[], signal: AbortSignal): Promise<Found[]> {
	const days = new Map<string, Promise<string>>();
	const day = ({ kind, date, path }: Passage) => {
		if (kind !== "document") return date;
		const known = days.get(path) ?? dayOf(folder, path, signal);
		days.set(path, known);
		return known;
	};
	return Promise.all(
		passages.map(async (passage, index) => {
			const { whole: _whole, message: _message, ...rest } = passage;
			const heading = passage.heading.slice(0, HEADING_MAX);
			return { ...rest, id: `P${index + 1}`, heading, date: await day(passage) };
		}),
	);
}
