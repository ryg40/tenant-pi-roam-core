// Takes what can be a secret, a mail address or an account ID out of every text that a program gives. servr leaves out
// keys by their names (`configuratr_page.py`, `blocked` and `scrub`); this looks at the values too.

/** What stands in the place of a text that was taken out. */
export const HIDDEN = "[hidden]";

/** servr's own mark for the login part of an address. */
const SERVR_HIDDEN = "***@";

/** The login part of an address, up to its last `@`. */
const ADDRESS_LOGIN = /(?<=:\/\/)[^\s"'/]+@/g;

/** The other secrets. Each expression reads a text in one pass. */
const SECRETS: readonly RegExp[] = [
	// An account ID: a UUID, and the 12 digits of AWS, alone or in an ARN, also as its console groups them.
	/\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b/gi,
	/(?<!\d)(?:\d{12}|\d{4}-\d{4}-\d{4})(?!\d)/g,
	// The value of a query, or behind a name that says what it is.
	/(?<=[?&][\w.-]{1,40}=)[^&#\s"']+/g,
	/(?<=(?:token|secret|password|passwd|api[-_]?key|authorization)["']?\s?[=:]\s?["']?)(?:(?:Basic|Bearer|Token)\s+)?[^\s"',]{6,}/gi,
	/(?<=\bBearer )[^\s"',]{6,}/gi,
	// The same as an option of a command line, where a space can stand between.
	// `(?=\S)` first: the value starts with no space.
	/(?=\S)(?<=(?<![\w-])--?[\w-]*(?:token|secret|password|passwd|pass|key|auth|authorization|credentials?)(?:\s+|=))(?!--)(?:\\?"[^"]*"|'[^']*'|\\?["']?[^\s"']+)/gi,
	// Tokens by the prefix of who gives them out.
	/\b(?:sk|pk|rk|hf|gh[a-z]|glpat|github_pat|xox[a-z])[-_][\w-]{12,}/g,
	/\b(?:AKIA|AIza|ya29\.|eyJ)[\w.-]{12,}/g,
	// A long run of letters and digits: a key or a hash. The names of models have dots, dashes or colons in them.
	/(?<![a-z\d])(?=[a-z]*\d)(?=\d*[a-z])[a-z\d]{24,}(?![a-z\d])/gi,
	/(?<![\w-])(?=[\w-]*\d)(?=[\w-]*[a-z])(?=[\w-]*[A-Z])[\w-]{40,}/g,
];

/** `text` without what can be a secret. */
export function veiled(text: string): string {
	// The logins first, since a password can look like the start of a mail address.
	const open = withoutMails(withoutLogins(text.replace(ADDRESS_LOGIN, HIDDEN)));
	return SECRETS.reduce((left, secret) => left.replace(secret, HIDDEN), open);
}

/** `name:password@` up to the end. Not `npm:pack@1.2.3` and `git:git@host:repo`. */
const LOGIN = /(?<![\w.+%-])(?!npm:|git:git@)[\w.+%-]+:[^\s"'/]+@$/i;

/**
 * `text` without the logins that have no `://`, each up to the last `@` of its piece. The `@` before the date of a model
 * does not count.
 */
function withoutLogins(text: string): string {
	return text.replace(/[^\s"'/]+/g, (piece) => {
		let at = piece.lastIndexOf("@");
		while (at > 0 && /^\d{8}\b/.test(piece.slice(at + 1, at + 10))) at = piece.lastIndexOf("@", at - 1);
		return at > 0 ? piece.slice(0, at + 1).replace(LOGIN, HIDDEN) + piece.slice(at + 1) : piece;
	});
}

/** The part of a mail address behind its `@`. Not a version (`name@1.2.3`). */
const MAIL_HOST = /(?!\d)[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}\b/iy;

/**
 * `text` without mail addresses, but with `git@host:repo`. It goes from `@` to `@` and reads the name before each one
 * once.
 */
function withoutMails(text: string): string {
	let out = "";
	/** The end of the last address: the next one starts there or later. */
	let done = 0;
	for (let at = text.indexOf("@"); at >= 0; at = text.indexOf("@", at + 1)) {
		let start = at;
		while (start > done && /[\w.+-]/.test(text[start - 1]!)) start -= 1;
		// An address starts at the edge of a word.
		while (start < at && isWord(text[start - 1]) === isWord(text[start])) start += 1;
		if (start === at || /^git$/i.test(text.slice(start, at))) continue;
		MAIL_HOST.lastIndex = at + 1;
		if (!MAIL_HOST.test(text)) continue;
		out += text.slice(done, start) + HIDDEN;
		done = MAIL_HOST.lastIndex;
	}
	return out + text.slice(done);
}

const isWord = (char: string | undefined) => char !== undefined && /\w/.test(char);

/** `value` of a program's JSON with every text veiled, the names of its members too. */
export function veiledAll(value: unknown): unknown {
	if (typeof value === "string") return veiled(value);
	if (typeof value === "number") return hasHidden(veiled(String(value))) ? HIDDEN : value;
	if (Array.isArray(value)) return value.map(veiledAll);
	if (typeof value === "object" && value !== null) {
		return Object.fromEntries(Object.entries(value).map(([name, item]) => [veiled(name), veiledAll(item)]));
	}
	return value;
}

/** Whether something was taken out of `text`: then it can't be written back. */
export function hasHidden(text: string): boolean {
	return text.includes(HIDDEN) || text.includes(SERVR_HIDDEN);
}
