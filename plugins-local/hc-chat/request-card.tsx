// One question or permission that waits, styled after servr's `QuestionCard.svelte` and `.request` card. An answer goes
// out only with the owner's own press on this card, after the 600 ms settle window when the words change.

import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { type MouseEvent, useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState } from "react";
import { messages } from "./messages.ts";
import type { Outcome, Question, Request, RequestAnswer } from "./own.ts";
import { PermissionCard } from "./permission-card.tsx";
import styles from "./request-card.module.css";
import { Questions } from "./row-view.tsx";
import { Icon } from "./sprite.tsx";
import { outcomeText } from "./words.ts";

/** How long a card with new words takes no press: one that was meant for the words before must not answer these. */
const SETTLE_MS = 600;

/** The longest typed answer in characters: the bridge's limit. */
const TYPED_MAX = 2000;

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
	threadHref,
	openThreadAddress,
	onOpenThread,
	onUnmountFocused,
}: {
	readonly request: Request;
	/** The picks so far, by the question's place. They live above the card: a lost link takes the card away. */
	readonly picks: readonly Pick[];
	readonly onPick: (picks: readonly Pick[], at: number) => void;
	/** Whether an answer of this page is on its way. */
	readonly sending: boolean;
	/** What came of the last answer to this request. */
	readonly outcome: Outcome | undefined;
	readonly onAnswer: (answer: Answer) => void;
	/** When rendered inline in the inbox, links to the full thread beside `Send answer`. */
	readonly threadHref?: string;
	/** Address tag for the `Open thread` link so Back can return focus to it. */
	readonly openThreadAddress?: string;
	readonly onOpenThread?: (event: MouseEvent<HTMLAnchorElement>) => void;
	/** Called if this card unmounts while still holding focus after the owner submitted an answer. */
	readonly onUnmountFocused?: () => void;
}) {
	const { t } = useMessages(messages);
	const cardRef = useRef<HTMLElement>(null);
	const statusRef = useRef<HTMLOutputElement>(null);
	/** True only while focus originated inside this card when the owner pressed Send/Allow/Deny. */
	const keepFocus = useRef(false);
	const notifyUnmountFocused = useEffectEvent(() => onUnmountFocused?.());
	// What the card shows to read. The bridge can give other words under the same `id`: the pause starts again then.
	const [read, setRead] = useState(request);
	const [settledOn, setSettledOn] = useState<Request>();
	if (!readsAs(read, request)) setRead(request);
	useEffect(() => {
		const timer = setTimeout(() => setSettledOn(read), SETTLE_MS);
		return () => clearTimeout(timer);
	}, [read]);
	useEffect(() => {
		const onFocusIn = (event: FocusEvent) => {
			if (!keepFocus.current) return;
			const target = event.target;
			if (target instanceof Node && !(cardRef.current?.contains(target) ?? false)) {
				keepFocus.current = false;
			}
		};
		document.addEventListener("focusin", onFocusIn);
		return () => document.removeEventListener("focusin", onFocusIn);
	}, []);
	useLayoutEffect(() => {
		if (!keepFocus.current) return;
		const active = document.activeElement;
		const stillHere = active === null || active === document.body || (cardRef.current?.contains(active) ?? false);
		if (!stillHere) {
			keepFocus.current = false;
			return;
		}
		if (sending || outcome !== undefined) {
			statusRef.current?.focus();
			if (!sending && outcome?.result === "refused") keepFocus.current = false;
		}
	}, [sending, outcome]);
	useLayoutEffect(() => {
		const card = cardRef.current;
		return () => {
			if (!keepFocus.current) return;
			const active = document.activeElement;
			if (active === null || active === document.body || card?.contains(active)) {
				// Run after React finishes any DOM reordering on the same commit so `insertBefore` cannot blur the link.
				queueMicrotask(() => {
					const after = document.activeElement;
					if (after === null || after === document.body) notifyUnmountFocused();
				});
			}
		};
	}, []);
	const submit = (given: Answer) => {
		keepFocus.current = cardRef.current?.contains(document.activeElement) ?? false;
		onAnswer(given);
	};
	const settled = settledOn === read;
	const { decisions, questions } = request;
	// An answer that can have gone out is never followed by a second one from here.
	const open = outcome === undefined || outcome.result === "refused";
	const asks = request.kind === "question" && decisions.includes("accept") && questions.length > 0;
	const all = questions.map((_question, index) => picks[index] ?? NOTHING);
	// A kept pick with `other: true` and blank text does not block sending when an option is selected.
	const complete = all.every(
		({ options, other, text }) => (other && isTyped(text)) || (options.length > 0 && (!other || text.trim() === "")),
	);
	const tone =
		outcome === undefined
			? undefined
			: outcome.result === "accepted"
				? "ok"
				: outcome.result === "refused"
					? "bad"
					: "warn";
	if (asks) {
		const first = questions[0]!;
		return (
			<section
				aria-busy={sending}
				aria-label={t("question")}
				className={styles.q}
				data-hc-request={request.kind}
				ref={cardRef}
			>
				<div className={styles.qHead}>
					<p className={styles.qEyebrow}>
						<span aria-hidden="true" className={styles.qLamp}>
							<Icon name="q" />
						</span>
						<b>{t("asksYou")}</b>
						{questions.length > 1 ? (
							<span className={styles.qCount}>{t("questionsCount", questions.length)}</span>
						) : null}
					</p>
					<h4>
						{first.header === "" ? null : <span className={styles.tag}>{first.header}</span>}
						{first.text}
					</h4>
					{first.multi ? <p className={`${styles.subHint} ${styles.inHead}`}>{t("pickOneOrMore")}</p> : null}
				</div>
				{questions.map((question, index) => (
					<Asked
						disabled={sending || !open}
						freeText={request.freeText}
						isFirst={index === 0}
						// The questions of one request never change their order.
						// biome-ignore lint/suspicious/noArrayIndexKey: two questions can have the same text
						key={index}
						onPick={(pick) => onPick(all.with(index, pick), index)}
						pick={all[index] ?? NOTHING}
						question={question}
					/>
				))}
				<div className={styles.qFoot}>
					{open ? (
						<div className={styles.qActions}>
							<button
								className={`${styles.bevel} ${styles.bevelPrimary} ${styles.qSend}`}
								data-hc-decision="accept"
								disabled={!settled || !complete || sending}
								onClick={() => submit({ decision: "accept", answers: answersOf(questions, all) })}
								type="button"
							>
								{t("sendAnswer")}
							</button>
						</div>
					) : null}
					{threadHref === undefined ? null : (
						<a
							className={styles.threadLink}
							data-hc-open-thread={openThreadAddress}
							href={threadHref}
							onClick={onOpenThread}
						>
							{t("openThread")}
							<Icon name="chev" size="small" />
						</a>
					)}
					{sending ? (
						<output className={styles.qStatus} ref={statusRef} tabIndex={-1}>
							{t("sending")}
						</output>
					) : outcome === undefined ? null : (
						<output className={styles.qStatus} data-tone={tone} ref={statusRef} tabIndex={-1}>
							{answerText(outcome, t)}
						</output>
					)}
				</div>
			</section>
		);
	}
	return (
		<section className={styles.request} data-hc-request={request.kind} ref={cardRef}>
			<header className={styles.requestHead}>
				<b>
					{t(
						request.kind === "auth" ? "loginBadge" : request.kind === "question" ? "question" : "permissionBadge",
					)}
				</b>
				{request.tool === "" ? null : <span>{request.tool}</span>}
			</header>
			{request.kind === "auth" ? (
				<p className={styles.requestSummary}>{request.summary || t("loginInTerminal")}</p>
			) : null}
			{request.kind !== "auth" && request.summary !== "" ? (
				<p className={styles.requestSummary}>{request.summary}</p>
			) : null}
			{questions.length > 0 ? (
				<div className={styles.asked}>
					<Questions questions={questions} />
				</div>
			) : null}
			<PermissionCard
				disabled={!settled || sending}
				onDecide={(decision) => submit({ decision, answers: [] })}
				open={open}
				request={request}
			/>
			{sending ? (
				<div className={styles.decisions}>
					<output className={styles.qStatus} ref={statusRef} tabIndex={-1}>
						{t("sending")}
					</output>
				</div>
			) : outcome === undefined ? null : (
				<div className={styles.decisions}>
					<output className={styles.qStatus} data-tone={tone} ref={statusRef} tabIndex={-1}>
						{answerText(outcome, t)}
					</output>
				</div>
			)}
		</section>
	);
}

