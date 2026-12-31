// The changes that an answer proposes, one ticket after the other, with the old and the new value beside each other.
// The first button is the same element at each step, so a person can press Enter for one ticket after the other.

import { Button } from "@earendil-works/elanor-react";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { type KeyboardEvent, type MouseEvent, type RefObject, useEffect, useRef, useState } from "react";
import { overNow, wordsOf } from "./changes.ts";
import styles from "./chat.module.css";
import { type PressOf, usePresses } from "./chat-press.ts";
import {
	type Changed,
	changedOf,
	hasMove,
	isOver,
	type Line,
	nameOf,
	progressOf,
	type Step,
	sentOf,
	ticketOn,
} from "./chat-steps.ts";
import { TypeMarked } from "./marks.tsx";
import { messages } from "./messages.ts";
import type { ChangeName, StepIs } from "./messages-chat.ts";
import { NewTicketWindow, useFilling } from "./new-ticket.tsx";
import type { Board, Column, Ticket } from "./own.ts";
import { PublicNote } from "./public-note.tsx";

/** One press is one click, or one key that was up before: the next thing under the finger is one that nobody read yet. */
const oneByOne = (act: () => void) => ({
	onClick: (event: MouseEvent) => {
		if (event.detail <= 1) act();
	},
	onMouseDown: (event: MouseEvent) => {
		// The second press of a double click would take the focus back from what the first one brought.
		if (event.detail > 1) event.preventDefault();
	},
	onKeyDown: (event: KeyboardEvent) => {
		if (event.repeat) event.preventDefault();
	},
});

const dayFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

/** What the changes get of the answer around them. */
export type ChangesProps = PressOf & {
	/** The question of these changes. */
	readonly chat: string;
	readonly steps: readonly Step[];
	readonly onOpen: (key: string) => void;
	/** The last step is over: the focus goes on from here. */
	readonly onEnd: () => void;
};

