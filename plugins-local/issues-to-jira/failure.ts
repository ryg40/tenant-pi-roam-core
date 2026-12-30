// A refusal of this plugin: its reason as the page words it, and the few words of the other program behind it. This is
// the one place where such a text is made, so it is here that keys and emails are cut out of it.

import { invalid } from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import type { IssueWhy, Why } from "./own.ts";

/** The most characters of the other side's words. */
const DETAIL_MAX = 500;

/** Something that can't be read or done. `detail` holds no key and no email: it goes to the page and is stored. */
export class Failure extends Error {
	readonly why: Why;
	readonly detail: string;

	constructor(why: Why, detail = "") {
		super(`issues-to-jira: ${why}`);
		this.why = why;
		const clean = withoutSecrets(detail);
		this.detail = clean.length > DETAIL_MAX ? `${clean.slice(0, DETAIL_MAX)}…` : clean;
	}
}

/** What must not stand in a text, in each form in which another program can repeat it. */
const secrets = new Set<string>();

/** Cuts `secret` out of the texts of all later failures: a key, or the email or the header that goes with one. */
export function keepSecret(secret: string): void {
	const base64 = Buffer.from(secret).toString("base64").replace(/=+$/, "");
	for (const form of [secret, encodeURIComponent(secret), secret.replaceAll("/", "\\/"), base64]) secrets.add(form);
}

/**
 * The credentials that this plugin never saw: the value of an `Authorization` header, a
 * token of Atlassian, and any email. A short word after `basic` or `bearer` is a word of the sentence. Each part has a
 * limit, so a long text costs no more than its length.
 */
const CREDENTIALS =
	/(?<=\b(?:basic|bearer)\s{1,8})[\w.~+/=-]{16,}|\bAT[A-Z]TT3[\w=-]+|[^\s"'<>()[\]{}:;,=/\\|@]{1,64}(?:@|%40)[^\s"'<>()[\]{}:;,=/\\|@]{1,255}/gi;

/** `text` of another program without the keys and the emails in it. */
export function withoutSecrets(text: string): string {
	let clean = text;
	// The longest first: one can be a part of another.
	for (const secret of [...secrets].sort((a, b) => b.length - a.length))
		clean = clean.replace(new RegExp(secret.replace(/[\\^$.*+?()[\]{}|/-]/g, "\\$&"), "gi"), "…");
	return clean.replace(CREDENTIALS, "…").replace(/[\w+/-]{16,}/g, (word) => (isPair(word) ? "…" : word));
}

/** Whether `word` is a name with its key in Base64, as an `Authorization` header has them. */
function isPair(word: string): boolean {
	const pair = Buffer.from(word, "base64").toString("latin1");
	return /^[\x21-\x7e]+$/.test(pair) && pair.slice(1, -1).includes(":");
}

/** The refusal as the page shows it. */
export function refusal(why: IssueWhy, detail = ""): Error {
	return invalid("args", `issues-to-jira: ${why}`, { message: messages.message("failure", why, detail) });
}

/** What `work` answers; its `Failure` becomes the refusal that the page shows. */
export async function answered<T>(work: Promise<T>): Promise<T> {
	try {
		return await work;
	} catch (error) {
		throw error instanceof Failure ? refusal(error.why, error.detail) : error;
	}
}