/** Whether `request` renders an editable typed-answer field in `RequestCard`. */
export function showsTypedField(request: Request): boolean {
	return (
		request.kind === "question" &&
		request.decisions.includes("accept") &&
		request.questions.length > 0 &&
		request.freeText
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

/** One question with its servr option cards. */
function Asked({
	question,
	pick,
	onPick,
	freeText,
	disabled,
	isFirst,
}: {
	readonly question: Question;
	readonly pick: Pick;
	readonly onPick: (pick: Pick) => void;
	readonly freeText: boolean;
	readonly disabled: boolean;
	readonly isFirst: boolean;
}) {
	const { t } = useMessages(messages);
	const groupName = useId();
	const toggle = (place: number) => {
		if (question.multi) {
			const has = pick.options.includes(place);
			onPick({
				...pick,
				options: has ? pick.options.filter((item) => item !== place) : [...pick.options, place],
			});
		} else {
			// Keep typed text in `pick.text` (shown struck through) so switching options never drops what the owner wrote.
			onPick({ ...pick, options: [place], other: false });
		}
	};
	const typeText = (value: string) => {
		const typed = value.trim() !== "";
		onPick({
			options: typed && !question.multi ? [] : pick.options,
			other: typed,
			text: value,
		});
	};
	// Any retained text that will not be sent (`other === false`) is shown struck through, also on multi-select.
	const otherOff = !pick.other && pick.text.trim() !== "";
	return (
		<fieldset className={styles.fieldset} disabled={disabled}>
			{isFirst ? null : (
				<>
					<h4 className={styles.qNext}>
						{question.header === "" ? null : <span className={styles.tag}>{question.header}</span>}
						{question.text}
					</h4>
					{question.multi ? <p className={styles.subHint}>{t("pickOneOrMore")}</p> : null}
				</>
			)}
			<ol
				aria-label={question.header || question.text || t("question")}
				className={question.multi ? `${styles.opts} ${styles.multi}` : styles.opts}
				role={question.multi ? "group" : "radiogroup"}
			>
				{question.options.map((option, place) => {
					const checked = pick.options.includes(place);
					return (
						// biome-ignore lint/suspicious/noArrayIndexKey: two options can have the same label
						<li className={styles.optItem} key={place}>
							<label className={checked ? `${styles.opt} ${styles.picked}` : styles.opt}>
								<input
									checked={checked}
									className={styles.pickInput}
									data-hc-choice={`${place}`}
									disabled={disabled}
									name={question.multi ? undefined : groupName}
									onChange={() => toggle(place)}
									type={question.multi ? "checkbox" : "radio"}
								/>
								<span aria-hidden="true" className={styles.pick} />
								<span className={styles.optBody}>
									<b className={styles.optLabel}>{option.label}</b>
									{option.description === "" ? null : (
										<small className={styles.optDesc}>{option.description}</small>
									)}
								</span>
							</label>
						</li>
					);
				})}
			</ol>
			{freeText ? (
				<textarea
					aria-label={t("otherAnswer")}
					className={otherOff ? `${styles.qOther} ${styles.qOtherOff}` : styles.qOther}
					data-hc-typed=""
					disabled={disabled}
					maxLength={TYPED_MAX}
					onChange={(event) => typeText(event.currentTarget.value)}
					placeholder={question.multi ? t("otherOptional") : t("other")}
					rows={2}
					value={pick.text}
				/>
			) : null}
		</fieldset>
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
		text: other && isTyped(text) ? text : null,
	}));
}
