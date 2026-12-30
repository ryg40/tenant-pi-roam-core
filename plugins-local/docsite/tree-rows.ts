// The rows of the tree: the documents in reading order, each below the folders, sections and groups that it stands in.

import type { Document } from "./own.ts";

/** A document with the repository that holds it: the one of the tree, or the one for operations. */
export type Listed = Document & { readonly repository: string };

/** One row. `key` names a folder among those of its repository. */
export type TreeRow =
	| {
			readonly kind: "folder";
			readonly key: string;
			readonly name: string;
			readonly depth: number;
			readonly count: number;
			readonly open: boolean;
	  }
	| { readonly kind: "document"; readonly document: Listed; readonly depth: number };

/** What the reader opened and closed, by the key of the folder. */
export type Folds = Readonly<Record<string, boolean>>;

/** Up to so many documents, every folder is open at first; with more, only the outermost ones. */
const ALL_OPEN = 40;

/** The rows that show. */
export function treeRows(documents: readonly Listed[], folds: Folds): readonly TreeRow[] {
	const counts = new Map<string, number>();
	const keysOf = ({ above }: Document) => above.map((_name, depth) => above.slice(0, depth + 1).join("\n"));
	for (const document of documents) for (const key of keysOf(document)) counts.set(key, (counts.get(key) ?? 0) + 1);
	const rows: TreeRow[] = [];
	let last: readonly string[] = [];
	for (const document of documents) {
		const keys = keysOf(document);
		let hidden = false;
		for (const [depth, key] of keys.entries()) {
			const open = folds[key] ?? (depth === 0 || documents.length <= ALL_OPEN);
			if (!hidden && last[depth] !== key)
				rows.push({
					kind: "folder",
					key,
					name: document.above[depth] ?? "",
					depth,
					count: counts.get(key) ?? 0,
					open,
				});
			hidden ||= !open;
		}
		if (!hidden) rows.push({ kind: "document", document, depth: keys.length });
		last = keys;
	}
	return rows;
}

/** The documents whose path or title has each word of `query`. */
export function found(documents: readonly Listed[], query: string): readonly Listed[] {
	const words = query.toLowerCase().split(/\s+/).filter(Boolean);
	return documents.filter(({ path, title }) => {
		const text = `${title}\n${path}`.toLowerCase();
		return words.every((word) => text.includes(word));
	});
}
