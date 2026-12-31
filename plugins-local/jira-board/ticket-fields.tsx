// Ticket fields: daily editable controls one below the other, quiet metadata below, and per-field outcome feedback.

import { Button, IconButton, Link } from "@earendil-works/elanor-react";
import {
	CheckIcon,
	CloseSmallIcon,
	EditIcon,
	ExpandMoreIcon,
	Menu,
	Popover,
	useAction,
	useMessages,
	usePopup,
} from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useEffect, useState } from "react";
import { BlocksView, safeHref } from "./blocks-view.tsx";
import { calendarDays } from "./board-logic.ts";
import { type Entered, type TypedField, useDraft, useFieldDraft, useNamedDrafts } from "./draft.ts";
import { entryOf, type FaultKind, faultOf, fieldValueOf, inputText, shownIn, textOf, wordsOf } from "./entered.ts";
import { FieldEditor, hasWords, LockedDraft, OtherValue } from "./field-editor.tsx";
import { type HeldBoard, type HeldTicket, hidesOf, useOnline } from "./hold.ts";
import look from "./look.module.css";
import { EpicMark, PersonMark, PriorityMark, TypeMarked } from "./marks.tsx";
import { messages } from "./messages.ts";
import { Control, EpicChoice, epicsFor } from "./new-ticket-fields.tsx";
import { wordsFor } from "./new-ticket-parts.tsx";
import type {
	Board,
	Details,
	Edit,
	EditField,
	FieldKind,
	FieldValue,
	Outcome,
	Person,
	Priority,
	ShownValue,
	Transition,
} from "./own.ts";
import { PeopleChoice } from "./people-choice.tsx";
import styles from "./ticket.module.css";
import { type Ended, type JiraT, sendEdit, siteSeen, useWrite, whyNot } from "./use-write.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const fullDateTimeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
const dayFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
const timeFormat = new Intl.DateTimeFormat(undefined, { timeStyle: "short" });

/**
 * Short relative time for timestamps, with the full date and time for `title`; the date alone when it is older than a week,
 * and with its time when it is still to come.
 */
export function formatRelativeTime(
	at: number,
	t: JiraT,
	now: number = Date.now(),
): { readonly label: string; readonly full: string } {
	const when = new Date(at);
	const full = fullDateTimeFormat.format(when);
	// The clocks of two computers differ a little. All else in the future is a plan.
	if (at - now > MINUTE) return { label: full, full };
	const diff = Math.max(0, now - at);
	if (diff < MINUTE) return { label: t("ticketTimeNow"), full };
	if (diff < HOUR) return { label: t("ticketTimeMinutesAgo", Math.floor(diff / MINUTE)), full };
	const days = calendarDays(at, now);
	// A day on which the clocks go back has 25 hours.
	if (diff < DAY || days === 0) return { label: t("ticketTimeHoursAgo", Math.floor(diff / HOUR)), full };
	if (days === 1) return { label: t("ticketTimeYesterday"), full };
	if (days < 7) return { label: t("ticketTimeDaysAgo", days), full };
	return { label: dayFormat.format(when), full };
}

/** Thin bottom progress or "Taken" confirmation line matching design.md. */
export function FieldLine({ saving, taken }: { readonly saving: boolean; readonly taken: number }) {
	if (!saving && taken === 0) return null;
	return (
		<span aria-hidden="true" className={styles.fieldLineTrack}>
			<span
				className={styles.fieldLine}
				data-state={saving ? "pending" : "taken"}
				key={saving ? "pending" : taken}
			/>
		</span>
	);
}

/** Why the last press did not do it. After a lost link the ticket is read again, and then its value says what became of it. */
function useReason(ticket: HeldTicket) {
	const { t } = useMessages(messages);
	const isOnline = useOnline();
	const { overlap } = useAction(ticket);
	const { plain } = ticket;
	const { now } = ticket.data;
	const readAt = now.kind === "ticket" ? now.at : null;
	const [reason, setReason] = useState<{ readonly text: string; readonly lostAt: number | null }>();
	const isLost = reason !== undefined && reason.lostAt !== null;
	if (isLost && reason.lostAt !== readAt) setReason(undefined);
	useEffect(() => {
		if (isLost && isOnline) void overlap((ctx) => plain.again(ctx));
	}, [isLost, isOnline, overlap, plain]);
	return {
		error: reason?.text,
		clear: () => setReason(undefined),
		/** Keeps why `ended` is not done, and answers whether it is. */
		keep: (ended: Ended<Outcome>): boolean => {
			const text = whyNot(ended, t);
			setReason(text === undefined ? undefined : { text, lostAt: ended.kind === "lost" ? readAt : null });
			return text === undefined;
		},
	};
}

/** A choice that is a press by itself: the edit goes at once, and the reason stays when Jira did not take it. */
function usePick(held: HeldBoard, ticket: HeldTicket, key: string) {
	const write = useWrite(held);
	const { error, clear, keep } = useReason(ticket);
	const [taken, setTaken] = useState(0);
	const pick = async (edit: Edit): Promise<Ended<Outcome>> => {
		clear();
		setTaken(0);
		const ended = await sendEdit(write, held, ticket, key, edit);
		if (keep(ended)) setTaken((count) => count + 1);
		return ended;
	};
	return { error, clear, taken, isSending: write.pending, pick };
}

