// A Markdown document with its headings as contents. Its text comes from a repository, so it is not trusted: a script in
// it never runs, a link leads to another document or to another site, and nothing of another site loads by itself.

import { githubTags, type UrlTransform } from "@earendil-works/elanor-markdown/core";
import {
	imageLinks,
	Markdown,
	type MarkdownComponents,
	type MarkdownImageProps,
	type MarkdownLinkProps,
	markdownComponents,
} from "@earendil-works/elanor-markdown/react";
import { Link } from "@earendil-works/elanor-react";
import { useAction, useLinkHref, useMessages } from "@earendil-works/pi-roam/v1/web";
import { memo, useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react";
import styles from "./docsite.module.css";
import type { HeldDocs } from "./hold.ts";
import { documentAt, namesOf, targetOf } from "./links.ts";
import { messages } from "./messages.ts";
import type { Document } from "./own.ts";
import { type DocumentAt, pathTo } from "./route.ts";
import { withoutFrontMatter } from "./title.ts";

/** One heading of the document as it is on the page. */
type Shown = { readonly name: string; readonly text: string; readonly level: number; readonly element: Element };

/** The deepest heading that the contents name. */
const CONTENTS_LEVEL = 3;

/** The Markdown `text` of the document `shown`; `documents`: those that a link can lead to. */
export function MarkdownDocument({
	held,
	shown,
	text,
	documents,
}: {
	readonly held: HeldDocs;
	readonly shown: DocumentAt;
	readonly text: string;
	readonly documents: readonly Document[];
}) {
	const { repository, path, heading } = shown;
	const linkHref = useLinkHref();
	const body = useRef<HTMLDivElement>(null);
	const [headings, setHeadings] = useState<readonly Shown[]>([]);
	const hrefOf = useCallback(
		(name: string) => linkHref(pathTo({ kind: "document", repository, path, heading: name })),
		[linkHref, repository, path],
	);
	// biome-ignore lint/correctness/useExhaustiveDependencies: another text has other headings.
	useLayoutEffect(() => {
		const elements = [...(body.current?.querySelectorAll("h1, h2, h3, h4, h5, h6") ?? [])];
		const names = namesOf(elements.map(({ textContent }) => textContent));
		setHeadings(
			elements.map((element, at) => ({
				name: names[at] ?? "",
				text: element.textContent,
				level: Number(element.localName.slice(1)),
				element,
			})),
		);
	}, [text]);
	const goTo = useEffectEvent((name: string) => {
		headings.find((each) => each.name === name.toLowerCase())?.element.scrollIntoView({ block: "start" });
	});
	const drawn = headings.length > 0;
	useEffect(() => {
		if (drawn && heading !== null) goTo(heading);
	}, [heading, drawn]);
	return (
		<div className={styles.reading}>
			<Contents headings={headings} hrefOf={hrefOf} />
			{/* A press on a link to the heading that the address names already changes no address, and still goes there. */}
			{/* biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: the links in it take the keys. */}
			<div
				className={styles.text}
				data-docsite-markdown=""
				data-tenant-card=""
				onClick={({ target }) => {
					const href = target instanceof Element ? target.closest("a")?.getAttribute("href") : undefined;
					if (heading !== null && href === hrefOf(heading)) goTo(heading);
				}}
				ref={body}
			>
				<Text documents={documents} held={held} path={path} repository={repository} text={text} />
			</div>
		</div>
	);
}

/** The headings as links: beside the text where there is room, else folded above it. The style sheet shows one of them. */
function Contents({
	headings,
	hrefOf,
}: {
	readonly headings: readonly Shown[];
	readonly hrefOf: (name: string) => string;
}) {
	const { t } = useMessages(messages);
	const named = headings.filter(
		// The title of the document stands above them already. A heading of signs only has no name, so no address.
		({ level, name }, at) => name !== "" && level <= CONTENTS_LEVEL && !(at === 0 && level === 1),
	);
	if (named.length < 2) return null;
	const list = (
		<ul>
			{named.map(({ name, text, level, element }) => (
				<li data-level={level} key={name}>
					<a href={hrefOf(name)} onClick={() => element.scrollIntoView({ block: "start" })}>
						{text}
					</a>
				</li>
			))}
		</ul>
	);
	return (
		<>
			<nav aria-label={t("contents")} className={styles.contentsBeside} data-docsite-contents="beside">
				<strong>{t("contents")}</strong>
				{list}
			</nav>
			<details className={styles.contentsAbove} data-docsite-contents="above" data-tenant-card="">
				<summary>{t("contents")}</summary>
				{list}
			</details>
		</>
	);
}

/** The text, drawn again only when it or what its links lead to changed. */
const Text = memo(function Text({
	held,
	repository,
	path,
	text,
	documents,
}: {
	readonly held: HeldDocs;
	readonly repository: string;
	readonly path: string;
	readonly text: string;
	readonly documents: readonly Document[];
}) {
	const linkHref = useLinkHref();
	const paths = useMemo(() => new Set(documents.map((document) => document.path)), [documents]);
	const urlTransform = useCallback<UrlTransform>(
		(url, kind, address) => {
			const target = targetOf(url, path);
			if (target === undefined) return address;
			if (kind === "image")
				// The Markdown component takes only a path without `..`; `RepositoryPicture` reads the file that it names.
				return target.kind === "file" && target.path !== "" ? `/${encodeURIComponent(target.path)}` : null;
			const to = target.kind === "heading" ? path : documentAt(target.path, paths);
			// A file that is no document: the link stays its text.
			if (to === undefined) return null;
			return linkHref(pathTo({ kind: "document", repository, path: to, heading: target.heading }));
		},
		[linkHref, repository, path, paths],
	);
	const components = useMemo<Partial<MarkdownComponents>>(
		() => ({
			images: imageLinks.images,
			image: (props) =>
				props.src.startsWith("/") ? (
					<RepositoryPicture {...props} held={held} key={props.src} repository={repository} />
				) : (
					<imageLinks.image {...props} />
				),
			link: DocumentLink,
		}),
		[held, repository],
	);
	return (
		<Markdown
			allowedTags={githubTags}
			components={components}
			text={withoutFrontMatter(text)}
			urlTransform={urlTransform}
		/>
	);
});

/** A link to another document opens in this page; Elanor's own link, for every other address, in a new tab. */
function DocumentLink(props: MarkdownLinkProps) {
	const { target, title, children } = props;
	// Only `urlTransform` above gives an address on Pi's own site.
	if (target.kind === "local" || !target.href.startsWith("/")) return <markdownComponents.link {...props} />;
	return (
		<Link href={target.href} title={title ?? undefined}>
			{children}
		</Link>
	);
}

/** A picture of the repository. As the source of an `img`, an SVG runs no script and loads nothing. */
function RepositoryPicture({
	src,
	alt,
	title,
	width,
	height,
	held,
	repository,
}: MarkdownImageProps & { readonly held: HeldDocs; readonly repository: string }) {
	const { overlap } = useAction(held);
	const [url, setUrl] = useState<string>();
	const path = decodeURIComponent(src.slice(1));
	const read = useEffectEvent(() => overlap((ctx) => held.plain.picture({ repository, path }, ctx)));
	// biome-ignore lint/correctness/useExhaustiveDependencies: another path is another picture.
	useEffect(() => {
		let over = false;
		let made: string | undefined;
		void read().then((result) => {
			if (over || result.kind !== "done" || result.value.kind !== "picture") return;
			const { type, data } = result.value;
			// The page's policy shows a picture from a blob.
			made = URL.createObjectURL(new Blob([Uint8Array.from(atob(data), (char) => char.charCodeAt(0))], { type }));
			setUrl(made);
		});
		return () => {
			over = true;
			if (made !== undefined) URL.revokeObjectURL(made);
		};
	}, [repository, path]);
	// Its description, until it is there and when it can't be read.
	if (url === undefined) return <span className={styles.noPicture}>{alt || path}</span>;
	return (
		<img
			alt={alt}
			className={styles.picture}
			data-docsite-picture={path}
			height={height}
			src={url}
			title={title ?? undefined}
			width={width}
		/>
	);
}
