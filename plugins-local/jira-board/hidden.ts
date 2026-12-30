// Keys and emails in the words of a ticket: each has a name in its place while a model or a page has the words, and
// comes back when a new text goes to Jira.

import { withoutKeys } from "./private.ts";
import { ADDRESS, OWN } from "./to-markdown.ts";

// Without a look at what stands around it: "ada@example.com_" becomes "HIDDEN_1_".
const NAME = /HIDDEN_(\d+)/g;

/** The names of hidden parts in `text`. */
export const namesIn = (text: string): ReadonlySet<string> => new Set(text.match(NAME));

/** The hidden parts of the words of one ticket. The same words give the same names. */
export class Hidden {
	readonly #parts: string[] = [];

	get count(): number {
		return this.#parts.length;
	}

	/**
	 * `text` with a name in the place of each key and each email. The marks of Markdown in a found part stay: only the
	 * words between them get a name, so that they come back as they were. Without `own` all of `text` is words.
	 */
	hide(text: string, own = OWN.repeat(text.length)): string {
		// One pass can find what another one hid a part of, so the names of the ticket come when all passes are done.
		const found: string[] = [];
		const hidden = withoutKeys(text, (part) =>
			// It is hidden already: "password: HIDDEN_1".
			/^\W?HIDDEN_\d+\W*$/.test(part) ? part : `HIDDEN_${found.push(part)}`,
		);
		const whole = (part: string, before: number): string =>
			part.replace(NAME, (name, number: string) => {
				const inner = Number(number) < before ? found[Number(number) - 1] : undefined;
				return inner === undefined ? name : whole(inner, Number(number));
			});
		let result = "";
		let done = 0;
		let at = 0;
		for (const { 0: name, index } of hidden.matchAll(NAME)) {
			const part = whole(name, found.length + 1);
			if (part === name) continue;
			const between = hidden.slice(done, index);
			// The cells of a table can lose blanks beside a hidden part.
			const start = text.indexOf(part, at + between.trim().length);
			// A star or a backtick before the part is a sign of it when it is no mark.
			const signs = /[*`]*$/.exec(between)![0].length;
			const lead = /(?:\uFDD0.*)?$/.exec(own.slice(start - signs, start))![0].length;
			at = start + part.length;
			result += between.slice(0, between.length - lead);
			result += this.#withNames(text.slice(start - lead, at), own.slice(start - lead, at));
			done = index + name.length;
		}
		return result + hidden.slice(done);
	}

	/** `part` with names in the place of its words, and with its marks. */
	#withNames(part: string, own: string): string {
		return own.replace(/\uFDD0+|\uFDD2+|[^\uFDD0\uFDD2]+/g, (same, from: number) => {
			const words = part.slice(from, from + same.length);
			if (!same.startsWith(OWN) && !same.startsWith(ADDRESS)) return words;
			const scheme = same.startsWith(ADDRESS) ? /^https?:\/\//.exec(words)?.[0] : undefined;
			// In "<" and ">" it stays a link, and what stands behind it is no part of it.
			return scheme === undefined ? this.#named(words) : `<${scheme}${this.#named(words.slice(scheme.length))}>`;
		});
	}

	/** The name of `words`. The end of the sentence is no part of them. */
	#named(words: string): string {
		const secret = words.replace(/\.+$/, "");
		if (secret === "") return words;
		const known = this.#parts.indexOf(secret);
		return `HIDDEN_${known < 0 ? this.#parts.push(secret) : known + 1}${words.slice(secret.length)}`;
	}

	/** `text` with the parts themselves again. */
	shown(text: string): string {
		return text.replace(NAME, (name, number: string) => this.#parts[Number(number) - 1] ?? name);
	}
}
