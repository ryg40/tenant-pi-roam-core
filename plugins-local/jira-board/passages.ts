// A piece of a source as the search takes it: one paragraph, or a part of a long one, with where it stands and since when.

/** What a source is: a document of the repository, a note that an agent kept, or what somebody wrote in a session. */
export type SourceKind = "document" | "note" | "said";

/** A message of a session. `answers`: the one of an agent right before it, when a person wrote this one. */
export type Message = { readonly answers: Message | undefined };

/** One paragraph of a source. */
export type Paragraph = { readonly text: string };

/** One piece of a source. */
export type Passage = {
	readonly kind: SourceKind;
	/** The path of a document, the name of a note, `""` for a session. */
	readonly path: string;
	/** The whole heading above it, `""`: none. */
	readonly heading: string;
	/** `2026-12-30`; `""`: not looked up yet. */
	readonly date: string;
	readonly text: string;
	/** The paragraph that `text` is a part of, the same object for each part: something private in it keeps all here. */
	readonly whole: Paragraph;
	/** Of a session: the message that it is a part of. */
	readonly message?: Message;
	/** Whether the document stands with these words in the branch at the server of the repository. */
	readonly isShared: boolean;
};

/** Reads one kind of source of the repository at `folder`, piece by piece, until `signal` ends it. */
export type Reader = {
	readonly kind: SourceKind;
	readonly read: (folder: string, signal: AbortSignal) => AsyncIterable<Passage>;
};

/** The most characters of a passage. */
const PASSAGE_MAX = 600;

/** The fewest: a shorter one says nothing alone. */
const PASSAGE_MIN = 20;

/** The paragraphs of `text` in pieces, each with the heading above it (`""`: none). */
export function* piecesOf(
	text: string,
): Generator<{ readonly heading: string; readonly text: string; readonly whole: Paragraph }> {
	let heading = "";
	for (const paragraph of text.split(/\r?\n[ \t]*(?:\r?\n[ \t]*)+/)) {
		let text = paragraph.trim();
		for (
			let title = /^#{1,6}[ \t]+([^\n]*)\n?/.exec(text);
			title !== null;
			title = /^#{1,6}[ \t]+([^\n]*)\n?/.exec(text)
		) {
			heading = title[1]!.trim();
			text = text.slice(title[0].length).trim();
		}
		const whole: Paragraph = { text };
		for (let rest = text; rest.length >= PASSAGE_MIN; ) {
			const end = rest.length <= PASSAGE_MAX ? rest.length : endOf(rest);
			yield { heading, text: rest.slice(0, end).trim(), whole };
			rest = rest.slice(end).trim();
		}
	}
}

/** Where the first piece of a long paragraph ends: after a sentence or a line, else after a word. */
function endOf(text: string): number {
	const first = text.slice(0, PASSAGE_MAX);
	const at = Math.max(first.lastIndexOf(". ") + 1, first.lastIndexOf("\n"));
	if (at > PASSAGE_MAX / 3) return at;
	const space = first.lastIndexOf(" ");
	return space > 0 ? space : PASSAGE_MAX;
}
