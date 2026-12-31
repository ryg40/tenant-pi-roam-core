// The sheet of the prompt "Rewrite": the old and the new title and text beside each other, what the check found, and the
// questions that the ticket leaves open. One press changes the ticket, another one adds the questions as a comment.

import { Button, Heading, TextArea } from "@earendil-works/elanor-react";
import { withAbortSignal } from "@earendil-works/pi-roam/v1";
import { ErrorLine, NotAvailable, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { blocksOf } from "./adf.ts";
import { BlocksView } from "./blocks-view.tsx";
import { lostOf } from "./facts.ts";
import { type HeldRewrite, useRewrite } from "./hold.ts";
import { adfOfMarkdown } from "./markdown.ts";
import { messages } from "./messages.ts";
import type { Outcome } from "./own.ts";
import type { Draft, Rewritten } from "./own-rewrite.ts";
import { PromptFrame, type PromptSheetProps } from "./prompt-frame.tsx";
import { isPublicNote, PublicNote } from "./public-note.tsx";
import styles from "./rewrite.module.css";
import { type Ended, isUnknown, type JiraT, siteSeen, useWrite, whyNot } from "./use-write.ts";

/** The sheet, once the server has the prompt. */
export function RewriteSheet(props: PromptSheetProps) {
	const { t } = useMessages(messages);
	const hold = useRewrite(props.board.id, props.ticketKey);
	if (hold.kind === "ready") return <Writing {...props} rewrite={hold.held} />;
	return (
		<PromptFrame onClose={props.onClose} title={t("rewriteTitle", props.ticketKey)}>
			{hold.kind === "loading" ? <output>{t("rewriteWorking")}</output> : null}
			{hold.kind === "failed" ? <ErrorLine text={hold.error} /> : null}
			{hold.kind === "unavailable" ? <NotAvailable /> : null}
		</PromptFrame>
	);
}

/** Asks for the new text at once, and again at a press. */
function Writing({ rewrite, ...props }: PromptSheetProps & { readonly rewrite: HeldRewrite }) {
	const { held, ticketKey, onClose } = props;
	const { t } = useMessages(messages);
	const { send } = useWrite(rewrite);
	/** Both are new objects while the call runs: that is no reason to ask once more. */
	const latest = useRef({ send, rewrite });
	useLayoutEffect(() => {
		latest.current = { send, rewrite };
	});
	/** How often it was asked for: each answer has a draft of its own. */
	const [turn, setTurn] = useState(0);
	const [ended, setEnded] = useState<Ended<Rewritten>>();
	const site = siteSeen(held);
	useEffect(() => {
		// The model stops when the sheet closes. `turn` asks once more.
		const closed = new AbortController();
		void turn;
		setEnded(undefined);
		const now = latest.current;
		void now
			.send((ctx) => now.rewrite.plain.write({ site }, withAbortSignal(closed.signal, ctx)))
			.then((one) => {
				if (!closed.signal.aborted) setEnded(one);
			});
		return () => closed.abort();
	}, [turn, site]);
	const again = () => setTurn((now) => now + 1);

	if (ended?.kind === "done" && ended.value.kind === "draft")
		return <DraftView {...props} draft={ended.value.draft} key={turn} onAgain={again} />;
	const { model } = rewrite.data;
	const why = ended === undefined ? undefined : failureOf(ended, t);
	return (
		<PromptFrame
			actions={
				why === undefined ? undefined : (
					<Button data-jb-rewrite-again="" hierarchy="secondary" onClick={again}>
						{t("rewriteAgain")}
					</Button>
				)
			}
			onClose={onClose}
			title={t("rewriteTitle", ticketKey)}
		>
			{why === undefined ? (
				<>
					<output data-jb-rewrite="working">{t("rewriteWorking")}</output>
					{model.kind === "model" ? (
						<p className={styles.quiet}>{t("promptWhere", model.name, model.provider)}</p>
					) : null}
				</>
			) : (
				<p className={styles.bad} data-jb-rewrite="failed" role="alert">
					{why}
				</p>
			)}
		</PromptFrame>
	);
}

/** Why there is no new text. */
function failureOf(ended: Ended<Rewritten>, t: JiraT): string {
	if (ended.kind === "failed") return ended.error;
	// Nothing of it went to Jira, whichever way the link was lost.
	if (ended.kind !== "done") return t("rewriteNoLink");
	switch (ended.value.kind) {
		case "failed":
			return t("promptWhy", ended.value.why);
		case "moved":
			return t("promptMoved", ended.value.key);
		case "long":
			return t("rewriteLong");
		default:
			return t("rewriteEmpty");
	}
}

/** What became of a press. `text`: what the person should know. */
type Said = { readonly kind: "done" | "changed" | "bad"; readonly text: string };

function DraftView({
	held,
	board,
	ticketKey,
	onClose,
	draft,
	onAgain,
}: PromptSheetProps & { readonly draft: Draft; readonly onAgain: () => void }) {
	const { t } = useMessages(messages);
	const write = useWrite(held);
	const [title, setTitle] = useState(draft.now.title);
	const [text, setText] = useState(draft.now.text);
	const [isEditing, setEditing] = useState(false);
	const [changed, setChanged] = useState<Said>();
	const [asked, setAsked] = useState<Said>();
	/** Jira can have the questions already. A refusal after that says nothing of the try before. */
	const [isAskLost, setAskLost] = useState(false);
	/** The questions are an internal note that the customer reads. */
	const [isPublic, setPublic] = useState(false);
	const top = useRef<HTMLElement>(null);
	const { was, missing, leftOut, stays, hidden } = draft;
	const { site } = board.project;
	const isDone = changed?.kind === "done";
	// From the old text each time: a person can lose a fact that the model kept, and put back one that it lost.
	const lost = lostOf(draft, { title, text });
	const wasTitle = t(isDone ? "rewriteBefore" : "rewriteWas");
	const isLocked = isDone || write.pending;

	const saidOf = (ended: Ended<Outcome>, done: string): Said => {
		if (isUnknown(ended)) return { kind: "bad", text: t("rewriteUnknown", ticketKey) };
		if (ended.kind === "done" && ended.value.kind === "changed")
			return { kind: "changed", text: t("rewriteChanged", ticketKey) };
		const why = whyNot(ended, t);
		return why === undefined ? { kind: "done", text: done } : { kind: "bad", text: why };
	};
	const change = async () => {
		setChanged(undefined);
		const edit = {
			kind: "description" as const,
			was: was.mark,
			now: { title: title.replace(/\s+/g, " ").trim(), text },
		};
		const ended = await write.send((ctx) => held.plain.edit({ site, key: ticketKey, edit }, ctx));
		setChanged(saidOf(ended, t("rewriteDone", ticketKey)));
	};
	const askInJira = async () => {
		const words = missing.map((question) => `- ${question}`).join("\n");
		const ended = await write.send((ctx) => held.plain.comment({ site, key: ticketKey, text: words }, ctx));
		if (isUnknown(ended)) setAskLost(true);
		setAsked(saidOf(ended, t("rewriteAsked", ticketKey)));
		setPublic(isPublicNote(ended));
		// Its button can be gone.
		top.current?.focus();
	};

	return (
		<PromptFrame
			actions={
				<>
					{missing.length === 0 || asked?.kind === "done" ? null : (
						<Button
							data-jb-rewrite-ask=""
							// They ask about a text that is not there any more.
							disabled={write.pending || changed?.kind === "changed"}
							hierarchy="secondary"
							onClick={() => void askInJira()}
						>
							{t(isAskLost ? "stepAgain" : "rewriteAsk")}
						</Button>
					)}
					<Button
						data-jb-rewrite-change=""
						disabled={!isDone && (title.trim() === "" || text.trim() === "")}
						hierarchy="primary"
						onClick={() => {
							if (isDone) onClose();
							else if (changed?.kind === "changed") onAgain();
							else void change();
						}}
						onKeyDown={(event) => {
							// A key that is held down would press the next button too.
							if (event.repeat) event.preventDefault();
						}}
						pending={write.pending}
					>
						{isDone
							? t("chatClose")
							: changed?.kind === "changed"
								? t("rewriteReadAgain")
								: t("rewriteChange", ticketKey)}
					</Button>
				</>
			}
			isBusy={write.pending}
			onClose={onClose}
			title={t("rewriteTitle", ticketKey)}
		>
			<section
				aria-label={t("rewriteTitle", ticketKey)}
				aria-live="polite"
				className={styles.said}
				ref={top}
				tabIndex={-1}
			>
				{isPublic ? <PublicNote site={site} ticketKey={ticketKey} /> : null}
				{[changed, asked].map((one) =>
					one === undefined ? null : (
						<p className={styles.note} data-jb-rewrite={one.kind} data-tone={one.kind} key={one.text}>
							{one.text}
						</p>
					),
				)}
			</section>
			{lost.length === 0 ? null : (
				<Note mark="lost" title={t("rewriteLost")} tone="changed">
					<ul className={styles.facts}>
						{lost.map((fact) => (
							<li key={fact}>{fact}</li>
						))}
					</ul>
					<p>{t("rewriteLostWhy")}</p>
				</Note>
			)}
			<div className={styles.two}>
				<section aria-label={wasTitle} className={styles.side} data-side="was">
					<Heading className={styles.sideTitle} level={3} size={6}>
						{wasTitle}
					</Heading>
					<p className={styles.oldTitle}>{was.title}</p>
					<Text markdown={was.text} />
				</section>
				<section aria-label={t("rewriteNow")} className={styles.side} data-side="now">
					<div className={styles.sideHead}>
						<Heading className={styles.sideTitle} level={3} size={6}>
							{t("rewriteNow")}
						</Heading>
						<Button
							data-jb-rewrite-edit=""
							density="compact"
							disabled={isLocked}
							hierarchy="tertiary"
							onClick={() => setEditing((now) => !now)}
						>
							{t(isEditing && !isDone ? "rewriteShow" : "rewriteEdit")}
						</Button>
					</div>
					<TextArea
						aria-label={t("rewriteNewTitle")}
						className={styles.newTitle}
						data-jb-rewrite-title=""
						disabled={isLocked}
						maxLength={255}
						onValueChange={setTitle}
						rows={2}
						value={title}
					/>
					{isEditing && !isDone ? (
						<TextArea
							aria-label={t("rewriteNewText")}
							autoFocus
							className={styles.text}
							data-jb-rewrite-text=""
							disabled={isLocked}
							maxLength={32_767}
							onValueChange={setText}
							rows={16}
							value={text}
						/>
					) : text.trim() === "" ? (
						<p className={styles.quiet}>{t("rewriteNoText")}</p>
					) : (
						<Text markdown={text} />
					)}
				</section>
			</div>
			{stays.length === 0 ? null : (
				<Note mark="stays" title={t("rewriteStays")}>
					<p className={styles.quiet}>{t("rewriteStaysWhy")}</p>
					<BlocksView blocks={stays} />
				</Note>
			)}
			<p className={styles.quiet}>{t("rewritePlain")}</p>
			{missing.length === 0 ? null : (
				<Note mark="missing" title={t("rewriteMissing")}>
					<ul>
						{missing.map((question) => (
							<li key={question}>{question}</li>
						))}
					</ul>
				</Note>
			)}
			{leftOut.length === 0 ? null : (
				<Note mark="left-out" title={t("rewriteLeftOut")}>
					<ul>
						{leftOut.map(({ words, why }) => (
							<li key={words}>
								<q>{words}</q> {why}
							</li>
						))}
					</ul>
				</Note>
			)}
			{hidden === 0 ? null : <p className={styles.quiet}>{t("rewriteHidden", hidden)}</p>}
			<p className={styles.quiet}>
				{lost.length > 0 ? null : `${t(leftOut.length === 0 ? "rewriteCheckedAll" : "rewriteChecked")} `}
				{t("rewriteHistory")}
			</p>
			{draft.note === "" ? null : <p className={styles.quiet}>{draft.note}</p>}
		</PromptFrame>
	);
}

/** Markdown as Jira will show it. */
function Text({ markdown }: { readonly markdown: string }) {
	return <BlocksView blocks={blocksOf(adfOfMarkdown(markdown))} />;
}

function Note({
	title,
	mark,
	tone = "plain",
	children,
}: {
	readonly title: string;
	readonly mark: string;
	readonly tone?: "plain" | "changed";
	readonly children: ReactNode;
}) {
	return (
		<section aria-label={title} className={styles.note} data-jb-rewrite-note={mark} data-tone={tone}>
			<Heading className={styles.sideTitle} level={3} size={6}>
				{title}
			</Heading>
			{children}
		</section>
	);
}