/** The value that stood there when the popup opened: the person chose against that one. */
function useSeen<T>(isOpen: boolean, value: T): T {
	const [seen, setSeen] = useState(value);
	if (!isOpen && seen !== value) setSeen(value);
	return isOpen ? seen : value;
}

/** Daily editable fields, each with its name beside it, followed by a quiet block of read-only metadata. */
export function TicketFields({
	held,
	board,
	ticket: read,
	details,
	readAt,
	onOpen,
}: {
	readonly held: HeldBoard;
	readonly board: Board;
	readonly ticket: HeldTicket;
	readonly details: Details;
	/** When Jira gave `details`. */
	readonly readAt: number;
	readonly onOpen: (key: string | null) => void;
}) {
	const { t } = useMessages(messages);
	const { ticket } = details;
	const boardEpic = board.epics.find((one) => one.key === details.epic?.key);
	const boardKeys = new Set(board.tickets.map((one) => one.key));
	const timeText = formatTime(details.time, t);
	const hides = hidesOf(held).ticket;
	const { epicField } = details;
	const its = { board, details, held, read };
	const hasPoints = !hides.includes("points") && (board.can.points || ticket.points !== null);
	const typedHere = details.others.filter(({ change }) => change.kind !== "here" || !isPicked(change.field.kind));
	const shownParts = new Set(typedHere.map(({ id }) => partOf(board, details, id)));
	const named = useNamedDrafts(`${board.id}:${ticket.key}`);
	/** The typed fields that have no line now. */
	const gone = [
		...(hasPoints ? [] : [{ part: partOf(board, details, "points"), name: t("ticketPoints") }]),
		...(hides.includes("due") ? [{ part: partOf(board, details, "due"), name: t("ticketDue") }] : []),
		...(hides.includes("labels") ? [{ part: partOf(board, details, "label"), name: t("ticketLabels") }] : []),
		...named.filter(({ part }) => !shownParts.has(part)),
	];
	return (
		<div className={styles.fieldsWrap}>
			<dl aria-label={t("ticketFields")} className={styles.dailyFields}>
				{hides.includes("assignee") ? null : <AssigneeField details={details} held={held} read={read} />}
				{!hides.includes("priority") && (board.can.priority || ticket.priority !== null) ? (
					<PriorityField board={board} details={details} held={held} read={read} />
				) : null}
				{hasPoints ? <PointsField board={board} details={details} held={held} read={read} /> : null}
				{hides.includes("due") ? null : <DueField board={board} details={details} held={held} read={read} />}
				{hides.includes("labels") ? null : <LabelsField board={board} details={details} held={held} read={read} />}
				{epicField === null || hides.includes("epic") ? null : <EpicField {...its} field={epicField} />}
				{details.others.map(({ id, name, value, change }) => {
					if (change.kind !== "here") return null;
					const { field } = change;
					return isPicked(field.kind) ? (
						<PickedField {...its} field={field} key={id} name={name} />
					) : (
						<TypedFieldRow {...its} field={field} key={id} name={name} readAt={readAt} value={value} />
					);
				})}
			</dl>
			<dl aria-label={t("ticketInfo")} className={styles.infoBlock}>
				<div className={styles.infoItem}>
					<dt className={styles.infoLabel}>{t("ticketReporter")}</dt>
					<dd className={styles.infoValue}>
						{details.reporter === null ? (
							<span className={styles.mutedValue}>{t("ticketNobody")}</span>
						) : (
							<span className={styles.infoPerson}>
								<PersonMark label={details.reporter.name} person={details.reporter} size="small" />
								<span>{details.reporter.name}</span>
							</span>
						)}
					</dd>
				</div>
				<div className={styles.infoItem}>
					<dt className={styles.infoLabel}>{t("ticketCreated")}</dt>
					<dd className={styles.infoValue}>
						<Time at={details.created} />
					</dd>
				</div>
				{ticket.updated === 0 ? null : (
					<div className={styles.infoItem}>
						<dt className={styles.infoLabel}>{t("ticketUpdated")}</dt>
						<dd className={styles.infoValue}>
							<Time at={ticket.updated} />
						</dd>
					</div>
				)}
				{timeText === undefined ? null : (
					<div className={styles.infoItem}>
						<dt className={styles.infoLabel}>{t("ticketTime")}</dt>
						<dd className={`${styles.infoValue} ${styles.tabular}`}>{timeText}</dd>
					</div>
				)}
				{details.epic === null || epicField !== null || hides.includes("epic") ? null : (
					<div className={styles.infoItem}>
						<dt className={styles.infoLabel}>{t("ticketEpic")}</dt>
						<dd className={styles.infoValue}>
							<span className={styles.staticRow}>
								<EpicMark epic={boardEpic ?? { ...details.epic, hue: "grey" }} />
								<span className={styles.infoKey}>{details.epic.key}</span>
							</span>
						</dd>
					</div>
				)}
				{details.parent === null ? null : (
					<div className={`${styles.infoItem} ${styles.infoItemFull}`}>
						<dt className={styles.infoLabel}>{t("ticketParent")}</dt>
						<dd className={styles.infoValue}>
							{boardKeys.has(details.parent.key) ? (
								<button
									className={styles.inlineLink}
									onClick={() => onOpen(details.parent?.key ?? null)}
									type="button"
								>
									<TypeMarked type={details.parent.type} />
									<span className={styles.infoKey}>{details.parent.key}</span>
									<span className={styles.truncate}>{details.parent.summary}</span>
								</button>
							) : (
								<span className={styles.staticRow}>
									<TypeMarked type={details.parent.type} />
									<span className={styles.infoKey}>{details.parent.key}</span>
									<span className={styles.truncate}>{details.parent.summary}</span>
								</span>
							)}
						</dd>
					</div>
				)}
				{details.others.map(({ id, name, value, change }) =>
					change.kind === "here" ? null : (
						<div
							className={`${styles.infoItem} ${styles.infoItemFull} ${value?.kind === "long" ? styles.infoItemLong : ""}`}
							data-ticket-other={id}
							key={id}
						>
							<dt className={styles.infoLabel}>{name}</dt>
							<dd className={`${styles.infoValue} ${styles.infoText}`}>
								<ValueWords jiraHref={details.href || undefined} readAt={readAt} value={value} />
								{change.kind === "in-jira" ? <OnlyInJira href={safeHref(details.href)} /> : null}
								<LockedDraft part={partOf(board, details, id)} />
							</dd>
						</div>
					),
				)}
				{gone.map((one) => (
					<GoneField {...one} key={one.part} />
				))}
			</dl>
		</div>
	);
}

