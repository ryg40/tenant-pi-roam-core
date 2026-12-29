// Where a link or a picture in a Markdown document leads, and the names of its headings in an address.

/** What an address in a document names: a file of the repository (`""`: its root), or a heading of the same document. */
export type Target =
	| { readonly kind: "file"; readonly path: string; readonly heading: string | null }
	| { readonly kind: "heading"; readonly heading: string };

/** What `url` in the document `from` names; `undefined`: another site, or a place outside of the repository. */
export function targetOf(url: string, from: string): Target | undefined {
	if (/^[a-z][a-z0-9+.-]*:/i.test(url) || url.startsWith("//")) return undefined;
	const [, place = "", fragment = ""] = /^([^?#]*)(?:\?[^#]*)?(?:#(.*))?$/s.exec(url) ?? [];
	const heading = decoded(fragment) || null;
	if (place === "") return heading === null ? undefined : { kind: "heading", heading };
	const written = decoded(place);
	if (written === undefined) return undefined;
	// A path that starts with `/` is one from the root of the repository, as on the sites that show repositories.
	const parts = written.startsWith("/") ? [] : from.split("/").slice(0, -1);
	for (const part of written.split("/")) {
		if (part === "" || part === ".") continue;
		if (part !== "..") parts.push(part);
		else if (parts.pop() === undefined) return undefined;
	}
	return { kind: "file", path: parts.join("/"), heading };
}

/** The document among `paths` that a link to `path` opens: that file, or the first document of that folder. */
export function documentAt(path: string, paths: ReadonlySet<string>): string | undefined {
	const folder = path === "" ? "" : `${path}/`;
	return [path, `${folder}README.md`, `${folder}index.md`, `${folder}index.html`].find((each) => paths.has(each));
}

function decoded(text: string): string | undefined {
	try {
		return decodeURIComponent(text);
	} catch {
		return undefined;
	}
}

/** The names of `headings` in an address, as the sites that show repositories make them: a link to one works here too. */
export function namesOf(headings: readonly string[]): readonly string[] {
	/** The names that are taken, each with the last number that was tried behind it. */
	const taken = new Map<string, number>();
	return headings.map((heading) => {
		const name = heading
			.trim()
			.toLowerCase()
			.replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, "")
			.replace(/ /g, "-");
		let count = taken.get(name) ?? 0;
		let own = name;
		while (taken.has(own)) own = `${name}-${++count}`;
		taken.set(own, 0);
		taken.set(name, count);
		return own;
	});
}
