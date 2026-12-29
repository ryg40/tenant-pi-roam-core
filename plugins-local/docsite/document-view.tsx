// One document: Markdown as Pi Roam draws it, or HTML in its frame.

import styles from "./docsite.module.css";
import { type Followed, type HeldDocs, useFollowed } from "./hold.ts";
import { HtmlDocument } from "./html-document.tsx";
import { MarkdownDocument } from "./markdown-document.tsx";
import type { ContentRead, TreeRead } from "./own.ts";
import type { DocumentAt } from "./route.ts";
import { Read } from "./states.tsx";

/** The wait between two looks at the open document. */
const EVERY_MS = 5000;

/** The document at the address of the page. */
export function DocumentView({
	held,
	shown,
	tree,
}: {
	readonly held: HeldDocs;
	readonly shown: DocumentAt;
	readonly tree: Followed<TreeRead>;
}) {
	const { repository, path } = shown;
	const content = useFollowed<ContentRead>(path, EVERY_MS, (last, ctx) =>
		held.plain.document({ repository, path, known: last?.stamp ?? "" }, ctx),
	);
	return (
		<article className={styles.document} data-docsite-shown={path}>
			<Read followed={content}>
				{(read) => {
					if (read.kind === "html") return <HtmlDocument held={held} key={read.stamp} read={read} shown={shown} />;
					// The list says which links lead to a document. Without it a long text would be drawn two times.
					if (tree.read === undefined && tree.problem === undefined) return null;
					return (
						<MarkdownDocument
							documents={tree.read?.documents ?? NONE}
							held={held}
							shown={shown}
							text={read.text}
						/>
					);
				}}
			</Read>
		</article>
	);
}

const NONE: TreeRead["documents"] = [];