/** What the person typed in a field that the ticket does not show any more. */
function GoneField({ part, name }: { readonly part: string; readonly name: string }) {
	const { draft } = useDraft(part);
	if (!hasWords(draft)) return null;
	return (
		<div className={`${styles.infoItem} ${styles.infoItemFull}`} data-ticket-gone={name}>
			<dt className={styles.infoLabel}>{name}</dt>
			<dd className={`${styles.infoValue} ${styles.infoText}`}>
				<LockedDraft part={part} />
			</dd>
		</div>
	);
}

function Time({ at }: { readonly at: number }) {
	const { t } = useMessages(messages);
	const { label, full } = formatRelativeTime(at, t);
	return (
		<time className={styles.tabular} dateTime={new Date(at).toISOString()} title={full}>
			{label}
		</time>
	);
}

/** Why a long text has no control, with the way to its ticket in Jira. */
function OnlyInJira({ href }: { readonly href: string | undefined }) {
	const { t } = useMessages(messages);
	return (
		<p className={styles.mutedValue} data-ticket-only-in-jira="">
			{t("ticketOnlyInJira")}{" "}
			{href === undefined ? null : (
				<Link href={href} rel="noopener noreferrer" target="_blank">
					{t("ticketOpenInJira")}
				</Link>
			)}
		</p>
	);
}

/** The value of a field, as words. */
function ValueWords({
	value,
	readAt,
	jiraHref,
}: {
	readonly value: ShownValue | null;
	readonly readAt: number;
	readonly jiraHref?: string;
}) {
	const { t } = useMessages(messages);
	if (value === null) return <span className={styles.mutedValue}>{t("ticketNone")}</span>;
	switch (value.kind) {
		case "text":
			return value.text;
		case "long":
			return <BlocksView blocks={value.blocks} jiraHref={jiraHref} />;
		case "day":
			return formatDue(value.day);
		case "time":
			return <Time at={value.at} />;
		case "sprints":
			return value.sprints.map(({ name, state }) => t("ticketSprint", name, state)).join(", ");
		case "limit": {
			const { isOver, isPaused, seconds, end } = value;
			return (
				<span title={end === null || isPaused ? undefined : fullDateTimeFormat.format(end)}>
					{t("ticketLimit", formatSeconds(seconds), isOver, isPaused ? null : formatReadTime(readAt))}
				</span>
			);
		}
		case "limit-done":
			return t("ticketLimitDone", value.isKept);
	}
}

function FieldRow({
	label,
	saving = false,
	taken = 0,
	error,
	extra,
	children,
}: {
	readonly label: string;
	readonly saving?: boolean;
	readonly taken?: number;
	readonly error?: string;
	readonly extra?: ReactNode;
	readonly children: ReactNode;
}) {
	const { t } = useMessages(messages);
	return (
		<div className={styles.dailyCell} data-ticket-field={label}>
			<dt className={styles.dailyHead}>
				<span className={styles.fieldLabel}>{label}</span>
				{saving ? (
					<span className={styles.saving} data-ticket-saving="">
						{t("ticketSaving")}
					</span>
				) : null}
			</dt>
			<dd className={styles.fieldValue}>
				<div className={styles.fieldControlRow}>{children}</div>
				{error === undefined ? null : (
					<p className={styles.fieldError} data-ticket-error="">
						{error}
					</p>
				)}
				{extra}
			</dd>
			<FieldLine saving={saving} taken={taken} />
		</div>
	);
}

