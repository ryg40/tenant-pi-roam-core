// The file `sidebar.yaml` of a folder of documents: their reading order with titles, in sections and groups. It is read
// line by line in the one form that these files have, so the plugin needs no YAML package:
//
//   - section: Learn
//     pages:
//       - title: Overview
//         path: learn/index.md
//       - title: A group
//         pages:
//           - title: Install
//             path: learn/install.md
//
// A line in another form is left out. Its document then stands among those that the file does not name.

/** One page of the file. `path` is from the folder of the file on; `above`: its section and its group. */
export type SidebarPage = { readonly path: string; readonly title: string; readonly above: readonly string[] };

type Item = { readonly indent: number; readonly name: string; page: boolean };

/** The pages that `text` names, in its order. */
export function sidebarPages(text: string): readonly SidebarPage[] {
	const pages: SidebarPage[] = [];
	let open: Item[] = [];
	for (const line of text.split(/\r?\n/)) {
		const [, blank = "", named] = /^(\s*)- (?:section|title):\s+(\S.*)$/.exec(line) ?? [];
		if (named !== undefined) {
			open = open.filter(({ indent }) => indent < blank.length);
			open.push({ indent: blank.length, name: plain(named), page: false });
			continue;
		}
		const path = /^\s+path:\s+(\S.*)$/.exec(line)?.[1];
		const own = open.at(-1);
		if (path === undefined || own === undefined) continue;
		own.page = true;
		const above = open.filter(({ page }) => !page).map(({ name }) => name);
		pages.push({ path: plain(path).replace(/^\.\//, ""), title: own.name, above });
	}
	return pages;
}

/** A value without its quotes. */
function plain(value: string): string {
	const text = value.trim();
	return /^(["']).*\1$/.test(text) ? text.slice(1, -1) : text;
}
