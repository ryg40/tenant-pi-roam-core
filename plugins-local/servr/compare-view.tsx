// A Compare session: the options side by side or one at a time, a comment for each, the owner's pick, and what comes
// next. The first answer that Walkr takes is final; then the page shows it and whether the agent read it.

import { Button, Heading, Link, Radio, SegmentedControl, SelectionControlAndLabel } from "@earendil-works/elanor-react";
import { useLinkHref, useMessages, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useState } from "react";
import { ContentView, type HeldSession, ZoomControl } from "./content.tsx";
import { walkrPath } from "./hold.ts";
import { messages } from "./messages.ts";
import { AgentLine, Brief, Fold, type Sender, Told, Unsent, useSender, Words } from "./session-parts.tsx";
import { CompareDraft, type CompareWords, Layout } from "./slots.ts";
import { Tag } from "./states.tsx";
import { isText, unsentOfCompare } from "./unsent.ts";
import styles from "./walkr.module.css";
import {
	type Compare,
	type CompareOption,
	type CompareResult,
	FROM_FEEDBACK,
	type Later,
	ROUNDS_MAX,
} from "./walkr-own.ts";

type Props = { readonly held: HeldSession; readonly session: Compare; readonly fresh: boolean };

/** The session. `fresh`: it is what Walkr holds now. */
export function CompareView({ held, session, fresh }: Props) {
	const { t } = useMessages(messages);
	const [draft, setDraft] = usePageSlot(CompareDraft, session.id);
	const sender = useSender(held, fresh);
	const [layout, setLayout] = usePageSlot(Layout);
	const { options, result, source } = session;
	const [at, setAt] = useState(options[0]?.id);
	const shown = layout === "side" ? options : options.filter(({ id }) => id === at);
	return (
		<>
			<Brief session={session} />
			{source === null ? null : (
				<Fold summary={source.label}>
					<ContentView content={source.content} held={held} use="option" title={source.label} />
				</Fold>
			)}
			<div className={styles.tools}>
				<SegmentedControl.Root
					aria-label={t("layout")}
					density="compact"
					onValueChange={([next]) => {
						if (next !== undefined) setLayout(next);
					}}
					value={[layout]}
				>
					<SegmentedControl.Item data-walkr-layout="side" value="side">
						{t("sideBySide")}
					</SegmentedControl.Item>
					<SegmentedControl.Item data-walkr-layout="one" value="one">
						{t("oneAtATime")}
					</SegmentedControl.Item>
				</SegmentedControl.Root>
				{options.some(({ content }) => content.kind === "html") ? <ZoomControl /> : null}
			</div>
			{layout === "one" ? (
				<div className={styles.tools}>
					{options.map(({ id, label }) => (
						<Button
							aria-pressed={id === at}
							data-walkr-show={id}
							hierarchy={id === at ? "secondary" : "tertiary"}
							key={id}
							onClick={() => setAt(id)}
						>
							{label}
						</Button>
					))}
				</div>
			) : null}
			<div className={styles.options} data-layout={layout}>
				{shown.map((option) => (
					<Option draft={draft} held={held} key={option.id} onDraft={setDraft} option={option} session={session} />
				))}
			</div>
			{result === null ? (
				<Answer draft={draft} fresh={fresh} held={held} onDraft={setDraft} sender={sender} session={session} />
			) : (
				<>
					<Told sender={sender} />
					<UnsentAnswer draft={draft} onDraft={setDraft} result={result} session={session} />
					<Result later={held.data.later} result={result} session={session} />
				</>
			)}
		</>
	);
}

/** Changes the owner's words. It gets them as they are then: they can change while an answer is on its way. */
type OnDraft = (change: (now: CompareWords) => CompareWords) => void;