/** The status as a button in the colour of its kind, for the head of the ticket. */
export function StatusField({
	held,
	read,
	board,
	details,
}: {
	readonly held: HeldBoard;
	readonly read: HeldTicket;
	readonly board: Board;
	readonly details: Details;
}) {
	const { t } = useMessages(messages);
	const popup = usePopup();
	const write = useWrite(held);
	const [taken, setTaken] = useState(0);
	const { error, clear, keep } = useReason(read);
	const [choose, setChoose] = useState<{ readonly seen: string; readonly ways: readonly Transition[] }>();
	const { ticket } = details;
	const seenAtOpen = useSeen(popup.open, ticket.status.id);
	const columnOf = ({ status }: Transition) =>
		board.columns.find(({ statuses }) => statuses.some(({ id }) => id === status.id))?.id;
	/** Only ways that end on this board: the others can not be sent. */
	const ways = details.transitions.filter((way) => columnOf(way) !== undefined);
	const moveTo = async (way: Transition, seen: string) => {
		const column = columnOf(way);
		if (column === undefined) return;
		clear();
		setChoose(undefined);
		setTaken(0);
		const move = { key: ticket.key, column, seen, way: way.id, beside: null };
		const ended = await write.send((ctx) => held.plain.move({ site: siteSeen(read), move }, ctx));
		if (ended.kind === "done" && ended.value.kind === "choose") return setChoose({ seen, ways: ended.value.ways });
		if (keep(ended)) setTaken((count) => count + 1);
	};
	return (
		<FieldRow
			error={error}
			extra={
				choose === undefined ? undefined : (
					<div className={styles.chooseWrap} data-ticket-choose="">
						<p className={styles.choosePrompt}>{t("ticketChooseWay")}</p>
						<div className={styles.chooseWays}>
							{choose.ways.map((way) => (
								<button
									className={styles.chooseWayButton}
									data-choose-way={way.id}
									disabled={write.pending}
									key={way.id}
									onClick={() => void moveTo(way, choose.seen)}
									type="button"
								>
									<span className={styles.statusWord} data-stage={way.status.stage}>
										{way.name}
									</span>
									{way.needs.length > 0 ? (
										<span className={styles.menuNote}>{way.needs.join(", ")}</span>
									) : null}
								</button>
							))}
						</div>
					</div>
				)
			}
			label={t("ticketStatus")}
			saving={write.pending}
			taken={taken}
		>
			<Menu.Root popup={popup}>
				<Menu.Trigger
					className={styles.statusButton}
					data-stage={ticket.status.stage}
					data-ticket-status=""
					disabled={write.pending || ways.length === 0}
				>
					<span>{ticket.status.name}</span>
					{ways.length > 0 ? <ExpandMoreIcon /> : null}
				</Menu.Trigger>
				<Menu.Portal>
					<Menu.Positioner align="start" sideOffset={4}>
						<Menu.Popup className={`${look.above} ${styles.menuPopup}`}>
							{ways.map((way) => (
								<Menu.Item
									data-transition={way.id}
									disabled={way.needs.length > 0}
									key={way.id}
									onClick={() => void moveTo(way, seenAtOpen)}
								>
									<span className={styles.menuItemRow}>
										<span className={styles.statusWord} data-stage={way.status.stage}>
											{way.name}
										</span>
										{way.needs.length > 0 ? (
											<span className={styles.menuNote}>{t("chooseWayNeeds", way.needs)}</span>
										) : null}
									</span>
								</Menu.Item>
							))}
						</Menu.Popup>
					</Menu.Positioner>
				</Menu.Portal>
			</Menu.Root>
		</FieldRow>
	);
}

function AssigneeField({
	held,
	read,
	details,
}: {
	readonly held: HeldBoard;
	readonly read: HeldTicket;
	readonly details: Details;
}) {
	const { t } = useMessages(messages);
	const popup = usePopup();
	const { assignee } = details.ticket;
	const { error, taken, isSending, send, discard, conflict, value } = useKeptPick(
		{ held, read, details },
		assignee,
		(was, now) => ({ kind: "assignee", was: was?.id ?? null, now: now?.id ?? null }),
		(person) => person?.name ?? t("ticketNobody"),
	);
	const was = useSeen(popup.open, assignee);
	const pick = (person: Person | null) => {
		popup.onOpenChange(false);
		if (person?.id === assignee?.id) discard();
		else void send(was, person);
	};
	return (
		<FieldRow error={error} extra={conflict} label={t("ticketAssignee")} saving={isSending} taken={taken}>
			<Popover.Root popup={popup}>
				<Popover.Trigger className={styles.fieldTrigger} data-ticket-assignee="" disabled={isSending}>
					<PersonMark label={value?.name ?? t("ticketNobody")} person={value} size="small" />
					<span className={`${styles.truncate} ${value === null ? styles.mutedValue : ""}`}>
						{value?.name ?? t("ticketNobody")}
					</span>
					<ExpandMoreIcon />
				</Popover.Trigger>
				<Popover.Portal>
					<Popover.Positioner align="start" sideOffset={4}>
						<Popover.Popup className={`${look.above} ${styles.peoplePopup}`}>
							<PeopleChoice
								chosen={value?.id ?? null}
								label={t("ticketAssignee")}
								of={held}
								onPick={pick}
								search={(text, ctx) => held.plain.people({ text }, ctx)}
								seen={(ctx) => held.plain.seen({ what: "person" }, ctx)}
							/>
						</Popover.Popup>
					</Popover.Positioner>
				</Popover.Portal>
			</Popover.Root>
		</FieldRow>
	);
}

