// Takes what can be a secret, a mail address or an account ID out of every text that a program gives. servr leaves out
// keys by their names (`configuratr_page.py`, `blocked` and `scrub`); this looks at the values too.

/** What stands in the place of a text that was taken out. */
export const HIDDEN = "[hidden]";

/** servr's own mark for the login part of an address. */
const SERVR_HIDDEN = "***@";

const SECRETS: readonly RegExp[] = [
	// The login part of an address, up to its last `@`: first, since a password can look like the start of a mail address.
	/(?<=:\/\/)[^\s"'/]+@/g,
	// The same without `://`. Not `npm:pack@1.2.3`, `git:git@host:repo` and a model with its date.
	/(?<![\w.+%-])(?!npm:|git:git@)[\w.+%-]+:[^\s"'/]+@(?!\d{8}\b)/gi,
	// A mail address. Not `git@host:repo`, and not `name@1.2.3`.
	/\b(?!git@)[\w.+-]+@(?!\d)[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}\b/gi,
	// An account ID: a UUID, and the 12 digits of AWS, alone or in an ARN, also as its console groups them.
	/\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b/gi,
	/(?<!\d)(?:\d{12}|\d{4}-\d{4}-\d{4})(?!\d)/g,
	// The value of a query, or behind a name that says what it is.
	/(?<=[?&][\w.-]{1,40}=)[^&#\s"']+/g,
	/(?<=(?:token|secret|password|passwd|api[-_]?key|authorization)["']?\s?[=:]\s?["']?)(?:(?:Basic|Bearer|Token)\s+)?[^\s"',]{6,}/gi,
	/(?<=\bBearer )[^\s"',]{6,}/gi,
	// The same as an option of a command line, where a space can stand between.
	/(?<=(?<![\w-])--?[\w-]*(?:token|secret|password|passwd|pass|key|auth|authorization|credentials?)(?:\s+|=))(?!--)(?:\\?"[^"]*"|'[^']*'|\\?["']?[^\s"']+)/gi,
	// Tokens by the prefix of who gives them out.
	/\b(?:sk|pk|rk|hf|gh[a-z]|glpat|github_pat|xox[a-z])[-_][\w-]{12,}/g,
	/\b(?:AKIA|AIza|ya29\.|eyJ)[\w.-]{12,}/g,
	// A long run of letters and digits: a key or a hash. The names of models have dots, dashes or colons in them.
	/(?<![a-z\d])(?=[a-z]*\d)(?=\d*[a-z])[a-z\d]{24,}(?![a-z\d])/gi,
	/(?<![\w-])(?=[\w-]*\d)(?=[\w-]*[a-z])(?=[\w-]*[A-Z])[\w-]{40,}/g,
];

/** `text` without what can be a secret. */
export function veiled(text: string): string {
	return SECRETS.reduce((left, secret) => left.replace(secret, HIDDEN), text);
}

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
