// The steps of a first prompt: words from the ticket, the search on this computer, the writing, and the check. The model
// gets only the ticket and the passages that the search let through.

import type { Context } from "@earendil-works/pi-roam/v1";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { repositoryAt } from "./documents.ts";
import { checkedPrompt, dataFor, flat, wordsIn, wordsMessage } from "./first-prompt.ts";
import type { FirstPromptNow, FirstPromptText } from "./own-first-prompt.ts";
import type { PromptEnd, Read } from "./prompt-run.ts";
import { promptFor } from "./prompts.ts";
import { type Found, search } from "./search.ts";

/** How long the search may take. */
const SEARCH_MS = 3 * 60_000;

/** What a first prompt is written from. */
export type From = {
	/** The ticket as text, without the first prompt that it has. */
	readonly ticket: string;
	readonly passages: readonly Found[];
	/** `null`: no repository was searched. */
	readonly searched: { words: string[]; found: number; held: number } | null;
};

/** Asks a model: `runPrompt` with all but these. */
export type AskModel = <T>(
	model: ModelChoice,
	message: string,
	read: (said: string) => Read<T>,
	ctx: Context,
) => Promise<PromptEnd<T>>;

/** Why a search or a writing brought nothing. */
export type LookFailed = Extract<FirstPromptNow, { kind: "failed" }>;

/** What it does now. */
export type LookStep = Omit<Extract<FirstPromptNow, { kind: "working" }>, "kind">;

/** What a search brought. */
export type Looked = { readonly kind: "found"; readonly from: From };

/** Looks in the repository at `folder` for what is known about `ticket`. `tell` hears each step. */
export async function lookFor(
	ticket: string,
	folder: string,
	light: ModelChoice,
	ask: AskModel,
	tell: (now: LookStep) => void,
	ctx: Context,
): Promise<Looked | LookFailed> {
	tell({ step: "words", words: [], searched: null });
	const asked = await ask(light, wordsMessage(ticket), wordsIn, ctx);
	if (asked.kind === "failed") return asked;
	const words = [...asked.value];
	const limit = AbortSignal.timeout(SEARCH_MS);
	const signal = ctx.abortSignal === undefined ? limit : AbortSignal.any([limit, ctx.abortSignal]);
	try {
		const top = await repositoryAt(folder, signal);
		if (top === undefined) return { kind: "failed", why: "no-repository" };
		const { found, held } = await search(top, words, (step) => tell({ step, words, searched: null }), signal);
		return { kind: "found", from: { ticket, passages: found, searched: { words, found: found.length, held } } };
	} catch (error) {
		if (limit.aborted) return { kind: "failed", why: "late" };
		throw error;
	}
}

/** Writes the prompt from `from`, and checks it. */
export async function writeFrom(
	from: From,
	strong: ModelChoice,
	ask: AskModel,
	tell: (now: LookStep) => void,
	ctx: Context,
): Promise<{ readonly kind: "done"; readonly value: FirstPromptText } | LookFailed> {
	const { ticket, passages, searched } = from;
	tell({ step: "writes", words: searched?.words ?? [], searched });
	const message = promptFor("sharpen", dataFor(ticket, passages));
	return ask(strong, message, (said) => checkedPrompt(said, ticket, passages), ctx);
}

/** `from` without the passages `ids`, and without each other passage that has one of the words `quotes`. */
export function without(from: From, ids: readonly string[], quotes: readonly string[]): From {
	const passages = from.passages.filter(
		({ id, text }) => !ids.includes(id) && !quotes.some((quote) => flat(text).includes(quote)),
	);
	return { ...from, passages };
}
