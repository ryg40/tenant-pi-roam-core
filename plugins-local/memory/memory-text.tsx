// The text of a memory. It is untrusted: raw HTML shows as text, a link goes only to a web or mail address or to
// another memory, and a picture is a link to it, so nothing of another site loads by itself.

import type { UrlTransform } from "@earendil-works/elanor-markdown/core";
import {
	imageLinks,
	Markdown,
	type MarkdownLinkProps,
	markdownComponents,
} from "@earendil-works/elanor-markdown/react";
import { Link } from "@earendil-works/elanor-react";
import { useLinkHref } from "@earendil-works/pi-roam/v1/web";
import { useCallback } from "react";
import { pathTo } from "./hold.ts";
import { linkedPath } from "./path.ts";

/** The Markdown `text` of the memory at `uri`. */
export function MemoryText({ text, uri }: { readonly text: string; readonly uri: string }) {
	const linkHref = useLinkHref();
	const urlTransform = useCallback<UrlTransform>(
		(url, kind, address) => {
			const path = kind === "link" ? linkedPath(url, uri) : undefined;
			return path === undefined ? address : linkHref(pathTo({ kind: "memory", path }));
		},
		[linkHref, uri],
	);
	return <Markdown breaks components={COMPONENTS} text={text} urlTransform={urlTransform} />;
}

/** A link to another memory opens in this page; Elanor's own link, for every other address, in a new tab. */
function MemoryLink(props: MarkdownLinkProps) {
	const { target, title, children } = props;
	// Only `urlTransform` above gives an address on Pi's own site.
	if (target.kind === "local" || !target.href.startsWith("/")) return <markdownComponents.link {...props} />;
	return (
		<Link href={target.href} title={title ?? undefined}>
			{children}
		</Link>
	);
}

const COMPONENTS = { ...imageLinks, link: MemoryLink };