function PriorityField({
	held,
	read,
	board,
	details,
}: {
	readonly held: HeldBoard;
	readonly read: HeldTicket;
	readonly board: Board;
	readonly details: Details;
}) {
	const { t } = useMessages(messages);
	const popup = usePopup();
	const { ticket } = details;
	const { error, taken, isSending, send, discard, conflict, value } = useKeptPick(
		{ held, read, details },
		ticket.priority,
		(was, now: Priority) => ({ kind: "priority", was: was?.id ?? null, now: now.id }),
		(priority) => priority?.name ?? t("ticketNone"),
	);
	const was = useSeen(popup.open, ticket.priority);
	if (!board.can.priority) {
		return (
			<FieldRow label={t("ticketPriority")}>
				{ticket.priority === null ? (
					<span className={styles.mutedValue}>{t("ticketNone")}</span>
				) : (
					<span className={styles.staticRow}>
						<PriorityWords priority={ticket.priority} />
					</span>
				)}
			</FieldRow>
		);
	}
	return (
		<FieldRow error={error} extra={conflict} label={t("ticketPriority")} saving={isSending} taken={taken}>
			<Menu.Root popup={popup}>
				<Menu.Trigger className={styles.fieldTrigger} data-ticket-priority="" disabled={isSending}>
					{value === null ? (
						<span className={styles.mutedValue}>{t("ticketNone")}</span>
					) : (
						<PriorityWords priority={value} />
					)}
					<ExpandMoreIcon />
				</Menu.Trigger>
				<Menu.Portal>
					<Menu.Positioner align="start" sideOffset={4}>
						<Menu.Popup className={`${look.above} ${styles.menuPopup}`}>
							{board.priorities.map((priority) => (
								<Menu.Item
									key={priority.id}
									onClick={() => {
										if (priority.id === ticket.priority?.id) discard();
										else void send(was, priority);
									}}
								>
									<span className={styles.menuItemRow}>
										<PriorityWords priority={priority} />
										{value?.id === priority.id ? <CheckIcon /> : null}
									</span>
								</Menu.Item>
							))}
						</Menu.Popup>
					</Menu.Positioner>
				</Menu.Portal>
			</Menu.Root>
		</FieldRow>
	);
}

/** A priority with its name. Without a level the mark is the name already. */
function PriorityWords({ priority }: { readonly priority: Priority }) {
	return (
		<>
			{priority.level === null ? null : <PriorityMark priority={priority} />}
			<span>{priority.name}</span>
		</>
	);
}

function PointsField({
	held,
	read,
	board,
	details,
}: {
	readonly held: HeldBoard;
	readonly read: HeldTicket;
	readonly board: Board;
	readonly details: Details;
}) {
	const { t } = useMessages(messages);
	const { ticket } = details;
	const value = pointsText(ticket.points);
	const part = partOf(board, details, "points");
	const draft = useFieldDraft(held, read, ticket.key, part, {
		value,
		start: value,
		has: (text) => pointsOf(text) === ticket.points,
		edit: (was, text) => {
			const now = pointsOf(text);
			if (now === pointsOf(was)) return { kind: "same" };
			if (now !== null && !(now >= 0 && now <= 1000)) return { kind: "wrong", why: t("ticketPointsInvalid") };
			return { kind: "points", was: pointsOf(was), now };
		},
	});
	const shown = value === "" ? t("ticketPointsEmpty") : value;
	const words = <span className={value === "" ? styles.mutedValue : styles.tabular}>{shown}</span>;
	if (!board.can.points)
		return (
			<FieldRow extra={<LockedDraft part={part} />} label={t("ticketPoints")}>
				{words}
			</FieldRow>
		);
	return (
		<FieldRow error={draft.why} label={t("ticketPoints")} saving={draft.isSending} taken={draft.taken}>
			{draft.text === null ? (
				<button className={styles.fieldTrigger} data-ticket-points="" onClick={draft.open} type="button">
					{words}
				</button>
			) : (
				<FieldEditor
					className={styles.inlineInput}
					draft={draft}
					label={t("ticketPoints")}
					name="points"
					now={shown}
				/>
			)}
		</FieldRow>
	);
}

const pointsText = (points: number | null) => (points === null ? "" : String(points));

/** `NaN` for a text that is no number: it is never the same as another one. */
const pointsOf = (text: string) => (text === "" ? null : Number(text));

/** A date input has a value for a year of one digit already, while the person still types it. */
const WHOLE_DATE = /^[1-9]\d{3}-\d{2}-\d{2}$/;

