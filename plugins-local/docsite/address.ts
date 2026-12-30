// The page's address as text: the page and the server part write the address of a document in the same way.

import { docsitePlugin } from "./plugin.ts";

/** The page of the documents. */
export const DocsApp = docsitePlugin.app("docs");

/** The name of a repository as one segment: the server of the Pi refuses an address with an escaped `/` in it. */
export const segmentOf = (name: string) => name.replaceAll("%", "%25").replaceAll("/", "%2F");

/** The name that `segment` stands for. */
export const nameOf = (segment: string) => segment.replaceAll("%2F", "/").replaceAll("%25", "%");

/** The pieces of the address of the document at `path` of `repository`. */
export const documentSegments = (repository: string, path: string): readonly string[] => [
	"~doc",
	segmentOf(repository),
	...path.split("/"),
];

/** The same as an address in this Pi, from its `/` on: `homePath` is for a page only. */
export function documentAddress(repository: string, path: string): string {
	return `/-/${documentSegments(repository, path).map(encodeURIComponent).join("/")}?app=${DocsApp}`;
}
