// One question or permission that waits: with the answers that the program takes here, or as text when only the terminal
// answers it. An answer goes out only with the owner's own press on this card.

import { Button, Checkbox, Fieldset, Radio, SelectionControlAndLabel, TextArea } from "@earendil-works/elanor-react";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useState } from "react";
import { messages } from "./messages.ts";
import type { Outcome, Question, Request, RequestAnswer } from "./own.ts";
import { PermissionCard } from "./permission-card.tsx";
import styles from "./request-card.module.css";
import { Questions } from "./row-view.tsx";
import { outcomeText } from "./words.ts";

/** How long a card with new words takes no press: one that was meant for the words before must not answer these. */
const SETTLE_MS = 600;

/** The longest typed answer in characters: the bridge's limit. */
const TYPED_MAX = 2000;

/** The value of the choice "another answer" beside the places of the options. */
const OTHER = "other";

/** What an owner picked for one question: options by their place, and the typed text when `other` is on. */
export type Pick = { readonly options: readonly number[]; readonly other: boolean; readonly text: string };

const NOTHING: Pick = { options: [], other: false, text: "" };

/** An owner's answer, without the names of what it answers. */
export type Answer = { readonly decision: string; readonly answers: RequestAnswer["answers"] };

/** The card of `request`. */
export function RequestCard({
	request,
	picks,
	onPick,
	sending,
	outcome,
	onAnswer,
}: {
	readonly request: Request;
	/** The picks so far, by the question's place. They live above the card: a lost link takes the card away. */
	readonly picks: readonly Pick[];
	readonly onPick: (picks: readonly Pick[]) => void;
	/** Whether an answer of this page is on its way. */
	readonly sending: boolean;
	/** What came of the last answer to this request. */
	readonly outcome: Outcome | undefined;
	readonly onAnswer: (answer: Answer) => void;
}) {
	const { t } = useMessages(messages);
	// What the card shows to read. The bridge can give other words under the same `id`: the pause starts again then.
	const [read, setRead] = useState(request);
	const [settledOn, setSettledOn] = useState<Request>();
	if (!readsAs(read, request)) setRead(request);
	useEffect(() => {
		const timer = setTimeout(() => setSettledOn(read), SETTLE_MS);
		return () => clearTimeout(timer);
	}, [read]);
	const settled = settledOn === read;
	const { decisions, questions } = request;
	// An answer that can have gone out is never followed by a second one from here.
	const open = outcome === undefined || outcome.result === "refused";
	const asks = request.kind === "question" && decisions.includes("accept") && questions.length > 0;
	const all = questions.map((_question, index) => picks[index] ?? NOTHING);
	const complete = all.every(({ options, other, text }) => (other ? isTyped(text) : options.length > 0));
	return (
		<div className={styles.request} data-hc-request={request.kind}>
			{asks ? (
				questions.map((question, index) => (
					<Asked
						disabled={sending || !open}
						freeText={request.freeText}
						// The questions of one request never change their order.
						// biome-ignore lint/suspicious/noArrayIndexKey: two questions can have the same text
						key={index}
						onPick={(pick) => onPick(all.with(index, pick))}
						pick={all[index] ?? NOTHING}
						question={question}
					/>
				))
			) : (
				<>
					<p>{request.summary}</p>
					<Questions questions={questions} />
					<PermissionCard
						disabled={!settled || sending}
						onDecide={(decision) => onAnswer({ decision, answers: [] })}
						open={open}
						request={request}
					/>
				</>
			)}
			{asks && open ? (
				<div className={styles.decisions}>
					<Button
						data-hc-decision="accept"
						disabled={!settled || !complete}
						onClick={() => onAnswer({ decision: "accept", answers: answersOf(questions, all) })}
						pending={sending}
					>
						{t("sendAnswer")}
					</Button>
				</div>
			) : null}
			{sending ? <p>{t("sending")}</p> : null}
			{outcome === undefined || sending ? null : <p>{answerText(outcome, t)}</p>}
		</div>
	);
}

