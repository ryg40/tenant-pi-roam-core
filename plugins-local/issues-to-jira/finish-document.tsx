// What a saved document still lacks, and the press for it: its commit, with the words of Git that refused it, or its link
// in Jira.

import { Button } from "@earendil-works/elanor-react";
import { ErrorLine, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { type HeldDocumentDesk, useOnline } from "./hold.ts";
import styles from "./jira.module.css";
import { messages } from "./messages.ts";
import type { Barred, SavedDocument } from "./own-documents.ts";
import { isLeft } from "./steps-view.tsx";

/** Whether a press did all: the file, its commit and its link. */
export const isFinished = (saved: SavedDocument) => saved.kind === "saved" && !isLeft(saved.link);

/** The press. */
export function FinishDocument({
	desk,
	site,
	ticket,
	path,
	first,
	onDone,
}: {
	readonly desk: HeldDocumentDesk;
	readonly site: string;
	readonly ticket: string;
	readonly path: string;
	/** What the press before came to; `null`: only its commit is known to be missing. */
	readonly first: SavedDocument | null;
	readonly onDone: () => void;
}) {
	const { t } = useMessages(messages);
	const online = useOnline();
	const action = useAction(desk);
	const [said, setSaid] = useState(first);
	const press = async () => {
		const { origin } = window.location;
		const result = await action.run((ctx) => desk.plain.finish({ site, ticket, origin, path }, ctx));
		if (result.kind !== "done") return;
		if (isFinished(result.value)) onDone();
		else setSaid(result.value);
	};
	return (
		<div className={styles.sheet} data-jira-document-lacks={said?.kind ?? ""}>
			{said === null ? null : <Lack of={said} />}
			<div className={styles.bar}>
				<Button
					data-jira-finish-document=""
					disabled={!online || action.pending}
					hierarchy="secondary"
					onClick={() => void press()}
				>
					{t(action.pending ? "works" : said?.kind === "saved" ? "retry" : "commitAgain")}
				</Button>
			</div>
			<ErrorLine text={action.error} />
		</div>
	);
}

function Lack({ of }: { readonly of: SavedDocument }) {
	const { t } = useMessages(messages);
	switch (of.kind) {
		case "uncommitted":
			return (
				<div role="alert">
					<p className={styles.waitLine}>{t("commitRefused")}</p>
					<pre className={styles.preview}>{of.said}</pre>
				</div>
			);
		case "refused":
			return (
				<p className={styles.problem} role="alert">
					{t("documentRefused", of.why)}
				</p>
			);
		case "barred":
			return <BarredBy of={of.by} />;
		case "saved":
			return (
				<p className={styles.waitLine} role="alert">
					{t("documentUnlinked")}{" "}
					{of.link.kind === "failed" ? t("failure", of.link.note.why, of.link.note.detail) : null}
				</p>
			);
	}
}

/** Why no document may go into the repository for operations, and what a person can do. */
export function BarredBy({ of }: { readonly of: Barred }) {
	const { t } = useMessages(messages);
	return (
		<p className={styles.problem} data-jira-document-barred={of.kind} role="alert">
			{of.kind === "unproved"
				? t("documentUnproved", of.remote, t("failure", of.note.why, of.note.detail))
				: t(of.kind === "public" ? "documentPublic" : "documentElsewhere", of.remote)}
		</p>
	);
}
