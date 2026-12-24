// The names and paths of files that come from a browser: what a name may contain, and how a path is typed so that a
// shell reads it as one word and runs nothing.

/** The longest name, in bytes: a file system takes 255, and hc can add a suffix. */
const NAME_MAX = 200;

/** Everything but letters, digits, the space and a few signs that mean nothing to a shell inside quotes. */
const OTHER = /[^\p{L}\p{M}\p{N} ._+=@%,()-]/gu;

/**
 * `name` as the file is stored: no path, quote, control or line end, no dash at its start (an option), its ending kept.
 * A name that it gave comes out as it is.
 */
export function safeName(name: string): string {
	const base = name
		.slice(name.lastIndexOf("/") + 1)
		.toWellFormed()
		.replace(OTHER, "_")
		.trim()
		.replace(/^-/, "_");
	if (/^\.*$/.test(base)) return "file";
	const dot = base.lastIndexOf(".");
	const ending = dot > 0 && base.length - dot <= 16 ? base.slice(dot) : "";
	const safe = `${cut(base.slice(0, base.length - ending.length), NAME_MAX - bytes(ending)).trimEnd()}${ending}`;
	// The cut can leave dots only, or another ending.
	return safe === name ? safe : safeName(safe);
}

/** The start of `text` in at most `max` bytes, in whole characters. */
function cut(text: string, max: number): string {
	let kept = "";
	let left = max;
	for (const character of text) {
		left -= bytes(character);
		if (left < 0) break;
		kept += character;
	}
	return kept;
}

function bytes(text: string): number {
	return new TextEncoder().encode(text).length;
}

/**
 * `path` as one word of a POSIX shell. `undefined` for one that is not whole, or has a control character: a line end
 * would run what is typed, and no quote stops that.
 */
export function quotedPath(path: string): string | undefined {
	if (!path.startsWith("/") || /[\p{C}\p{Zl}\p{Zp}]/u.test(path)) return undefined;
	return /^[A-Za-z0-9/._\-+=:@%,]+$/.test(path) ? path : `'${path.replaceAll("'", "'\\''")}'`;
}