/** What the owner wrote and `result` does not hold. When it holds all of it, the words go. */
function UnsentAnswer({
	draft,
	onDraft,
	result,
	session: { options },
}: {
	readonly draft: CompareWords;
	readonly onDraft: OnDraft;
	readonly result: CompareResult;
	readonly session: Compare;
}) {
	const { t } = useMessages(messages);
	const labelOf = (id: string) => options.find((option) => option.id === id)?.label ?? id;
	const { pick, comments, note } = unsentOfCompare(draft, result);
	const words = [
		...(pick === undefined ? [] : [{ label: t("pickOf"), text: pick === null ? t("noOptionFits") : labelOf(pick) }]),
		...comments.map(({ id, text }) => ({ label: t("commentOn", labelOf(id)), text })),
		...(note === "" ? [] : [{ label: t("note"), text: note }]),
	];
	const done = words.length === 0 && draft !== CompareDraft.initial;
	useEffect(() => {
		if (done) onDraft(() => CompareDraft.initial);
	}, [done, onDraft]);
	return <Unsent onDrop={() => onDraft(() => CompareDraft.initial)} words={words} />;
}

const commentOf = (comments: CompareWords["comments"], id: string) =>
	comments.find((comment) => comment.id === id)?.text ?? "";

function Option({
	held,
	session: { recommended, result },
	option: { id, label, summary, content },
	draft,
	onDraft,
}: {
	readonly held: HeldSession;
	readonly session: Compare;
	readonly option: CompareOption;
	readonly draft: CompareWords;
	readonly onDraft: OnDraft;
}) {
	const { t } = useMessages(messages);
	const picked = result === null ? draft.chosen && draft.pick === id : result.pick === id;
	const said = result === null ? "" : commentOf(result.comments, id);
	return (
		<section className={styles.option} data-picked={picked} data-walkr-option={id}>
			<div className={styles.line}>
				<Heading level={2} size={5}>
					{label}
				</Heading>
				{recommended === id ? <Tag>{t("recommended")}</Tag> : null}
				{result !== null && picked ? <Tag semantic="positive">{t("picked")}</Tag> : null}
			</div>
			{summary === null ? null : <p className={styles.words}>{summary}</p>}
			<ContentView content={content} held={held} use="option" title={label} />
			{result === null ? (
				<>
					<div>
						<Button
							aria-pressed={picked}
							data-walkr-pick={id}
							hierarchy={picked ? "primary" : "secondary"}
							onClick={() => onDraft((now) => ({ ...now, chosen: true, pick: id }))}
						>
							{t(picked ? "picked" : "pick")}
						</Button>
					</div>
					<Words
						label={t("commentOn", label)}
						name={id}
						onChange={(text) =>
							onDraft((now) => ({
								...now,
								comments: [
									...now.comments.filter((comment) => comment.id !== id),
									...(text === "" ? [] : [{ id, text }]),
								],
							}))
						}
						value={commentOf(draft.comments, id)}
					/>
				</>
			) : said === "" ? null : (
				<p className={styles.said}>{said}</p>
			)}
		</section>
	);
}

