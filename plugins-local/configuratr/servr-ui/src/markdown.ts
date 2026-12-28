// Stands in for servr's `lib/configuratr/markdown.ts`: uses servr's safe `chat-markdown.js` over Pi Roam's host
// `marked` package (passed to `mountConfiguratr`) so explanations render identically with zero network requests and
// without bundling a second copy of `marked`.

import { markdownHtml } from "servr-web:chat-markdown";
import { getContext } from "svelte";
import { MOUNT, type MountState } from "./page.ts";

export function markdownRenderer() {
	const { marked } = getContext<MountState>(MOUNT);
	return async (text: string): Promise<string | null> => markdownHtml(marked, text);
}

// A link of the guide to one of its own headings (#name) goes to the explanation of that item when the page has one.
export function retarget(root: ParentNode, has: (id: string) => boolean): void {
	for (const link of root.querySelectorAll('a[href^="#"]')) {
		let id: string;
		try {
			id = decodeURIComponent((link.getAttribute("href") ?? "").slice(1));
		} catch {
			continue;
		}
		if (!has(id) && has(`x-${id}`)) link.setAttribute("href", `#x-${id}`);
	}
}
