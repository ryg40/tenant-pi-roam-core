// The sheet "First prompt": where to look and which model writes, each step while it works, and the checked text with a
// tick at each fact. Only a text without open changes can go into the ticket, and only by a press.

import { Button, Checkbox } from "@earendil-works/elanor-react";
import { type Context, withAbortSignal } from "@earendil-works/pi-roam/v1";
import { CheckIcon, ErrorLine, type Held, useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import { ModelPicker } from "@earendil-works/pi-roam/v1/web/providers";
import { LocationPicker } from "@earendil-works/pi-roam/v1/web/sessions";
import { type ReactNode, useEffect, useRef, useState } from "react";
import styles from "./first-prompt.module.css";
import { messages } from "./messages.ts";
import {
	type Fact,
	FirstPrompt,
	type FirstPromptNow,
	type FirstPromptText,
	type PutOutcome,
} from "./own-first-prompt.ts";
import { PromptFrame, type PromptSheetProps } from "./prompt-frame.tsx";
import { useWriter, type Writer } from "./prompt-models.ts";
import { PublicNote } from "./public-note.tsx";
import { type JiraT, refusedWords, siteSeen, useWrite } from "./use-write.ts";

const PARTS = ["sources", "where", "now"] as const;

type HeldPrompt = Held<typeof FirstPrompt, typeof PARTS>;
type Written = Extract<FirstPromptNow, { kind: "written" }>;
type Working = Extract<FirstPromptNow, { kind: "working" }>;

/** The sheet, once the server has it. */
export function FirstPromptSheet(props: PromptSheetProps) {
	const { board, ticketKey, onClose } = props;
	const { t } = useMessages(messages);
	const prompt = useHeld(FirstPrompt, { board: board.id, key: ticketKey }, PARTS);
	if (prompt.kind === "ready") return <Sheet {...props} prompt={prompt.held} />;
	const error = prompt.kind === "failed" ? prompt.error : undefined;
	return (
		<PromptFrame onClose={onClose} title={t("firstTitle", ticketKey)}>
			{error === undefined ? <p aria-busy="true">{t("firstLoading")}</p> : <ErrorLine text={error} />}
		</PromptFrame>
	);
}

function Sheet({ held, ticketKey, onClose, prompt }: PromptSheetProps & { readonly prompt: HeldPrompt }) {
	const { t } = useMessages(messages);
	const { now, where } = prompt.data;
	const write = useWrite(prompt);
	const put = useWrite(prompt);
	const writer = useWriter();
	const { model } = writer;
	/** The person wants the form again, although there is a text. */
	const [isAnew, setAnew] = useState(false);
	/** The facts without a tick, by their passage, and of which text. */
	const [off, setOff] = useState<{ readonly of: string; readonly ids: readonly string[] }>({ of: "", ids: [] });
	const [why, setWhy] = useState<string>();
	/** What became of the last press, and of which text. `at`: how far its comment was then. */
	const [end, setEnd] = useState<{
		readonly of: string;
		readonly at: Written["comment"];
		readonly as: PutAs;
		readonly outcome: PutOutcome | "lost";
	}>();
	const shown = isAnew && now.kind !== "working" ? "form" : now.kind;

	// A step takes the button away that the person pressed: the focus goes on to what is there now.
	const top = useRef<HTMLDivElement>(null);
	const before = useRef(shown);
	const isCommented = now.kind === "written" && now.comment === "done" && !isAnew;
	const isPut = end?.as === "description" && end.outcome !== "lost" && end.outcome.kind === "done";
	const isDone = isCommented || isPut;
	const isPublic =
		end?.as === "comment" && end.outcome !== "lost" && end.outcome.kind === "done" && end.outcome.isPublic;
	const place = isDone ? "done" : shown;
	useEffect(() => {
		if (before.current === place) return;
		before.current = place as typeof before.current;
		top.current?.focus();
	}, [place]);

	/** The search and the question to the model end with the sheet. */
	const closing = useRef<AbortController | null>(null);
	useEffect(() => {
		const closed = new AbortController();
		closing.current = closed;
		return () => closed.abort();
	}, []);

	const begin = async (call: (ctx: Context) => Promise<unknown>) => {
		setWhy(undefined);
		setEnd(undefined);
		setAnew(false);
		const closed = closing.current?.signal;
		if (closed === undefined) return;
		const ended = await write.send((ctx) => call(withAbortSignal(closed, ctx)));
		if (ended.kind === "failed") setWhy(ended.error);
		else if (ended.kind !== "done") setWhy(t(ended.kind === "lost" ? "firstLost" : "writeOffline"));
	};
	const start = () => {
		if (model === undefined || where.kind !== "known") return;
		const { repository } = where;
		void begin((ctx) => prompt.plain.write({ site: siteSeen(held), repository, model }, ctx));
	};
	const send = async ({ id, comment }: Written, as: PutAs) => {
		setWhy(undefined);
		const isAgain = as === "comment" && comment === "unknown";
		const ended = await put.send((ctx) => prompt.plain.put({ site: siteSeen(held), id, as, isAgain }, ctx));
		if (ended.kind === "failed") return setWhy(ended.error);
		if (ended.kind === "offline") return setWhy(t("writeOffline"));
		const outcome = ended.kind === "lost" ? "lost" : ended.value;
		setEnd({ of: id, at: comment, as, outcome });
		// The ticket beside the board shows the new part with the next read of the board.
		void put.send((ctx) => held.plain.again(ctx));
	};

	const frame = (children: ReactNode, actions: ReactNode) => (
		<PromptFrame
			actions={<div className={styles.actions}>{actions}</div>}
			isBusy={put.pending}
			onClose={onClose}
			title={t("firstTitle", ticketKey)}
		>
			<div className={styles.first} data-jb-first={place} ref={top} tabIndex={-1}>
				{children}
				{why === undefined ? null : <ErrorLine text={why} />}
			</div>
		</PromptFrame>
	);

	if (isDone)
		return frame(
			<>
				{isPublic ? <PublicNote site={siteSeen(held)} ticketKey={ticketKey} /> : null}
				<output className={styles.good}>{t(isPut ? "firstDone" : "firstDoneComment", ticketKey)}</output>
			</>,
			<>
				{isPut ? null : (
					<Button hierarchy="tertiary" onClick={() => setAnew(true)}>
						{t("firstAnew")}
					</Button>
				)}
				<span className={styles.grow} />
				<Button hierarchy="primary" onClick={onClose}>
					{t("chatClose")}
				</Button>
			</>,
		);

	if (now.kind === "working")
		return frame(
			<Steps now={now} t={t} />,
			<Button
				data-jb-first-stop=""
				hierarchy="secondary"
				onClick={() => void put.send((ctx) => prompt.plain.stop(ctx))}
			>
				{t("chatStop")}
			</Button>,
		);

	if (now.kind === "written" && !isAnew) {
		const { id, prompt: text, comment } = now;
		const isSending = put.pending || comment === "sending";
		const ids = off.of === id ? off.ids : [];
		// How far the comment is stands in the text, for every page: an answer from before that says nothing any more.
		const last = end?.of === id && end.at === comment ? end : undefined;
		const said = last === undefined ? (comment === "unknown" ? t("firstUnknown") : "") : wordsOf(last.outcome, t);
		const toggle = (passage: string) =>
			setOff({ of: id, ids: ids.includes(passage) ? ids.filter((one) => one !== passage) : [...ids, passage] });
		return frame(
			<>
				<Text
					isLocked={isSending}
					key={id}
					now={now}
					off={ids}
					t={t}
					text={text}
					ticketKey={ticketKey}
					toggle={toggle}
				/>
				{said === "" ? null : (
					<p className={styles.bad} data-jb-first-refused="" role="alert">
						{said}
					</p>
				)}
			</>,
			<>
				<Copy disabled={ids.length > 0} text={now.text} />
				<Button disabled={isSending} hierarchy="tertiary" onClick={() => setAnew(true)}>
					{t("firstAnew")}
				</Button>
				<span className={styles.grow} />
				{ids.length > 0 ? (
					<Button
						data-jb-first-again=""
						disabled={isSending}
						hierarchy="primary"
						key="again"
						onClick={() => void begin((ctx) => prompt.plain.again({ id, without: [...ids] }, ctx))}
					>
						{t(
							"firstWithout",
							[...text.facts, ...text.unconfirmed].filter((fact) => ids.includes(fact.id)).length,
						)}
					</Button>
				) : (
					<>
						{!now.fits || last !== undefined || comment !== null ? (
							<Button
								data-jb-first-comment=""
								hierarchy={now.fits ? "secondary" : "primary"}
								key="comment"
								onClick={() => void send(now, "comment")}
								pending={isSending}
							>
								{comment === "unknown" ? t("stepAgain") : t("firstComment", ticketKey)}
							</Button>
						) : null}
						{now.fits ? (
							<Button
								data-jb-first-put=""
								hierarchy="primary"
								key="put"
								onClick={() => void send(now, "description")}
								pending={isSending}
							>
								{t("firstPut", ticketKey)}
							</Button>
						) : null}
					</>
				)}
			</>,
		);
	}

	return frame(
		<>
			{shown === "form" || now.kind === "idle" ? null : (
				<output className={now.kind === "stopped" ? styles.quiet : styles.bad}>
					{now.kind === "failed"
						? t("firstWhy", now.why)
						: now.kind === "unread"
							? t("trouble", now.trouble.why, now.trouble.detail)
							: t("chatStopped")}
				</output>
			)}
			<Form prompt={prompt} writer={writer} />
		</>,
		<>
			<span className={`${styles.quiet} ${styles.grow}`}>{t("firstTime")}</span>
			<Button
				data-jb-first-start=""
				disabled={
					writer.provider === undefined ||
					where.kind !== "known" ||
					// From another page: the text stays until its comment has arrived.
					(now.kind === "written" && now.comment === "sending")
				}
				hierarchy="primary"
				onClick={start}
				pending={write.pending}
			>
				{t(where.kind === "known" && where.repository === null ? "firstStartTicket" : "firstStart")}
			</Button>
		</>,
	);
}

type PutAs = "description" | "comment";

/** Why the text is not in the ticket, or maybe not. */
function wordsOf(outcome: PutOutcome | "lost", t: JiraT): string {
	if (outcome === "lost") return t("firstUnknown");
	switch (outcome.kind) {
		case "done":
			return "";
		case "refused":
			return refusedWords(outcome, t);
		case "unknown":
			return t("firstUnknown");
		case "changed":
			return t("firstChanged");
		case "unclear":
			return t("firstUnclear");
		case "full":
			return t("firstFull");
	}
}

/** Where it looks, and which model writes. */
function Form({ prompt, writer }: { readonly prompt: HeldPrompt; readonly writer: Writer }) {
	const { t } = useMessages(messages);
	const write = useWrite(prompt);
	const [error, setError] = useState<string>();
	const { pi, rows, model, choose, provider, searcher } = writer;
	const { where, sources } = prompt.data;
	const repository = where.kind === "known" ? where.repository : null;
	const pick = async (next: typeof repository) => {
		const ended = await write.send((ctx) => prompt.plain.choose({ repository: next }, ctx));
		setError(ended.kind === "failed" ? ended.error : ended.kind === "done" ? undefined : t("writeOffline"));
	};
	return (
		<>
			<p>{t("firstAbout")}</p>
			<div className={styles.two}>
				<section aria-label={t("firstRepository")} className={styles.part}>
					<h3>{t("firstRepository")}</h3>
					{where.kind === "failed" ? (
						<ErrorLine text={t("trouble", where.trouble.why, where.trouble.detail)} />
					) : where.kind === "moved" ? (
						<ErrorLine text={t("promptMoved", where.key)} />
					) : null}
					{pi === undefined || where.kind !== "known" ? null : (
						<div className={styles.place}>
							<LocationPicker
								empty={messages.message("firstNoRepository")}
								look="row"
								onChange={(next) => void pick(next)}
								value={repository}
								workspace={pi}
							/>
						</div>
					)}
					{repository === null ? null : (
						<Button
							className={styles.start}
							data-jb-first-no-repository=""
							density="compact"
							hierarchy="tertiary"
							onClick={() => void pick(null)}
						>
							{t("firstOnlyTicket")}
						</Button>
					)}
					{error === undefined ? null : <ErrorLine text={error} />}
				</section>
				<section aria-label={t("firstModel")} className={styles.part}>
					<h3>{t("firstModel")}</h3>
					<ModelPicker
						{...(pi !== undefined && { addProvidersAt: pi })}
						models={rows}
						onChange={choose}
						value={model ?? null}
					/>
					<p className={styles.quiet} data-jb-first-where="">
						{writer.hasNone && model === undefined
							? t("promptWhy", "no-model")
							: provider === undefined
								? null
								: t("promptGoes", "the ticket", provider, repository === null ? null : (searcher ?? ""))}
					</p>
					{writer.error === undefined ? null : <ErrorLine text={writer.error} />}
				</section>
			</div>
			{repository === null ? null : (
				<section className={styles.part}>
					<h3>{t("firstLooks")}</h3>
					<ul className={styles.sources}>
						{sources.map((kind) => (
							<li key={kind}>
								<b>{t("firstSource", kind)}</b>{" "}
								<span className={styles.quiet}>{t("firstSourceAbout", kind)}</span>
							</li>
						))}
					</ul>
					<p className={styles.quiet}>{t("firstNever", sources.length > 1)}</p>
				</section>
			)}
		</>
	);
}

/** What was done so far, and what it does now. */
function Steps({ now, t }: { readonly now: Working; readonly t: JiraT }) {
	const { step, words, searched } = now;
	return (
		<div aria-live="polite" className={styles.part}>
			{words.length === 0 ? null : <p>{t("firstWords", words)}</p>}
			{searched === null ? null : <p>{t("firstFound", searched.found, searched.held)}</p>}
			<p className={styles.now}>{t("firstStep", step)}</p>
			<span aria-hidden="true" className={styles.working} />
		</div>
	);
}

/** What stands between two backticks, as code. */
function withCode(text: string): ReactNode {
	// biome-ignore lint/suspicious/noArrayIndexKey: the parts of one text never change
	return text.split(/`([^`\n]+)`/).map((part, index) => (index % 2 === 1 ? <code key={index}>{part}</code> : part));
}

/** The checked text as the ticket gets it, with a tick at each fact. */
function Text({
	now,
	text,
	off,
	isLocked,
	toggle,
	ticketKey,
	t,
}: {
	readonly now: Written;
	/** The text is on its way to Jira. */
	readonly isLocked: boolean;
	readonly text: FirstPromptText;
	readonly off: readonly string[];
	readonly toggle: (id: string) => void;
	readonly ticketKey: string;
	readonly t: JiraT;
}) {
	const { searched, old } = now;
	const together = (id: string) => [...text.facts, ...text.unconfirmed].filter((fact) => fact.id === id).length;
	const facts = (title: string, all: readonly Fact[], note?: string) =>
		all.length === 0 ? null : (
			<section className={styles.part}>
				<h3>{title}</h3>
				{note === undefined ? null : <p className={styles.quiet}>{note}</p>}
				{all.map((fact, index) => (
					<FactLine
						fact={fact}
						isLocked={isLocked}
						isOff={off.includes(fact.id)}
						// biome-ignore lint/suspicious/noArrayIndexKey: one passage can have two facts, and the list never changes
						key={index}
						t={t}
						together={together(fact.id)}
						toggle={() => toggle(fact.id)}
					/>
				))}
			</section>
		);
	return (
		<>
			<div className={styles.warn}>
				<b>{t("firstEverybody", ticketKey)}</b>
				<p>
					{text.facts.length + text.unconfirmed.length === 0
						? t("firstNothing", searched !== null)
						: t("firstRead")}
				</p>
			</div>
			{searched === null ? null : (
				<p className={styles.quiet} data-jb-first-searched="">
					{t("firstWords", searched.words)} {t("firstFound", searched.found, searched.held)}
				</p>
			)}
			{text.wrong.length === 0 ? null : (
				<section className={styles.bad} data-jb-first-wrong="">
					<b>{t("firstWrong")}</b>
					<ul>
						{text.wrong.map((one) => (
							<li key={`${one.kind} ${one.text}`}>{t("firstWrongLine", one.kind, one.text)}</li>
						))}
					</ul>
				</section>
			)}
			<section className={styles.part}>
				<h3>{t("firstTask")}</h3>
				<p>{withCode(text.task)}</p>
			</section>
			<Lines as="ol" lines={text.start} title={t("firstBegin")} />
			{facts(t("firstKnown"), text.facts)}
			{facts(t("firstUnconfirmed"), text.unconfirmed, t("firstUnconfirmedAbout"))}
			<Lines as="ul" lines={text.done} title={t("firstDoneWhen")} />
			<Lines as="ul" lines={text.ask} title={t("firstAsk")} />
			<p className={styles.quiet} data-jb-first-place="">
				{now.fits ? t("firstPlace", old) : t("firstLong", now.text.length)}
			</p>
		</>
	);
}

function Lines({
	title,
	lines,
	as: List,
}: {
	readonly title: string;
	readonly lines: readonly string[];
	readonly as: "ol" | "ul";
}) {
	if (lines.length === 0) return null;
	return (
		<section className={styles.part}>
			<h3>{title}</h3>
			<List>
				{lines.map((line) => (
					<li key={line}>{withCode(line)}</li>
				))}
			</List>
		</section>
	);
}

function FactLine({
	fact,
	isOff,
	isLocked,
	together,
	toggle,
	t,
}: {
	readonly fact: Fact;
	readonly isLocked: boolean;
	readonly isOff: boolean;
	/** How many facts come from its passage: it goes out as a whole, so they have one tick. */
	readonly together: number;
	readonly toggle: () => void;
	readonly t: JiraT;
}) {
	return (
		<div className={styles.fact} data-jb-first-fact={fact.id} data-off={isOff ? "" : undefined}>
			<Checkbox.Root
				aria-label={t("firstKeep", fact.say)}
				checked={!isOff}
				disabled={isLocked}
				onCheckedChange={toggle}
			>
				<Checkbox.Indicator />
			</Checkbox.Root>
			<div>
				<p>{withCode(fact.say)}</p>
				<blockquote>{fact.quote}</blockquote>
				<p className={styles.quiet}>
					{t("firstFrom", fact)} · {t(fact.isShared ? "firstShared" : "firstOnlyHere")}
				</p>
				{together === 1 ? null : (
					<p className={styles.quiet} data-jb-first-together="">
						{t("firstTogether", together)}
					</p>
				)}
				{fact.check === "" ? null : <p className={styles.quiet}>{withCode(t("firstCheck", fact.check))}</p>}
			</div>
		</div>
	);
}

function Copy({ text, disabled }: { readonly text: string; readonly disabled: boolean }) {
	const { t } = useMessages(messages);
	const [isCopied, setCopied] = useState(false);
	return (
		<Button
			disabled={disabled}
			hierarchy="tertiary"
			onClick={() =>
				void navigator.clipboard?.writeText(text).then(
					() => setCopied(true),
					() => {},
				)
			}
		>
			{isCopied ? <CheckIcon /> : null}
			{t(isCopied ? "ticketCopied" : "firstCopy")}
		</Button>
	);
}