/** The owner's answer before it goes out. */
function Answer({
	held,
	session,
	fresh,
	draft,
	onDraft,
	sender,
}: Props & { readonly draft: CompareWords; readonly onDraft: OnDraft; readonly sender: Sender }) {
	const { t } = useMessages(messages);
	const { nextRounds, options, round } = session;
	const { chosen, pick, comments, note, next } = draft;
	const none = chosen && pick === null;
	const hasWords = isText(note) || comments.some(({ text }) => isText(text));
	// Walkr takes "no option fits" only with a word on what is missing, or with a suggestion for the next round.
	const done = chosen && (pick !== null || hasWords);
	const from = nextRounds.some(({ id }) => id === next) ? next : FROM_FEEDBACK;
	const send = (asks: string | null) => sender.send({ kind: "submit", pick, comments, note, next: asks });
	return (
		<section className={styles.answer} data-walkr-answer="">
			<Heading level={2} size={5}>
				{t("yourAnswer")}
			</Heading>
			<div className={styles.line}>
				<span>
					{pick === null
						? t(none ? "noOptionFits" : "nothingPicked")
						: t("pickedOption", options.find(({ id }) => id === pick)?.label ?? pick)}
				</span>
				<Button
					aria-pressed={none}
					data-walkr-pick=""
					hierarchy={none ? "primary" : "secondary"}
					onClick={() => onDraft((now) => ({ ...now, chosen: true, pick: null }))}
				>
					{t("noOptionFits")}
				</Button>
			</div>
			<Words
				label={t("note")}
				name="note"
				onChange={(text) => onDraft((now) => ({ ...now, note: text }))}
				value={note}
			/>
			{none && !hasWords ? <p className={styles.label}>{t("noneNeedsWords")}</p> : null}
			{round >= ROUNDS_MAX || nextRounds.length === 0 ? null : (
				<Radio.Group
					aria-label={t("nextRoundFrom")}
					className={styles.choices}
					onValueChange={(value: string) => onDraft((now) => ({ ...now, next: value }))}
					value={from}
				>
					<span className={styles.label}>{t("nextRoundFrom")}</span>
					<Suggestion id={FROM_FEEDBACK} label={t("fromFeedback")} summary={null} />
					{nextRounds.map(({ id, label, summary, preview }) => (
						<div key={id}>
							<Suggestion id={id} label={label} summary={summary} />
							{preview === null ? null : (
								<Fold summary={t("preview")}>
									<ContentView content={preview} held={held} use="preview" title={label} />
								</Fold>
							)}
						</div>
					))}
				</Radio.Group>
			)}
			<Told sender={sender} />
			{fresh ? null : <p className={styles.label}>{t("notNow")}</p>}
			<div className={styles.line}>
				<Button
					data-walkr-submit="done"
					disabled={!sender.ready || !done}
					onClick={() => send(null)}
					pending={sender.pending}
				>
					{t("submit")}
				</Button>
				{round >= ROUNDS_MAX ? null : (
					<Button
						data-walkr-submit="next"
						disabled={!sender.ready || !chosen || !(done || from !== FROM_FEEDBACK)}
						hierarchy="secondary"
						onClick={() => send(from)}
					>
						{t("nextRound")}
					</Button>
				)}
				<span className={styles.label}>{t("final")}</span>
			</div>
		</section>
	);
}

function Suggestion({
	id,
	label,
	summary,
}: {
	readonly id: string;
	readonly label: string;
	readonly summary: string | null;
}) {
	return (
		<SelectionControlAndLabel
			control={
				<Radio.Root data-walkr-next={id} value={id}>
					<Radio.Indicator />
				</Radio.Root>
			}
		>
			<span>
				{label} {summary === null ? null : <span className={styles.label}>{summary}</span>}
			</span>
		</SelectionControlAndLabel>
	);
}

/** The answer as Walkr holds it. */
function Result({
	session,
	result,
	later,
}: {
	readonly session: Compare;
	readonly result: CompareResult;
	readonly later: Later | null;
}) {
	const { t } = useMessages(messages);
	const { options, nextRounds } = session;
	const { pick, note, next, marks, at } = result;
	return (
		<section className={styles.answer} data-walkr-result={pick ?? ""}>
			<Heading level={2} size={5}>
				{t("answerAt", at)}
			</Heading>
			<p>
				{pick === null
					? t("noOptionFits")
					: t("pickedOption", options.find(({ id }) => id === pick)?.label ?? pick)}
			</p>
			{note === null ? null : <p className={styles.said}>{note}</p>}
			{next === null ? null : (
				<p>{t("askedRound", nextRounds.find(({ id }) => id === next)?.label ?? t("fromFeedback"))}</p>
			)}
			{marks === 0 ? null : <p className={styles.label}>{t("marks", marks)}</p>}
			<AgentLine answered={true} session={session} />
			{next === null ? null : <LaterRound later={later} />}
		</section>
	);
}

/** The way to the session of the next round once the agent made it. */
function LaterRound({ later }: { readonly later: Later | null }) {
	const { t } = useMessages(messages);
	const linkHref = useLinkHref();
	if (later === null) return <p className={styles.label}>{t("noRoundYet")}</p>;
	return (
		<p>
			<Link data-walkr-later="" href={linkHref(walkrPath({ kind: "session", id: later.id }))}>
				{t("laterRound", later.round)}
			</Link>
		</p>
	);
}