/** The step of now with its buttons, and how far all of them are. */
export function ChangesView(props: ChangesProps) {
	const { chat, steps, board, held, stateAt, mark, onOpen, onEnd } = props;
	const { t } = useMessages(messages);
	const presses = usePresses(props);
	const fill = useFilling(board);
	const row = useRef<HTMLDivElement>(null);
	const first = useRef<HTMLButtonElement>(null);
	const [isFormOpen, setFormOpen] = useState(false);
	const progress = progressOf(steps, board, stateAt);
	const at = progress.findIndex((is) => is === "now" || is === "unknown");
	const step = steps[at];
	const ticket = step?.kind === "ticket" ? ticketOn(board, step.key) : undefined;
	const isGone = step?.kind === "ticket" && ticket === undefined;
	// While it is on its way it is no lost one yet, and one that left the board can't be sent again.
	const isUnknown = progress[at] === "unknown" && !presses.isSending && !isGone;

	/** The step that the person pressed on last. Its end brings the focus to the next one, unless they are elsewhere. */
	const pressed = useRef<number>(null);
	useEffect(() => {
		// A step can also end by a change in Jira: that is no reason to take the focus.
		if (pressed.current === null || pressed.current === at) return;
		pressed.current = null;
		if (isElsewhere(row)) return;
		if (at === -1) onEnd();
		else first.current?.focus();
	}, [at, onEnd]);
	// The form leaves the page at once and gives the focus back to nobody.
	useEffect(() => {
		if (!isFormOpen) return;
		return () => (first.current === null ? onEnd() : first.current.focus());
	}, [isFormOpen, onEnd]);

	const list = (
		<ul aria-label={t("stepsLabel")} className={styles.steps}>
			{steps.map((one, index) => (
				<StepState
					is={index === at && !isUnknown ? "now" : (progress[index] ?? "waits")}
					key={one.kind === "new" ? one.at : one.key}
					sent={one.kind === "new" ? "" : t("stepSent", sentOf(one.lines, ticketOn(board, one.key), stateAt))}
					step={one}
				/>
			))}
		</ul>
	);
	const note =
		presses.note === undefined ? null : presses.note.publicAt !== undefined ? (
			<PublicNote site={presses.note.publicAt} ticketKey={presses.note.key} />
		) : (
			<p className={styles.note} data-jb-step-note="" data-tone={presses.note.isBad ? "bad" : "warn"}>
				{`${presses.note.key}: ${presses.note.text}`}
			</p>
		);

	if (step === undefined) {
		const count = (what: StepIs) => progress.filter((is) => is === what).length;
		return (
			<div className={styles.changes} data-jb-steps="over" ref={row}>
				{note}
				<output>{t("stepsEnd", count("done"), count("part"), count("skipped"))}</output>
				{list}
			</div>
		);
	}

	const lines = step.kind === "ticket" ? step.lines : [];
	const waiting = lines.filter((line) => !isOver(line, ticket, stateAt));
	const isAsked = step.kind === "ticket" && presses.isAsked(step.key);
	const changed = isAsked && ticket !== undefined ? changedOf(board, ticket, lines, stateAt) : [];
	const sent = sentOf(lines, ticket, stateAt);
	const isInPart = sent.done.length > 0 || (sent.lost.length > 0 && sent.left.length > 0);
	// Another page can have sent the move since Jira named the ways: then only "Send it again" sends it once more.
	const isWayOpen =
		!isUnknown && step.kind === "ticket" && presses.ways?.key === step.key && hasMove(lines, ticket, stateAt);
	const ways = isWayOpen ? (presses.ways?.ways ?? []) : [];
	const onSkip = () => {
		pressed.current = at;
		presses.skip(step);
	};
	const onFirst = () => {
		if (isGone) return onSkip();
		pressed.current = at;
		if (step.kind === "ticket") return isUnknown ? onOpen(step.key) : void presses.press(step);
		if (fill(`${chat}:${step.at}`, step.change)) setFormOpen(true);
		else presses.say({ key: t("stepNew"), isBad: false, text: t("stepNewDraft") });
	};
	const firstWords = () => {
		if (isGone) return t("stepSkip");
		if (step.kind === "new") return t("stepForm");
		if (isUnknown) return t("stepOpen");
		if (waiting.every(({ change }) => change.kind === "move")) return t("stepMove");
		return t(waiting.every(({ change }) => change.kind === "comment") ? "stepComment" : "stepChange");
	};
	return (
		<div className={styles.changes} data-jb-steps={isUnknown ? "unknown" : "now"} ref={row}>
			<div aria-live="polite" className={styles.stepTop}>
				{note}
				{isUnknown ? (
					<p className={styles.note} data-jb-step-unknown="" data-tone="warn">
						{t("stepUnknown", step.kind === "ticket" ? step.key : "")}
					</p>
				) : null}
				{changed.length > 0 && step.kind === "ticket" ? (
					<ChangedNote changed={changed} row={row} sent={t("stepSent", sent)} ticketKey={step.key} />
				) : isInPart && !presses.isSending ? (
					<p data-jb-step-sent="">{t("stepSent", sent)}</p>
				) : null}
				<div className={styles.stepHead}>
					{steps.length === 1 ? null : <b>{t("stepOf", at + 1, steps.length)}</b>}
					{step.kind === "new" ? (
						<span>{t("stepNew")}</span>
					) : (
						<>
							{ticket === undefined ? null : <TypeMarked type={ticket.type} />}
							<span className={styles.key}>{step.key}</span>
							<span className={styles.title}>{ticket?.summary ?? ""}</span>
						</>
					)}
				</div>
				{step.kind === "new" ? (
					<NewLines board={board} step={step} />
				) : ticket === undefined ? (
					<p>{isInPart ? t("stepGone", step.key) : `${t("stepGone", step.key)} ${t("stepSent", sent)}`}</p>
				) : (
					<dl className={styles.values}>
						{waiting.map((line) => (
							<LineView board={board} isLive={isAsked} key={line.at} line={line} ticket={ticket} />
						))}
					</dl>
				)}
			</div>
			{ways.length === 0 ? null : (
				<fieldset className={styles.ways}>
					<legend>{t("stepWay")}</legend>
					{ways.map((way) => (
						<Button
							data-jb-step-way={way.id}
							disabled={way.needs.length > 0}
							hierarchy="secondary"
							key={way.id}
							{...oneByOne(() => {
								pressed.current = at;
								if (step.kind === "ticket") void presses.press(step, way.id);
							})}
						>
							{way.needs.length > 0 ? `${way.name} (${t("chooseWayNeeds", way.needs)})` : way.name}
						</Button>
					))}
				</fieldset>
			)}
			<div className={styles.stepButtons}>
				{isGone ? null : (
					<Button data-jb-step-skip="" disabled={presses.isSending} hierarchy="secondary" {...oneByOne(onSkip)}>
						{t("stepSkip")}
					</Button>
				)}
				{isUnknown && step.kind === "ticket" ? (
					<Button data-jb-step-again="" hierarchy="secondary" {...oneByOne(() => void presses.press(step))}>
						{t("stepAgain")}
					</Button>
				) : null}
				<Button
					data-jb-step-press=""
					hierarchy="primary"
					{...oneByOne(onFirst)}
					pending={presses.isSending}
					ref={first}
				>
					{firstWords()}
				</Button>
			</div>
			{steps.length === 1 ? null : list}
			{step.kind === "new" ? (
				<NewTicketWindow
					board={board}
					held={held}
					onEnd={(isMade) => {
						if (isMade) void mark(step.at, "done");
						setFormOpen(false);
					}}
					open={isFormOpen}
				/>
			) : null}
		</div>
	);
}

