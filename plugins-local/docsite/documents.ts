// The documents of a repository: README.md, and what is in `docs/`, `apps/*/docs/` and `packages/*/docs/`, in reading
// order. A `sidebar.yaml` in a folder of documents gives its order and its titles.

import { readStart, readWhole } from "./files.ts";
import { type Document, formatOfName } from "./own.ts";
import { type SidebarPage, sidebarPages } from "./sidebar.ts";
import { headingIn } from "./title.ts";

/** A folder of documents at the start of a path, with the `/` behind it. */
const FOLDER = /^(?:docs|(?:apps|packages)\/[^/]+\/docs)\//;

const README = /^readme\.(?:md|markdown)$/i;

/** The first document of its folder. */
const LANDING = /^(?:index|readme)\.[a-z]+$/i;

/** How much of a document is read for its title: an HTML file can have its styles before its first heading. */
const START_BYTES = 128 * 1024;

const SIDEBAR_BYTES_MAX = 256 * 1024;

/** How many documents are open at a time. */
const AT_A_TIME = 32;

/** The format of the document at `path`; `undefined`: it is none. No part of a path may be hidden, as `.local` is. */
export function formatOf(path: string): "markdown" | "html" | undefined {
	if (!(README.test(path) || FOLDER.test(path)) || /(?:^|\/)\./.test(path)) return undefined;
	return formatOfName(path);
}

/** The documents among `tracked`, in no order. */
export function documentsIn(tracked: ReadonlySet<string>): readonly string[] {
	return [...tracked].filter((path) => formatOf(path) !== undefined);
}

/** The titles that were read, by path, each with the stamp of its file: a list that is read again opens no file twice. */
export type Titles = ReadonlyMap<string, { readonly stamp: string; readonly title: string }>;

/** The documents of the repository `root` in reading order, and their titles for the next read. */
export async function readDocuments(
	root: string,
	tracked: ReadonlySet<string>,
	last: Titles | undefined,
): Promise<{ readonly documents: readonly Document[]; readonly titles: Titles }> {
	const paths = documentsIn(tracked);
	const titles = new Map<string, { readonly stamp: string; readonly title: string }>();
	for (let at = 0; at < paths.length; at += AT_A_TIME)
		await Promise.all(
			paths.slice(at, at + AT_A_TIME).map(async (path) => {
				const had = last?.get(path);
				// A file that is gone from the disk, or behind a link, is no document.
				const read = await readStart({ root, tracked, path }, START_BYTES, had?.stamp ?? "").catch(() => undefined);
				if (read === undefined) return;
				const { stamp, bytes } = read;
				const heading = bytes && headingIn(bytes.toString("utf8"), formatOf(path) ?? "markdown");
				titles.set(
					path,
					had !== undefined && bytes === undefined ? had : { stamp, title: heading ?? nameOf(path) },
				);
			}),
		);
	const sidebars = new Map<string, readonly SidebarPage[]>();
	for (const path of tracked) {
		if (!FOLDER.test(path) || nameOf(path) !== "sidebar.yaml") continue;
		const read = await readWhole({ root, tracked, path }, SIDEBAR_BYTES_MAX).catch(() => undefined);
		if (read?.bytes !== undefined) sidebars.set(parentOf(path), sidebarPages(read.bytes.toString("utf8")));
	}
	return { documents: inOrder(titles, sidebars), titles };
}

/** The documents of `titles`, folder by folder: the first one, those of the sidebar, the others by name, the subfolders. */
function inOrder(titles: Titles, sidebars: ReadonlyMap<string, readonly SidebarPage[]>): readonly Document[] {
	const folders = new Map<string, { readonly files: string[]; readonly folders: Set<string> }>();
	const folderAt = (path: string) => {
		const found = folders.get(path) ?? { files: [], folders: new Set<string>() };
		folders.set(path, found);
		return found;
	};
	const tops = new Set<string>();
	for (const path of [...titles.keys()].sort(byName)) {
		const top = FOLDER.exec(path)?.[0].slice(0, -1) ?? "";
		tops.add(top);
		folderAt(parentOf(path)).files.push(path);
		for (let folder = parentOf(path); folder !== top; folder = parentOf(folder))
			folderAt(parentOf(folder)).folders.add(folder);
	}
	const documents = new Map<string, Document>();
	const add = (path: string, above: readonly string[], title?: string) => {
		const read = titles.get(path);
		if (read !== undefined && !documents.has(path))
			documents.set(path, { path, title: title ?? read.title, above: [...above] });
	};
	const visit = (folder: string, above: readonly string[]) => {
		const { files, folders: below } = folderAt(folder);
		const named = (sidebars.get(folder) ?? []).map((page) => ({ ...page, path: `${folder}/${page.path}` }));
		const inSidebar = new Set(named.map(({ path }) => path));
		for (const path of files) if (LANDING.test(nameOf(path)) && !inSidebar.has(path)) add(path, above);
		for (const page of named) add(page.path, [...above, ...page.above], page.title);
		for (const path of files) add(path, above);
		for (const each of below) visit(each, [...above, nameOf(each)]);
	};
	for (const top of tops) visit(top, top === "" ? [] : [top]);
	return [...documents.values()];
}

/** The README first, then `docs`, then the apps and the packages; in a folder by name, numbers as numbers. */
function byName(a: string, b: string): number {
	return rankOf(a) - rankOf(b) || a.localeCompare(b, "en", { numeric: true });
}

function rankOf(path: string): number {
	return path.includes("/") ? ["docs/", "apps/", "packages/"].findIndex((start) => path.startsWith(start)) + 1 : 0;
}

function nameOf(path: string): string {
	return path.slice(path.lastIndexOf("/") + 1);
}

function parentOf(path: string): string {
	return path.slice(0, Math.max(0, path.lastIndexOf("/")));
}