function DueField({
	held,
	read,
	board,
	details,
}: {
	readonly held: HeldBoard;
	readonly read: HeldTicket;
	readonly board: Board;
	readonly details: Details;
}) {
	const { t } = useMessages(messages);
	const { ticket } = details;
	const wordsIn = (due: string | null) => (due === null ? t("ticketDueEmpty") : formatDue(due));
	const clear = useKeptPick({ held, read, details }, ticket.due, (was, now) => ({ kind: "due", was, now }), wordsIn);
	const value = ticket.due ?? "";
	const draft = useFieldDraft(held, read, ticket.key, `${board.id}:${ticket.key}:due`, {
		value,
		start: value,
		has: (text) => text !== "" && text === value,
		edit: (was, text) => {
			if (text === was) return { kind: "same" };
			// An empty one too, which can be a date with a part missing: only the clear button takes a due day away.
			if (!WHOLE_DATE.test(text)) return { kind: "wrong", why: t("ticketDateUnfinished") };
			return { kind: "due", was: was || null, now: text };
		},
	});
	const shown = wordsIn(clear.value);
	return (
		<FieldRow
			error={draft.why ?? clear.error}
			extra={draft.text === null ? clear.conflict : undefined}
			label={t("ticketDue")}
			saving={draft.isSending || clear.isSending}
			taken={draft.taken + clear.taken}
		>
			{draft.text === null ? (
				<div className={styles.dueRow}>
					<button
						aria-label={`${t("ticketDue")}: ${shown}`}
						className={styles.fieldTrigger}
						data-ticket-due=""
						disabled={clear.isSending}
						onClick={() => {
							clear.discard();
							draft.open();
						}}
						type="button"
					>
						<span className={clear.value === null ? styles.mutedValue : styles.tabular}>{shown}</span>
					</button>
					{clear.value === null ? null : (
						<IconButton
							aria-label={t("ticketClearDue")}
							data-ticket-due-clear=""
							density="compact"
							disabled={clear.isSending}
							hierarchy="tertiary"
							onClick={() => void clear.send(ticket.due, null)}
						>
							<CloseSmallIcon />
						</IconButton>
					)}
				</div>
			) : (
				<FieldEditor
					className={styles.dateInput}
					draft={draft}
					label={t("ticketDue")}
					name="due"
					now={wordsIn(ticket.due)}
					type="date"
				/>
			)}
		</FieldRow>
	);
}

function LabelsField({
	held,
	read,
	board,
	details,
}: {
	readonly held: HeldBoard;
	readonly read: HeldTicket;
	readonly board: Board;
	readonly details: Details;
}) {
	const { t } = useMessages(messages);
	const { ticket } = details;
	const removal = usePick(held, read, ticket.key);
	// A label has no space, so the labels are one text here.
	const labelsOf = (text: string) => (text === "" ? [] : text.split(" "));
	const field: TypedField = {
		value: ticket.labels.join(" "),
		start: "",
		has: (text) => ticket.labels.includes(text),
		edit: (was, text) => {
			const before = labelsOf(was);
			if (text === "" || before.includes(text)) return { kind: "same" };
			if (/\s/.test(text)) return { kind: "wrong", why: t("ticketLabelInvalid") };
			return { kind: "labels", was: before, now: [...before, text] };
		},
	};
	const draft = useFieldDraft(held, read, ticket.key, `${board.id}:${ticket.key}:label`, field);
	const isSending = draft.isSending || removal.isSending;
	return (
		<FieldRow
			error={draft.why ?? removal.error}
			label={t("ticketLabels")}
			saving={isSending}
			taken={draft.taken + removal.taken}
		>
			<div className={styles.labelsList} data-ticket-labels="">
				{ticket.labels.map((label) => (
					<span className={styles.labelChip} key={label}>
						<span className={styles.labelText}>{label}</span>
						<button
							aria-label={t("ticketRemoveLabel", label)}
							className={styles.labelRemove}
							disabled={isSending}
							onClick={() =>
								void removal.pick({
									kind: "labels",
									was: ticket.labels,
									now: ticket.labels.filter((one) => one !== label),
								})
							}
							type="button"
						>
							<CloseSmallIcon />
						</button>
					</span>
				))}
				{draft.text === null ? (
					<Button
						aria-label={t("ticketAddLabel")}
						className={styles.addLabelButton}
						data-ticket-label=""
						density="compact"
						disabled={isSending}
						hierarchy="tertiary"
						onClick={draft.open}
					>
						+
					</Button>
				) : (
					<FieldEditor
						className={styles.labelInput}
						draft={draft}
						label={t("ticketAddLabel")}
						name="label"
						now={ticket.labels.join(", ") || t("ticketNone")}
					/>
				)}
			</div>
		</FieldRow>
	);
}

/** When Jira was read. The ticket can stay open over midnight: the time alone means today. */
function formatReadTime(at: number): string {
	const isToday = new Date(at).toDateString() === new Date().toDateString();
	return (isToday ? timeFormat : fullDateTimeFormat).format(at);
}