/** Whether the person is at another place of the page than in `row`: then the focus stays there. */
function isElsewhere(row: RefObject<HTMLElement | null>): boolean {
	const focused = document.activeElement;
	return focused !== null && focused !== document.body && row.current?.contains(focused) !== true;
}

/** Both states of what somebody else changed since the answer came. */
function ChangedNote({
	ticketKey,
	changed,
	sent,
	row,
}: {
	readonly ticketKey: string;
	readonly changed: readonly Changed[];
	/** What of the ticket went to Jira, in words. */
	readonly sent: string;
	readonly row: RefObject<HTMLElement | null>;
}) {
	const { t } = useMessages(messages);
	const note = useRef<HTMLDivElement>(null);
	const values = changed.map(({ is }) => is).join("\n");
	// The button that brought it would send over a value that nobody read: Enter does nothing here.
	// biome-ignore lint/correctness/useExhaustiveDependencies: again for each other value.
	useEffect(() => {
		if (!isElsewhere(row)) note.current?.focus();
	}, [values]);
	return (
		<div className={styles.note} data-jb-step-changed="" data-tone="warn" ref={note} tabIndex={-1}>
			<b>{t("stepChanged", ticketKey)}</b>
			{changed.map(({ line, is }) => (
				<p key={line.at}>
					{t("stepChangedWas", nameOf(line.change), line.was || t("stepNone"), is || t("stepNone"))}
				</p>
			))}
			<p>{`${sent} ${t("stepChangedAsk")}`}</p>
		</div>
	);
}

/** One value: the old and the new one. `isLive`: with the old one of now. */
function LineView({
	board,
	ticket,
	line,
	isLive,
}: {
	readonly board: Board;
	readonly ticket: Ticket;
	readonly line: Line;
	readonly isLive: boolean;
}) {
	const { t } = useMessages(messages);
	const change = isLive ? overNow(ticket, line.change) : line.change;
	const words = wordsOf(board, change);
	const name = nameOf(change);
	if (change.kind === "comment") {
		return (
			<div className={styles.long}>
				<dt>{t("stepField", name)}</dt>
				<dd className={styles.words}>{change.text}</dd>
			</div>
		);
	}
	const columnOf = (words: string | undefined) =>
		change.kind === "move" ? board.columns.find((one) => one.name === words) : undefined;
	return (
		<div className={name === "summary" ? styles.long : styles.short} data-jb-step-line={name}>
			<dt>{t("stepField", name)}</dt>
			<dd className={styles.pair}>
				<Value column={columnOf(words.was)} name={name} text={words.was ?? line.was} />
				<span aria-label={t("stepBecomes")} role="img">
					→
				</span>
				<Value column={columnOf(words.now)} name={name} text={words.now ?? line.now} />
			</dd>
		</div>
	);
}

function Value({
	name,
	text,
	column,
}: {
	readonly name: ChangeName;
	readonly text: string;
	readonly column: Column | undefined;
}) {
	const { t } = useMessages(messages);
	const words = name === "due" && text !== "" ? dayFormat.format(new Date(`${text}T00:00`)) : text;
	return (
		<span className={styles.value} data-none={text === "" ? "" : undefined} data-stage={column?.stage}>
			{words || t("stepNone")}
		</span>
	);
}

/** What the form of a new ticket gets. */
function NewLines({ board, step }: { readonly board: Board; readonly step: Extract<Step, { kind: "new" }> }) {
	const { t } = useMessages(messages);
	const { type, title, epic } = step.change;
	const its = board.types.find((one) => one.id === type);
	return (
		<>
			<p className={styles.stepHead}>
				{its === undefined ? null : <TypeMarked type={its} />}
				<span className={styles.title}>{title}</span>
				{epic === null ? null : (
					<span className={styles.key}>{board.epics.find((one) => one.key === epic)?.name ?? epic}</span>
				)}
			</p>
			<p className={styles.quiet}>{t("stepNewWhy")}</p>
		</>
	);
}

function StepState({
	step,
	is,
	sent,
}: {
	readonly step: Step;
	readonly is: StepIs;
	/** What of the ticket went to Jira, in words. */
	readonly sent: string;
}) {
	const { t } = useMessages(messages);
	return (
		<li data-is={is} data-jb-step={step.kind === "new" ? "new" : step.key}>
			{`${step.kind === "new" ? t("stepNew") : step.key} ${t("stepIs", is)}${is === "part" ? `. ${sent}` : ""}`}
		</li>
	);
}
