// The documents of a ticket in the part "In the repository" of its panel: each one with its page and its state, and the
// way to a new one. `useDocuments` reads them one time for all pieces of the part.

import { Button } from "@earendil-works/elanor-react";
import { ErrorLine, useAction, useMessages, useSheet } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { DocumentSheet } from "./document-sheet.tsx";
import { FinishDocument } from "./finish-document.tsx";
import {
	type HeldDesk,
	type HeldDocumentDesk,
	type HeldIssueDesk,
	type Reading,
	useDocumentDesk,
	useOnline,
	useReading,
} from "./hold.ts";
import styles from "./jira.module.css";
import type { TicketPlaceProps } from "./jira-board.web.ts";
import { messages } from "./messages.ts";
import type { Link } from "./own.ts";
import type { Documents, TicketDocument } from "./own-documents.ts";
import { MoveByPress, projectOf } from "./steps-view.tsx";
import work from "./ticket-work.module.css";

/** The documents of a ticket as the pieces of the part share them. */
export type TicketDocuments = {
	/** `undefined` until the way to them is here. */
	readonly desk: HeldDocumentDesk | undefined;
	readonly error: string | undefined;
	readonly reading: Reading<Documents>;
	/** `undefined` until they are read; none when there can be none. */
	readonly all: readonly TicketDocument[] | undefined;
};

/** Reads the documents of `ticket`. */
export function useDocuments(ticket: string): TicketDocuments {
	const hold = useDocumentDesk();
	const desk = hold.kind === "ready" ? hold.held : undefined;
	const reading = useReading(desk === undefined ? null : ticket, (_fresh, ctx) => desk!.plain.of({ ticket }, ctx));
	const said = reading.last?.value;
	return {
		desk,
		error: hold.kind === "failed" ? hold.error : reading.error,
		reading,
		all: said === undefined ? undefined : said.kind === "ready" ? said.documents : [],
	};
}

type Props = Pick<TicketPlaceProps, "site" | "ticketKey"> & { readonly documents: TicketDocuments };

/** An entry for each document. */
export function DocumentLines({ documents, site, ticketKey }: Props) {
	const { desk, reading, all = [] } = documents;
	if (desk === undefined) return null;
	return all.map((one) => (
		<DocumentLine desk={desk} key={one.path} of={one} onDone={reading.again} site={site} ticket={ticketKey} />
	));
}

function DocumentLine({
	of,
	desk,
	site,
	ticket,
	onDone,
}: {
	readonly of: TicketDocument;
	readonly desk: HeldDocumentDesk;
	readonly site: string;
	readonly ticket: string;
	readonly onDone: () => void;
}) {
	const { t } = useMessages(messages);
	return (
		<li className={work.thing} data-jira-document={of.path}>
			<a className={styles.issueLink} href={of.address} rel="noreferrer noopener" target="_blank">
				{of.title}
			</a>
			<span className={styles.facts}>
				{t("documentOf", of.repository)}
				{of.isCommitted ? null : <span className={styles.stage}>{t("notCommitted")}</span>}
			</span>
			{of.isCommitted ? null : (
				<FinishDocument desk={desk} first={null} onDone={onDone} path={of.path} site={site} ticket={ticket} />
			)}
		</li>
	);
}

/** Whether the ticket and its documents say the same, and the move of a ticket whose documents are all written. */
export function DocumentState({
	documents: { all = [], desk },
	held,
	hasIssue,
	isDone,
	readAgain,
	site,
	ticketKey,
}: Props & Pick<TicketPlaceProps, "isDone" | "readAgain"> & { readonly held: HeldDesk; readonly hasIssue: boolean }) {
	const { t } = useMessages(messages);
	const again = useAction();
	const hasGaps = all.some((one) => one.hasGaps);
	if (isDone && hasGaps)
		return (
			<p className={styles.differs} data-jira-differs="document">
				{t("documentGaps")}
			</p>
		);
	// With an issue, the issue says whether the work is over.
	if (desk === undefined || isDone || hasGaps || hasIssue || all.length === 0) return null;
	return (
		<MoveByPress
			held={held}
			move={(answers, ctx) => desk.plain.move({ site, ticket: ticketKey, answers }, ctx)}
			onMoved={() => void again.run(readAgain)}
			project={projectOf(ticketKey)}
			ticket={ticketKey}
		/>
	);
}

/** The buttons for a new document and for the ones that are there, with their dialog. */
export function DocumentButtons({
	documents: { desk, reading, all, error },
	issueDesk,
	pairs,
	site,
	ticketKey,
}: Props & { readonly issueDesk: HeldIssueDesk; readonly pairs: readonly Link[] }) {
	const { t } = useMessages(messages);
	const online = useOnline();
	const sheet = useSheet();
	const [isSaved, setSaved] = useState(false);
	if (desk === undefined) return <ErrorLine text={error} />;
	const listed = all === undefined || all.length === 0 ? [null] : all;
	/** Reads again what the dialog perhaps changed. */
	const close = () => {
		sheet.close();
		reading.again();
	};
	return (
		<>
			{listed.map((one) => (
				<Button
					aria-label={one === null ? undefined : t("writeOnWhat", one.title)}
					data-jira-write-document={one?.path ?? ""}
					disabled={!online}
					hierarchy="secondary"
					// The button for the new one becomes the one to write on, and keeps the focus.
					key={one === listed[0] ? "" : one?.path}
					onClick={() => sheet.open(sheetOf(one))}
				>
					{t(one === null ? "writeDocument" : "writeOn")}
				</Button>
			))}
			<ErrorLine text={error} />
			<output className={`${styles.quiet} ${work.news}`} data-jira-document-saved="">
				{isSaved ? t("documentSaved", ticketKey) : null}
			</output>
			{listed.map((one) =>
				sheet.isOpen(sheetOf(one)) ? (
					<DocumentSheet
						desk={desk}
						issueDesk={issueDesk}
						key={one?.path ?? ""}
						of={one}
						onClose={close}
						onSaved={() => {
							setSaved(true);
							close();
						}}
						pairs={pairs}
						reading={reading}
						site={site}
						ticket={ticketKey}
					/>
				) : null,
			)}
		</>
	);
}

const sheetOf = (one: TicketDocument | null) => `document ${one?.path ?? ""}`;
