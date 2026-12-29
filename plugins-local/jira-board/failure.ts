// A failure of this plugin: its reason as the page words it, and the few words of Jira behind it. This is the one place
// where such a text is made, so it is here that keys and emails are cut out of it.

import type { Trouble, Why } from "./own.ts";

/** The most characters of Jira's words. */
const DETAIL_MAX = 300;

/** Something that can't be read or done. `detail` holds no key and no email: it goes to the page. */
export class Failure extends Error {
	readonly why: Why;
	readonly detail: string;
	/** How long Jira asks to wait before the next request, 0 when it does not say. */
	readonly waitMs: number;

	constructor(why: Why, detail = "", waitMs = 0) {
		super(`jira-board: ${why}`);
		this.why = why;
		this.waitMs = waitMs;
		const clean = withoutSecrets(detail);
		this.detail = clean.length > DETAIL_MAX ? `${clean.slice(0, DETAIL_MAX)}…` : clean;
	}

	get trouble(): Trouble {
		return { why: this.why, detail: this.detail };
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
 * The credentials that this plugin never saw: the value of an `Authorization` header, a token of Atlassian, and any
 * email. Each part has a limit, so a long text costs no more than its length.
 */
const CREDENTIALS =
	/(?<=\b(?:basic|bearer)\s{1,8})[\w.~+/=-]{16,}|\bAT[A-Z]TT3[\w=-]+|[^\s"'<>()[\]{}:;,=/\\|@]{1,64}(?:@|%40)[^\s"'<>()[\]{}:;,=/\\|@]{1,255}/gi;

function withoutSecrets(text: string): string {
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
