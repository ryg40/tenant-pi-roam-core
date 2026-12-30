// An architecture from the tickets that a person ticked: the message to the model, and the check of its answer. Each
// quote is compared with its ticket or its passage, letter by letter. One that does not stand there goes out with its line.

import { arr, checkValue, obj, type Static, str } from "@earendil-works/pi-roam/v1";
import { blocksOf } from "./adf.ts";
import { passageData } from "./first-prompt.ts";
import { adfOfMarkdown } from "./markdown.ts";
import type { Block } from "./own.ts";
import type { Architecture } from "./own-architecture.ts";
import type { Read } from "./prompt-run.ts";
import { promptFor } from "./prompts.ts";
import { parsed } from "./request.ts";
import type { Found } from "./search.ts";

const words = str({ min: 1, max: 4_000 });
const quote = str({ min: 1, max: 1_000 });
const key = str({ max: 100 });
const ids = arr(str({ max: 20 }), { max: 200 });

/** The answer as the prompt asks for it. */
const Said = obj({
	title: words,
	requirements: arr(obj({ id: str({ min: 1, max: 20 }), key, says: words, quote }), { min: 1, max: 200 }),
	conflicts: arr(obj({ keys: arr(key, { max: 50 }), what: words }), { max: 100 }),
	known: arr(obj({ say: words, from: str({ max: 20 }), quote }), { max: 100 }),
	design: str({ min: 1, max: 20_000 }),
	decisions: arr(obj({ chosen: words, instead_of: words, because: words, for: ids }), { max: 100 }),
	assumptions: arr(obj({ key, what: words }), { max: 100 }),
	steps: arr(obj({ what: words, check: words, for: ids }), { max: 100 }),
	open: arr(obj({ key, question: words }), { max: 100 }),
});

/** What the model got: the texts of the tickets by their keys, and the passages by their ids. */
export type Sources = {
	readonly tickets: ReadonlyMap<string, string>;
	readonly passages: ReadonlyMap<string, Found>;
};

/** What the model gets. No passage goes along that has one of the quotes `without`: the person took those out. */
export function sourcesOf(
	tickets: ReadonlyMap<string, string>,
	passages: readonly Found[],
	without: readonly string[],
): Sources {
	const left = passages.filter(({ text }) => !without.some((quote) => text.includes(quote)));
	return { tickets, passages: new Map(left.map((passage) => [passage.id, passage])) };
}

/** The message to the model. */
export const architecturePrompt = ({ tickets, passages }: Sources) =>
	promptFor("architecture", {
		tickets: [...tickets].map(([key, text]) => ({ key, text })),
		passages: [...passages.values()].map(passageData),
	});

/** Checks `text`, what the model said, against what it got. */
export function checkedArchitecture(text: string, { tickets, passages }: Sources): Read<Architecture> {
	const value = parsed(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
	const wrong = checkValue(Said, value);
	if (wrong !== undefined) return { kind: "unfit", why: wrong };
	const said = value as Static<typeof Said>;
	const dropped: Architecture["dropped"][number][] = [];
	const stands = (quote: string, whole: string | undefined) => quote.trim() !== "" && whole?.includes(quote) === true;

	const requirements = said.requirements.filter(({ id, key, quote }) => {
		const isThere = stands(quote, tickets.get(key));
		if (!isThere) dropped.push({ id, from: key, quote });
		return isThere;
	});
	if (requirements.length === 0) return { kind: "unfit", why: "None of the quotes stands in its ticket." };
	const known = said.known.flatMap(({ say, from, quote }) => {
		const passage = passages.get(from);
		if (passage !== undefined && stands(quote, passage.text)) {
			const { kind, path, heading, date } = passage;
			return [{ id: from, say, quote, kind, path, heading, date }];
		}
		dropped.push({ id: from, from: passage?.path ?? "", quote });
		return [];
	});

	const left = new Set(requirements.map(({ id }) => id));
	const its = (all: readonly string[]) => all.filter((id) => left.has(id));
	// The model can name a ticket that nobody ticked: its key goes, the words stay.
	const knownKey = (key: string) => (tickets.has(key) ? key : "");
	return {
		kind: "fits",
		value: {
			...{ title: said.title, design: designBlocks(said.design), requirements, known, dropped },
			conflicts: said.conflicts.map(({ keys, what }) => ({ keys: keys.filter((key) => tickets.has(key)), what })),
			decisions: said.decisions.map(({ instead_of, ...one }) => ({
				...one,
				insteadOf: instead_of,
				for: its(one.for),
			})),
			assumptions: said.assumptions.map((one) => ({ ...one, key: knownKey(one.key) })),
			steps: said.steps.map((one) => ({ ...one, for: its(one.for) })),
			open: said.open.map((one) => ({ ...one, key: knownKey(one.key) })),
		},
	};
}

/** The design for the page. Its addresses stay words: a ticket could have asked the model for a link. */
function designBlocks(markdown: string): Block[] {
	return blocksOf(adfOfMarkdown(markdown)).map((block) => {
		switch (block.kind) {
			case "text":
			case "heading":
			case "item":
			case "quote":
			case "panel":
				return { ...block, spans: block.spans.map((span) => ({ ...span, href: "" })) };
			default:
				return block;
		}
	});
}
