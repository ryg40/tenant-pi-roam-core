// One file: its text with line numbers and in the colors of its language, a picture, or Markdown as it reads. A line
// of the address is marked and in view.

import { imageLinks, Markdown } from "@earendil-works/elanor-markdown/react";
import { Button, ButtonLink } from "@earendil-works/elanor-react";
import {
	CodeLines,
	codeLanguage,
	FolderIcon,
	type ShownLines,
	useCodeColors,
	useLinkHref,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { memo, type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import styles from "./file-view.module.css";
import type { PartProps } from "./files-view.tsx";
import { Crumbs } from "./folder-view.tsx";
import { useFollowed } from "./hold.ts";
import { messages } from "./messages.ts";
import type { FileRead } from "./own.ts";
import { filesPath } from "./route.ts";
import { Empty, HiddenContent, Shown } from "./states.tsx";

/** The wait between two looks at the open file. */
const EVERY_MS = 5000;

const MARKDOWN = /\.(?:md|markdown|mdown|mkd)$/i;

/** The file at the path of the page. */
export function FileView({ address, folder, held, shown }: PartProps<"file">) {
	const { path, line } = shown;
	const { t } = useMessages(messages);
	const linkHref = useLinkHref();
	// A line is one of the source.
	const [source, setSource] = useState(line !== undefined);
	const reads = MARKDOWN.test(path);
	const content = useFollowed<FileRead>(path, EVERY_MS, (last, ctx) =>
		held.plain.file(
			{ root: folder.root, path, known: last === undefined || last.kind === "hidden" ? "" : last.stamp },
			ctx,
		),
	);
	const read = content.read?.value;
	return (
		<section aria-label={path} className={styles.view} data-hc-files-file={path} data-tenant-card="">
			<header className={styles.head} data-tenant-section="">
				<Crumbs address={address} path={path} root={folder.shown} />
				<span className={styles.size}>
					{read === undefined || read.kind === "hidden" ? "" : t("size", read.size)}
				</span>
				{reads && read?.kind === "text" ? (
					<Button
						data-hc-files-source={source}
						density="compact"
						hierarchy="tertiary"
						onClick={() => setSource(!source)}
					>
						{t(source ? "rendered" : "source")}
					</Button>
				) : null}
				<ButtonLink
					aria-label={t("files")}
					density="compact"
					hierarchy="tertiary"
					href={linkHref(filesPath(address, { kind: "files", path: path.split("/").slice(0, -1).join("/") }))}
					iconStart={<FolderIcon />}
				/>
			</header>
			{/* biome-ignore lint/a11y/noNoninteractiveTabindex: a scroller must take the keyboard */}
			<div className={styles.scroller} data-tenant-body="" tabIndex={0}>
				<Shown followed={content}>
					{(file) => {
						switch (file.kind) {
							case "hidden":
								return <HiddenContent why={file.why} />;
							case "bytes":
								return <Empty title={t(file.large ? "large" : "bytes", t("size", file.size))} />;
							case "picture":
								return <Picture data={file.data} name={path} type={file.type} />;
							case "text":
								if (file.text === "") return <Empty title={t("emptyFile")} />;
								if (reads && !source)
									return (
										<div className={styles.markdown} data-hc-files-markdown="">
											{/* From anyone: raw HTML is text, and a picture is a link, so nothing loads by itself. */}
											<Markdown components={imageLinks} text={file.text} />
										</div>
									);
								return (
									<Text
										hrefOf={(at) => linkHref(filesPath(address, { kind: "file", path, line: at }))}
										language={codeLanguage(path)}
										line={line}
										text={file.text}
									/>
								);
						}
					}}
				</Shown>
			</div>
		</section>
	);
}

/** A picture from its base64 `data`. As the source of an `img`, an SVG runs no script and loads nothing. */
function Picture({ data, type, name }: { readonly data: string; readonly type: string; readonly name: string }) {
	const { t } = useMessages(messages);
	const [failed, setFailed] = useState(false);
	const [url, setUrl] = useState<string>();
	useEffect(() => {
		// The page's policy shows a picture from a blob.
		const made = URL.createObjectURL(new Blob([Uint8Array.from(atob(data), (char) => char.charCodeAt(0))], { type }));
		setUrl(made);
		setFailed(false);
		return () => URL.revokeObjectURL(made);
	}, [data, type]);
	if (failed) return <Empty title={t("badPicture")} />;
	return url === undefined ? null : (
		<img alt={name} className={styles.picture} data-hc-files-picture="" onError={() => setFailed(true)} src={url} />
	);
}

/** A text with its line numbers, each the address of its line. */
const Text = memo(
	function Text({
		text,
		language,
		line: marked,
		hrefOf,
	}: {
		readonly text: string;
		readonly language: string | undefined;
		readonly line: number | undefined;
		readonly hrefOf: (line: number) => string;
	}) {
		const { t } = useMessages(messages);
		const code = text.endsWith("\n") ? text.slice(0, -1) : text;
		const lines = useMemo(() => code.split("\n"), [code]);
		const [shown, setShown] = useState<ShownLines>();
		const colors = useCodeColors(code, language, shown);
		const root = useRef<HTMLDivElement>(null);
		const target = marked === undefined ? undefined : Math.min(marked, lines.length);
		useLayoutEffect(() => {
			if (target !== undefined) root.current?.querySelector("[data-marked]")?.scrollIntoView({ block: "center" });
		}, [target]);
		// biome-ignore lint/correctness/useExhaustiveDependencies: `hrefOf` is new at each render and gives the same addresses.
		const line = useCallback(
			(index: number, content: ReactNode) => (
				<div className={styles.line} data-marked={index + 1 === target ? "" : undefined}>
					<a aria-label={t("lineOf", index + 1)} className={styles.number} href={hrefOf(index + 1)}>
						{index + 1}
					</a>
					<span className={styles.code}>{content}</span>
				</div>
			),
			[target, t],
		);
		return (
			<div className={styles.text} data-hc-files-text="" data-selectable="" ref={root}>
				<CodeLines colors={colors} line={line} lines={lines} onShown={setShown} />
			</div>
		);
	},
	(before, after) => before.text === after.text && before.language === after.language && before.line === after.line,
);
