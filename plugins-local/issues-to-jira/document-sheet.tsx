// The dialog that writes the document of a ticket: one press saves one file, commits it and links it in Jira. When there
// can be no document yet, it says what is missing and how to make it.

import { Button, Input, TextArea } from "@earendil-works/elanor-react";
import { ErrorLine, useAction, useMessages, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { Choice } from "./choice.tsx";
import { fileNameOf, type Hints, newText, PARTS, withHints } from "./document-text.ts";
import { BarredBy, FinishDocument, isFinished } from "./finish-document.tsx";
import { Frame } from "./frame.tsx";
import {
	EnteringDocument,
	type HeldDocumentDesk,
	type HeldIssueDesk,
	NO_DOCUMENT_ENTERED,
	PLUGINS,
	type Reading,
	useOnline,
	useReading,
} from "./hold.ts";
import styles from "./jira.module.css";
import { messages } from "./messages.ts";
import type { Link } from "./own.ts";
import {
	DOCUMENT_TEXT_MAX,
	DOCUMENT_TITLE_MAX,
	type Documents,
	type SavedDocument,
	type TicketDocument,
} from "./own-documents.ts";
import { isAt, proposalOf, shortOf } from "./proposal.ts";
import { projectOf } from "./steps-view.tsx";

type SheetProps = {
	readonly desk: HeldDocumentDesk;
	readonly issueDesk: HeldIssueDesk;
	readonly site: string;
	readonly ticket: string;
	/** The document to write on, `null` for a new one. */
	readonly of: TicketDocument | null;
	readonly reading: Reading<Documents>;
	/** The pairs of all tickets: they say where most work of a project belongs. */
	readonly pairs: readonly Link[];
	readonly onClose: () => void;
	/** The document is there, Git has it, and Jira has its link. */
	readonly onSaved: () => void;
};

type Ready = Extract<Documents, { kind: "ready" }>;

/** The dialog. */
export function DocumentSheet(props: SheetProps) {
	const { desk, site, ticket, of, reading, onClose, onSaved } = props;
	const { t } = useMessages(messages);
	/** What the press left to do. The part behind the dialog reads again only when this closes: it would take it away. */
	const [saved, setSaved] = useState<SavedDocument | null>(null);
	const title = of === null ? t("becomesDocument", ticket) : t("writeOnWhat", ticket);
	const said = reading.last?.value;
	if (saved?.kind === "saved" || saved?.kind === "uncommitted")
		return (
			<Frame data="to-document" onClose={onClose} title={title}>
				<FinishDocument {...{ desk, site, ticket }} first={saved} onDone={onSaved} path={saved.path} />
			</Frame>
		);
	if (said?.kind === "ready" && (of !== null || said.documents.length === 0))
		return (
			<DocumentForm
				{...props}
				heading={title}
				onForget={() => setSaved(null)}
				onPressed={(value) => (isFinished(value) ? onSaved() : setSaved(value))}
				places={said}
				said={saved}
			/>
		);
	return (
		<Frame data="to-document" onClose={onClose} title={title}>
			<div className={styles.sheet} data-jira-document-state={said?.kind ?? "reading"}>
				{said !== undefined ? <Missing said={said} /> : reading.error === undefined ? <p>{t("reading")}</p> : null}
				<ErrorLine text={reading.error} />
				{said?.kind === "ready" ? null : (
					<div className={styles.bar}>
						<Button data-jira-retry="" disabled={reading.pending} hierarchy="secondary" onClick={reading.again}>
							{t("refresh")}
						</Button>
					</div>
				)}
			</div>
		</Frame>
	);
}

/** Why there can be no new document, and how to change that. */
function Missing({ said }: { readonly said: Documents }) {
	const { t } = useMessages(messages);
	switch (said.kind) {
		case "ready":
			return <p>{t("hasDocument")}</p>;
		case "off":
			return (
				<p>
					{t("documentsOff")}{" "}
					<a className={styles.issueLink} href={PLUGINS}>
						{t("plugins")}
					</a>
				</p>
			);
		case "unusable":
			return (
				<>
					<p>{t("documentsUnusable", said.name)}</p>
					<pre className={styles.preview}>{said.said}</pre>
				</>
			);
		case "not-set":
		case "not-listed": {
			const name = said.kind === "not-listed" ? said.named : EXAMPLE;
			return (
				<>
					<p>{said.kind === "not-listed" ? t("documentsNotListed", name) : t("documentsNeed")}</p>
					<ol>
						<li>{t("documentsMake", name)}</li>
						<li>{t("documentsName", name)}</li>
					</ol>
				</>
			);
		}
	}
}

/** A name for the repository that a person has to make. */
const EXAMPLE = "ops-docs";

/** The value of the choice for no repository: a name of one never begins with a space. */
const NONE = " none";

function DocumentForm({
	desk,
	issueDesk,
	site,
	ticket,
	of,
	places,
	pairs,
	reading,
	heading,
	said,
	onClose,
	onForget,
	onPressed,
}: SheetProps & {
	readonly places: Ready;
	readonly heading: string;
	/** What the last press came to, when it saved nothing. */
	readonly said: SavedDocument | null;
	/** The person goes on after a press that saved nothing. */
	readonly onForget: () => void;
	readonly onPressed: (saved: SavedDocument) => void;
}) {
	const { t } = useMessages(messages);
	const online = useOnline();
	const action = useAction(desk);
	const path = of?.path ?? null;
	const [entering, setEntering] = usePageSlot(EnteringDocument, `${site}\n${ticket}\n${path ?? ""}`);
	const opened = useReading(`${ticket}\n${path}`, (_fresh, ctx) => desk.plain.open({ ticket, path }, ctx));
	const read = useReading(path === null ? `${site}\n${ticket}` : null, (_fresh, ctx) =>
		issueDesk.plain.words({ site, ticket }, ctx),
	);
	const words = read.last?.value;
	const begun = opened.last?.value;
	const file = begun?.file ?? null;
	const hints = Object.fromEntries(PARTS.map((part) => [part, t("hint", part)])) as Hints;
	const enter = (change: Partial<EnteringDocument>) =>
		setEntering((now) => ({ ...now, version: now.version ?? file?.version ?? null, ...change }));

	const names = places.repositories.map(({ name }) => name);
	const byName = new Map(names.map((name) => [shortOf(name), name]));
	const ofProject = pairs
		.filter((pair) => projectOf(pair.ticket) === projectOf(ticket) && isAt(site, pair))
		.map((pair) => ({ ...pair, repository: byName.get(shortOf(pair.repository)) ?? pair.repository }));
	const proposal = words === undefined ? undefined : proposalOf(words, names, ofProject);
	const wanted = entering.repository ?? proposal?.repository ?? "";
	const chosen = of !== null ? (of.repository ?? NONE) : wanted === NONE || names.includes(wanted) ? wanted : "";
	const folder =
		chosen === NONE ? places.noRepository : places.repositories.find((one) => one.name === chosen)?.folder;

	const title = entering.title ?? (path === null ? words?.title : file?.title) ?? null;
	const text =
		entering.text ??
		(path === null
			? words === undefined
				? undefined
				: newText(words.text, hints)
			: file === null
				? undefined
				: withHints(file.text, hints));
	const isTitled = path === null || file?.title !== null;
	const isReady = begun?.barred === null && text !== undefined && chosen !== "" && (!isTitled || !!title?.trim());
	const failed = opened.error ?? read.error;

	const save = async () => {
		const { origin } = window.location;
		const version = entering.version ?? file?.version ?? "";
		const to =
			path === null
				? ({ kind: "new", repository: chosen === NONE ? null : chosen } as const)
				: ({ kind: "file", path, version } as const);
		const result = await action.run((ctx) =>
			desk.plain.save({ site, ticket, origin, title: isTitled ? title : null, text: text ?? "", to }, ctx),
		);
		if (result.kind !== "done") return;
		const { kind } = result.value;
		if (kind === "saved" || kind === "uncommitted") setEntering(NO_DOCUMENT_ENTERED);
		onPressed(result.value);
	};
	const readAgain = () => {
		// A new one has nothing to read: the ticket has a document now, and what was entered stays for a copy.
		if (path !== null) setEntering(NO_DOCUMENT_ENTERED);
		onForget();
		opened.again();
		reading.again();
	};
	return (
		<Frame
			actions={
				<Button
					data-jira-save-document=""
					disabled={!online || action.pending || !isReady}
					onClick={() => void save()}
				>
					{t(action.pending ? "works" : "saveDocument")}
				</Button>
			}
			data="to-document"
			onClose={onClose}
			title={heading}
		>
			<div className={styles.sheet} data-jira-document-state="form">
				{text === undefined || begun === undefined ? (
					failed === undefined ? (
						<p className={styles.quiet}>{t("reading")}</p>
					) : (
						<p className={styles.problem} role="alert">
							{failed}{" "}
							<Button
								data-jira-retry=""
								hierarchy="secondary"
								onClick={() => {
									for (const one of [opened, read]) if (one.error !== undefined) one.again();
								}}
							>
								{t("retry")}
							</Button>
						</p>
					)
				) : (
					<>
						{begun.barred === null ? null : <BarredBy of={begun.barred} />}
						<div className={styles.field}>
							<span className={styles.editorLabel}>{t("belongsTo")}</span>
							{of === null ? (
								<Choice
									data="document-repository"
									isOff={action.pending}
									items={[
										{ value: "", label: t("chooseDocument"), isOff: true },
										{ value: NONE, label: t("toNone") },
										...names.map((name) => ({ value: name, label: name })),
									]}
									label={t("belongsTo")}
									onPick={(repository) => enter({ repository })}
									value={chosen}
								/>
							) : (
								<span>{of.repository ?? t("toNone")}</span>
							)}
							{of !== null || entering.repository !== null || words === undefined ? null : (
								<p className={styles.quiet} data-jira-proposed="">
									{proposal === undefined
										? t("notProposed")
										: t("proposed", proposal, shortOf(proposal.repository), projectOf(ticket))}
								</p>
							)}
						</div>
						{isTitled ? (
							<div className={styles.field}>
								<span className={styles.editorLabel}>{t("documentTitle")}</span>
								<Input
									aria-label={t("documentTitle")}
									autoComplete="off"
									data-jira-document-title=""
									disabled={action.pending}
									maxLength={DOCUMENT_TITLE_MAX}
									onValueChange={(next) => enter({ title: next })}
									value={title ?? ""}
								/>
							</div>
						) : null}
						<div className={styles.field}>
							<span className={styles.editorLabel}>{t("documentText")}</span>
							<TextArea
								aria-label={t("documentText")}
								data-jira-document-text=""
								disabled={action.pending}
								maxLength={DOCUMENT_TEXT_MAX}
								onChange={(event) => enter({ text: event.currentTarget.value })}
								rows={16}
								value={text}
							/>
							<p className={styles.quiet}>{t("documentHints")}</p>
						</div>
						{path === null && folder === undefined ? null : (
							<div className={styles.tell} data-jira-document-path="">
								<p>{t("documentGoes", places.name)}</p>
								<pre className={styles.preview}>{path ?? `${folder}/${fileNameOf(ticket, title ?? "")}`}</pre>
								<p>{t("documentStays")}</p>
							</div>
						)}
					</>
				)}
				{said?.kind === "barred" && !action.pending ? <BarredBy of={said.by} /> : null}
				{said?.kind === "refused" && !action.pending ? (
					<div className={styles.problem} data-jira-refused={said.why} role="alert">
						<p>{t("documentRefused", said.why)}</p>
						{said.why === "changed" ? (
							<Button data-jira-read-document="" hierarchy="secondary" onClick={readAgain}>
								{t("readDocumentAgain")}
							</Button>
						) : null}
					</div>
				) : null}
				<ErrorLine text={action.error} />
			</div>
		</Frame>
	);
}