/** What a field of Jira needs that a person can change here. */
type EditProps = {
	readonly held: HeldBoard;
	readonly read: HeldTicket;
	readonly board: Board;
	readonly details: Details;
	readonly field: EditField;
};

/** Where the draft of the field `id` is kept. */
const partOf = (board: Board, { ticket }: Details, id: string) => `${board.id}:${ticket.key}:${id}`;

/** Whether a press on a value of this kind chooses it; the others are typed. */
const isPicked = (kind: FieldKind) => kind === "choice" || kind === "choices" || kind === "person";

const faultWords = (fault: FaultKind, t: JiraT) => wordsFor(fault, t) ?? t("newTicketNeeded");

/**
 * What a person chose in place of `now`, from the press until Jira has it. It stays when somebody changed the field
 * meanwhile: then `conflict` shows the value of Jira beside it, which `wordsIn` gives in words.
 */
function useKeptPick<T, Mine extends T>(
	{ held, read, details }: Pick<EditProps, "held" | "read" | "details">,
	now: T,
	editOf: (was: T, now: Mine) => Edit,
	wordsIn: (value: T) => string,
) {
	const { t } = useMessages(messages);
	const { error, clear, taken, isSending, pick } = usePick(held, read, details.ticket.key);
	const [mine, setMine] = useState<{ readonly value: Mine; readonly isRefused: boolean }>();
	const send = async (was: T, value: Mine) => {
		setMine({ value, isRefused: false });
		const ended = await pick(editOf(was, value));
		const isRefused = ended.kind === "done" && ended.value.kind === "changed";
		setMine(isRefused ? { value, isRefused } : undefined);
	};
	const discard = () => {
		clear();
		setMine(undefined);
	};
	const conflict = mine?.isRefused ? (
		<OtherValue
			onDiscard={discard}
			onSave={() => void send(now, mine.value)}
			words={t("ticketNowInJira", wordsIn(now))}
		/>
	) : undefined;
	return { error, taken, isSending, send, discard, conflict, value: mine === undefined ? now : mine.value };
}

/** `useKeptPick` for a field of Jira. */
const useFieldPick = (its: EditProps, wordsIn: (value: FieldValue | null) => string) =>
	useKeptPick(its, its.field.value, (was, now) => ({ kind: "field", id: its.field.id, was, now }), wordsIn);

/** A field with a list or a person. Several choices go to Jira together, when the list closes. */
function PickedField({ name, ...its }: EditProps & { readonly name: string }) {
	const { t } = useMessages(messages);
	const { held, field } = its;
	const enteredOf = (value: FieldValue | null) => shownIn({ ...field, value }, undefined);
	const { error, taken, isSending, send, discard, conflict, value } = useFieldPick(
		its,
		(value) => wordsOf(enteredOf(value)) || t(field.kind === "person" ? "ticketNobody" : "ticketNone"),
	);
	const [isOpen, setOpen] = useState(false);
	const was = useSeen(isOpen, field.value);
	/** The choices of the open list. */
	const [chosen, setChosen] = useState<Entered>();
	const [fault, setFault] = useState<FaultKind>();
	const before = shownIn(field, undefined);
	const choose = (next: Entered) => {
		setChosen(undefined);
		const isSame = isSamePick(before, next);
		const wrong = isSame ? undefined : faultOf(field, next);
		setFault(wrong);
		if (isSame) discard();
		else if (wrong === undefined) void send(was, entryOf(field, next).value);
	};
	return (
		<FieldRow
			error={fault === undefined ? error : faultWords(fault, t)}
			extra={conflict}
			label={name}
			saving={isSending}
			taken={taken}
		>
			<Control
				disabled={isSending}
				entered={chosen ?? enteredOf(value)}
				field={field}
				held={held}
				onEnter={(next) => (field.kind === "choices" ? setChosen(next) : choose(next))}
				onOpen={(isNowOpen) => {
					setOpen(isNowOpen);
					if (!isNowOpen && chosen !== undefined) choose(chosen);
				}}
			/>
		</FieldRow>
	);
}

/** Whether the same values are chosen. */
function isSamePick(a: Entered, b: Entered): boolean {
	if (a.kind !== "picked" || b.kind !== "picked") return false;
	return a.picked.length === b.picked.length && a.picked.every(({ id }) => b.picked.some((one) => one.id === id));
}

/** The epic, out of those of the board. */
function EpicField(its: EditProps) {
	const { t } = useMessages(messages);
	const { board, field } = its;
	const epics = epicsFor(board, field);
	const { error, taken, isSending, send, discard, conflict, value } = useFieldPick(its, (value) => {
		const key = textOf(value);
		return key === "" ? t("newTicketNoEpic") : `${key} ${epics.find((one) => one.key === key)?.name ?? ""}`.trim();
	});
	const [isOpen, setOpen] = useState(false);
	const was = useSeen(isOpen, field.value);
	return (
		<FieldRow error={error} extra={conflict} label={t("ticketEpic")} saving={isSending} taken={taken}>
			<EpicChoice
				disabled={isSending}
				epicKey={textOf(value) || null}
				epics={epics}
				field={field}
				onOpen={setOpen}
				onPick={(next) => {
					if ((next ?? "") === textOf(field.value)) discard();
					else void send(was, fieldValueOf(field.kind, next ?? ""));
				}}
			/>
		</FieldRow>
	);
}

