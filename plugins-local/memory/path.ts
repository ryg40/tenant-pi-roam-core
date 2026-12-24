// The path of a memory below its user's space (`viking://~/`), and what it says: `memories/<kind>/…/<name>.md` for the
// user's own memories, `peers/<project>/memories/<kind>/…/<name>.md` for those of a project. The server takes no other
// path, so nothing else of the user's space (sessions, resources, `privacy`) can be read. The checks follow
// `canonicalUri` of tenant-pi's `packages/memory/lib/adapters/openviking.mjs`.

/** What a path says of its memory. */
export type MemoryPlace = {
	/** The project (OpenViking's peer); `""`: the user's own memories. */
	readonly project: string;
	/** The folder below `memories`, such as `events`; `""`: a file beside those folders. */
	readonly kind: string;
	/** The file's name without `.md`. */
	readonly name: string;
};

/** No hidden file, no `.` or `..`, no encoded character, no variable and no privacy reference. */
const SEGMENT = /^(?!\.)[^\\%?#{}\p{Cc}]+$/u;

/** What `path` says; `undefined`: it is not the path of a memory. */
export function placeOf(path: string): MemoryPlace | undefined {
	const parts = path.split("/");
	if (!parts.every((part) => SEGMENT.test(part))) return undefined;
	const project = parts[0] === "peers" && parts[2] === "memories" ? (parts[1] ?? "") : "";
	if (project === "" && parts[0] !== "memories") return undefined;
	const rest = parts.slice(project === "" ? 1 : 3);
	const file = rest.at(-1);
	if (file === undefined || !file.endsWith(".md")) return undefined;
	return { project, kind: rest.length > 1 ? (rest[0] ?? "") : "", name: file.slice(0, -".md".length) };
}

/** The path in `uri`, an address OpenViking gave; `undefined`: not of a memory in a user's space. */
export function pathOfUri(uri: string): string | undefined {
	const path = /^viking:\/\/user\/[^/]+\/(.+)$/.exec(uri)?.[1];
	return path === undefined || placeOf(path) === undefined ? undefined : path;
}

/** Where `link`, written in the memory at `uri`, goes; `undefined`: to no memory of the same user. */
export function linkedPath(link: string, uri: string): string | undefined {
	const [, user] = /^viking:\/\/user\/([^/]+)\//.exec(uri) ?? [];
	if (user === undefined) return undefined;
	const own = link.replace(/^viking:\/\/~\//, `viking://user/${user}/`);
	// The parser of the platform resolves a relative link and its dots.
	const to = URL.parse(own, uri);
	if (to === null || !to.href.startsWith(`viking://user/${user}/`)) return undefined;
	try {
		return pathOfUri(decodeURI(`viking://user${to.pathname}`));
	} catch {
		// A broken escape in the text.
		return undefined;
	}
}

/** The most links that are listed below a memory. */
const LINKS_MAX = 50;

/** The other memories that `text`, the memory at `uri`, names: in links and as bare `viking://` addresses. */
export function linksOf(text: string, uri: string): string[] {
	const found = new Set<string>();
	for (const [, target, bare] of text.matchAll(/\]\(\s*<?([^)\s>]+)|(viking:\/\/[^\s)\]"'`<>{}|]+)/g)) {
		const path = linkedPath(target ?? withoutStops(bare ?? ""), uri);
		if (path !== undefined && path !== pathOfUri(uri)) found.add(path);
		if (found.size === LINKS_MAX) break;
	}
	return [...found];
}

/** `address` without the punctuation that ends it in a sentence. A pattern would take quadratic time on a long run. */
function withoutStops(address: string): string {
	let end = address.length;
	while (end > 0 && ".,;:".includes(address.charAt(end - 1))) end -= 1;
	return address.slice(0, end);
}