/** Whether an owner reads the same in both: what they pick, press and are told belongs to these words, not to the `id`. */
export function readsAs(a: Request, b: Request): boolean {
	return (
		a.id === b.id &&
		a.kind === b.kind &&
		a.summary === b.summary &&
		a.tool === b.tool &&
		a.arg === b.arg &&
		a.argCut === b.argCut &&
		a.questions.length === b.questions.length &&
		a.questions.every((question, index) => {
			const other = b.questions[index];
			return other !== undefined && asksAs(question, other);
		})
	);
}

function asksAs(a: Question, b: Question): boolean {
	return (
		a.header === b.header &&
		a.text === b.text &&
		a.multi === b.multi &&
		a.options.length === b.options.length &&
		a.options.every(({ label, description }, place) => {
			const other = b.options[place];
			return label === other?.label && description === other.description;
		})
	);
}

/** What came of an answer, in words. */
export function answerText(outcome: Outcome, t: Parameters<typeof outcomeText>[1]): string {
	switch (outcome.result) {
		case "accepted":
			return t("answered");
		case "refused":
			return t("notSent", outcomeText(outcome, t));
		case "unconfirmed":
			return t("answerUnsure", outcomeText(outcome, t));
	}
}

/** One question with its choices. */
function Asked({
	question,
	pick,
	onPick,
	freeText,
	disabled,
}: {
	readonly question: Question;
	readonly pick: Pick;
	readonly onPick: (pick: Pick) => void;
	readonly freeText: boolean;
	readonly disabled: boolean;
}) {
	const { t } = useMessages(messages);
	const choices = question.options.map(({ label, description }, place) => ({
		value: `${place}`,
		words: (
			<>
				{label}
				{description === "" ? null : <span className={styles.description}> {description}</span>}
			</>
		),
	}));
	if (freeText) choices.push({ value: OTHER, words: <>{t("otherAnswer")}</> });
	const picked = [...pick.options.map(String), ...(pick.other ? [OTHER] : [])];
	const choose = (values: readonly string[]) =>
		onPick({
			...pick,
			options: values.filter((value) => value !== OTHER).map(Number),
			other: values.includes(OTHER),
		});
	const label = question.header || t("question");
	const rows = choices.map(({ value, words }) => (
		<SelectionControlAndLabel
			control={
				question.multi ? (
					<Checkbox.Root data-hc-choice={value} value={value}>
						<Checkbox.Indicator />
					</Checkbox.Root>
				) : (
					<Radio.Root data-hc-choice={value} value={value}>
						<Radio.Indicator />
					</Radio.Root>
				)
			}
			key={value}
		>
			<span>{words}</span>
		</SelectionControlAndLabel>
	));
	return (
		<Fieldset.Root className={styles.asked} disabled={disabled}>
			<p className={styles.header}>{label}</p>
			<p>{question.text}</p>
			{question.multi ? (
				<Checkbox.Group
					aria-label={question.text}
					className={styles.choices}
					disabled={disabled}
					onValueChange={choose}
					value={picked}
				>
					{rows}
				</Checkbox.Group>
			) : (
				<Radio.Group
					aria-label={question.text}
					className={styles.choices}
					disabled={disabled}
					onValueChange={(value: string) => choose([value])}
					value={picked[0] ?? ""}
				>
					{rows}
				</Radio.Group>
			)}
			{pick.other ? (
				<TextArea
					aria-label={t("otherAnswer")}
					className={styles.typed}
					data-hc-typed=""
					disabled={disabled}
					maxLength={TYPED_MAX}
					onValueChange={(text: string) => onPick({ ...pick, text })}
					rows={2}
					value={pick.text}
				/>
			) : null}
		</Fieldset.Root>
	);
}

function isTyped(text: string): boolean {
	return text.trim() !== "" && [...text].length <= TYPED_MAX;
}

/** The answers in the bridge's terms: the labels in the order of the options. */
function answersOf(questions: readonly Question[], picks: readonly Pick[]): Answer["answers"] {
	return picks.map(({ options, other, text }, question) => ({
		question,
		selected: options.toSorted((a, b) => a - b).flatMap((place) => questions[question]?.options[place]?.label ?? []),
		text: other ? text : null,
	}));
}