/** A field that is typed: words, a number, a date, the key of a ticket, or a long text as Markdown. */
function TypedFieldRow({
	name,
	readAt,
	value,
	...its
}: EditProps & { readonly name: string; readonly readAt: number; readonly value: ShownValue | null }) {
	const { t } = useMessages(messages);
	const { held, read, board, details, field } = its;
	const { id, kind, required } = field;
	const isDate = kind === "date" || kind === "time";
	const text = textOf(field.value);
	const start = inputText(kind, text);
	const nowWords =
		value?.kind === "day"
			? formatDue(value.day)
			: (kind === "time" ? start.replace("T", " ") : start) || t("ticketNone");
	const clear = useFieldPick(its, () => nowWords);
	const draft = useFieldDraft(held, read, details.ticket.key, partOf(board, details, id), {
		name,
		value: text,
		start,
		has: (typed) => isSameText(kind, typed, start),
		edit: (was, typed) => {
			if (isSameText(kind, typed, inputText(kind, was))) return { kind: "same" };
			// Also a date with a part missing is empty: only the button takes a date away. A required one has no button.
			if (isDate && typed === "" && !required) return { kind: "wrong", why: t("ticketDateUnfinished") };
			const entered: Entered = { kind: "typed", text: typed };
			const fault = faultOf(field, entered);
			if (fault !== undefined) return { kind: "wrong", why: faultWords(fault, t) };
			return { kind: "field", id, was: fieldValueOf(kind, was), now: entryOf(field, entered).value };
		},
	});
	const isSending = draft.isSending || clear.isSending;
	const row = {
		error: draft.why ?? clear.error,
		label: name,
		saving: isSending,
		taken: draft.taken + clear.taken,
	};
	if (draft.text !== null)
		return (
			<FieldRow {...row}>
				<FieldEditor
					className={isDate ? styles.dateInput : styles.wideInput}
					draft={draft}
					isNumber={kind === "number"}
					label={name}
					name="other"
					unfinished={required ? t("newTicketWrongDate") : undefined}
					now={nowWords}
					type={kind === "text" ? "long" : kind === "date" ? "date" : kind === "time" ? "datetime-local" : "text"}
				/>
			</FieldRow>
		);
	if (kind === "text")
		return (
			<FieldRow {...row}>
				{value === null ? null : (
					<div className={styles.longValue}>
						<ValueWords jiraHref={details.href || undefined} readAt={readAt} value={value} />
					</div>
				)}
				<IconButton
					aria-label={t("ticketEditField", name)}
					data-ticket-other-edit={id}
					density="compact"
					hierarchy="tertiary"
					onClick={draft.open}
				>
					<EditIcon />
				</IconButton>
			</FieldRow>
		);
	/** Only the clear button chooses here: its choice is the empty value. */
	const shown = clear.value === null ? null : value;
	return (
		<FieldRow {...row} extra={clear.conflict}>
			<button
				className={styles.fieldTrigger}
				data-ticket-other-edit={id}
				disabled={isSending}
				onClick={() => {
					clear.discard();
					draft.open();
				}}
				type="button"
			>
				<span className={`${styles.infoValue} ${styles.infoText}`}>
					<ValueWords readAt={readAt} value={shown} />
				</span>
			</button>
			{isDate && shown !== null && !required ? (
				<IconButton
					aria-label={t("ticketClearField", name)}
					data-ticket-other-clear={id}
					density="compact"
					disabled={isSending}
					hierarchy="tertiary"
					onClick={() => void clear.send(field.value, null)}
				>
					<CloseSmallIcon />
				</IconButton>
			) : null}
		</FieldRow>
	);
}

/** Whether what was typed is the value `other`: "3.0" is 3. */
function isSameText(kind: FieldKind, typed: string, other: string): boolean {
	if (typed === other.trim()) return true;
	return kind === "number" && typed !== "" && other !== "" && Number(typed) === Number(other);
}

function formatDue(value: string): string {
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
	if (match === null) return value;
	const [, year, month, day] = match;
	return dayFormat.format(new Date(Number(year), Number(month) - 1, Number(day)));
}

function formatTime(time: Details["time"], t: JiraT): string | undefined {
	if (time.spent === null && time.estimate === null) return undefined;
	if (time.spent !== null && time.estimate !== null)
		return t("ticketTimeSpent", formatSeconds(time.spent), formatSeconds(time.estimate));
	if (time.spent !== null) return t("ticketTimeSpentOnly", formatSeconds(time.spent));
	return t("ticketTimeEstimateOnly", formatSeconds(time.estimate ?? 0));
}

function formatSeconds(seconds: number): string {
	const totalMinutes = Math.max(0, Math.round(seconds / 60));
	const hours = Math.floor(totalMinutes / 60);
	const minutes = totalMinutes % 60;
	if (hours > 0 && minutes > 0) return `${hours}h ${minutes}m`;
	if (hours > 0) return `${hours}h`;
	return `${minutes}m`;
}
