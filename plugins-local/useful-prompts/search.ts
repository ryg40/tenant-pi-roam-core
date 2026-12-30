// The search: each word of the query against the name, the search words, the description and the text of each entry, in any
// order. A word counts most in the name and least in the text, and more when few entries have it. A
// word also finds a longer one, another form of itself, and itself with a small typing error. No word has to be there,
// but an entry with more of them comes first: people write what they want to happen, not the words of the text.

/** What the search reads of an entry. */
type Searched = {
	readonly name: string;
	readonly description: string;
	readonly also: string;
	readonly text: string;
};

/** Finds the entries for a query, the best first; all of them, in their order, for one without a word. */
export type Search<E> = (query: string) => readonly E[];

const WEIGHTS = { name: 6, also: 4, description: 3, text: 1 } as const;

/** Words that say nothing about what the person wants. */
const EMPTY = new Set(
	"a about am an and any are as at be been but by can could did do does for from get give go had has have he her him his i if in into is it its just let me my no not of on or our please she so some than that the their them then there these they this those to too up us was we were what when where which who will with would you your".split(
		" ",
	),
);

/** Builds the index of the entries once, and the search over it. `read` gives the fields of an entry. */
export function searchOf<E>(entries: readonly E[], read: (entry: E) => Searched): Search<E> {
	/** Each word, with its weight in each entry that has it. */
	const index = new Map<string, Map<E, number>>();
	for (const entry of entries) {
		const searched = read(entry);
		for (const field of ["name", "also", "description", "text"] as const)
			for (const word of wordsOf(searched[field])) {
				const weights = index.get(word) ?? new Map<E, number>();
				index.set(word, weights);
				if (!weights.has(entry)) weights.set(entry, WEIGHTS[field]);
			}
	}
	return (query) => {
		const all = [...new Set(wordsOf(query))];
		const telling = all.filter((word) => !EMPTY.has(word));
		// "why" and "how" are names here; a query of empty words only is better than none.
		const wanted = telling.length > 0 ? telling : all;
		if (wanted.length === 0) return entries;
		const scores = new Map<E, { score: number; found: number }>();
		for (const word of wanted) {
			const best = new Map<E, number>();
			for (const [other, weights] of index) {
				const like = likeness(word, other);
				if (like === 0) continue;
				for (const [entry, weight] of weights) best.set(entry, Math.max(best.get(entry) ?? 0, like * weight));
			}
			const rare = Math.log(1 + entries.length / Math.max(1, best.size));
			for (const [entry, weight] of best) {
				const { score, found } = scores.get(entry) ?? { score: 0, found: 0 };
				scores.set(entry, { score: score + rare * weight, found: found + 1 });
			}
		}
		const rank = ({ score, found }: { score: number; found: number }) => score * (found / wanted.length);
		return [...scores].sort(([, a], [, b]) => rank(b) - rank(a)).map(([entry]) => entry);
	};
}

function wordsOf(text: string): readonly string[] {
	return text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
}

/** How well a word of the query fits a word of an entry, from 0 to 1. */
function likeness(wanted: string, word: string): number {
	if (wanted === word) return 1;
	if (wanted.length >= 3 && word.startsWith(wanted)) return 0.8;
	const shared = sharedStart(wanted, word);
	// "prove" and "proving", "designs" and "design".
	if (shared >= 4 && Math.max(wanted.length, word.length) - shared <= 3) return 0.7;
	if (wanted.length >= 5 && isTypo(wanted, word)) return 0.5;
	return 0;
}

function sharedStart(a: string, b: string): number {
	let at = 0;
	while (at < a.length && a[at] === b[at]) at++;
	return at;
}

/** Whether one letter is wrong, missing or too many, or two beside each other are swapped. */
function isTypo(a: string, b: string): boolean {
	if (Math.abs(a.length - b.length) > 1) return false;
	const start = sharedStart(a, b);
	const [restA, restB] = [a.slice(start), b.slice(start)];
	return (
		restA.slice(1) === restB.slice(1) ||
		restA.slice(1) === restB ||
		restA === restB.slice(1) ||
		(restA[0] === restB[1] && restA[1] === restB[0] && restA.slice(2) === restB.slice(2))
	);
}
