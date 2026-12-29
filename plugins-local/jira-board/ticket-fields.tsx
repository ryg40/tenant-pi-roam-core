// Ticket fields: daily editable controls in a two-column grid, quiet metadata below, and per-field outcome feedback.

import { Button, IconButton, Search } from "@earendil-works/elanor-react";
import { withAbortSignal } from "@earendil-works/pi-roam/v1";
import {
	CheckIcon,
	CloseSmallIcon,
	ExpandMoreIcon,
	Menu,
	Popover,
	useAction,
	useMessages,
	usePopup,
} from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { type TypedField, useFieldDraft } from "./draft.ts";
import { epicHueOf } from "./epic-hue.ts";
import { FieldEditor } from "./field-editor.tsx";
import { type HeldBoard, type HeldTicket, useOnline } from "./hold.ts";
import { hueStyle, PersonMark, PriorityMark, TypeMarked } from "./marks.tsx";
import { messages } from "./messages.ts";
import type { Board, Details, Edit, Outcome, Person, Transition } from "./own.ts";
import styles from "./ticket.module.css";
import { type Ended, type JiraT, sendEdit, useWrite, whyNot } from "./use-write.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const fullDateTimeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
const dayFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

/** Short relative time for timestamps, with the full date and time for `title`; date alone when older than a week. */
export function formatRelativeTime(
	at: number,
	t: JiraT,
	now: number = Date.now(),
): { readonly label: string; readonly full: string } {
	const when = new Date(at);
	const full = fullDateTimeFormat.format(when);
	const diff = Math.max(0, now - at);
	if (diff < MINUTE) return { label: t("ticketTimeNow"), full };
	if (diff < HOUR) return { label: t("ticketTimeMinutesAgo", Math.floor(diff / MINUTE)), full };
	if (diff < DAY) return { label: t("ticketTimeHoursAgo", Math.floor(diff / HOUR)), full };
	if (diff < 2 * DAY) return { label: t("ticketTimeYesterday"), full };
	if (diff < 7 * DAY) return { label: t("ticketTimeDaysAgo", Math.floor(diff / DAY)), full };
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
	const pick = async (edit: Edit): Promise<boolean> => {
		clear();
		setTaken(0);
		const isDone = keep(await sendEdit(write, held, key, edit));
		if (isDone) setTaken((count) => count + 1);
		return isDone;
	};
	return { error, taken, isSending: write.pending, pick };
}

/** The value that stood there when the popup opened: the person chose against that one. */
function useSeen<T extends string | null>(isOpen: boolean, value: T): T {
	const [seen, setSeen] = useState(value);
	if (!isOpen && seen !== value) setSeen(value);
	return isOpen ? seen : value;
}

/** Daily editable fields in two columns, followed by a quiet block of read-only metadata. */
export function TicketFields({
	held,
	board,
	ticket: read,
	details,
	onOpen,
}: {
	readonly held: HeldBoard;
	readonly board: Board;
	readonly ticket: HeldTicket;
	readonly details: Details;
	readonly onOpen: (key: string | null) => void;
}) {
	const { t } = useMessages(messages);
	const { ticket } = details;
	const boardEpic = board.epics.find((one) => one.key === details.epic?.key);
	const boardKeys = new Set(board.tickets.map((one) => one.key));
	const timeText = formatTime(details.time, t);
	const created = formatRelativeTime(details.created, t);
	return (
		<div className={styles.fieldsWrap}>
			<dl aria-label={t("ticketFields")} className={styles.dailyFields}>
				<StatusField board={board} details={details} held={held} read={read} />
				<AssigneeField details={details} held={held} read={read} />
				{board.can.priority || ticket.priority !== null ? (
					<PriorityField board={board} details={details} held={held} read={read} />
				) : null}
				{board.can.points || ticket.points !== null ? (
					<PointsField board={board} details={details} held={held} read={read} />
				) : null}
				<DueField board={board} details={details} held={held} read={read} />
				<LabelsField board={board} details={details} held={held} read={read} />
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
						<time
							className={styles.tabular}
							dateTime={new Date(details.created).toISOString()}
							title={created.full}
						>
							{created.label}
						</time>
					</dd>
				</div>
				{timeText === undefined ? null : (
					<div className={styles.infoItem}>
						<dt className={styles.infoLabel}>{t("ticketTime")}</dt>
						<dd className={`${styles.infoValue} ${styles.tabular}`}>{timeText}</dd>
					</div>
				)}
				{details.epic === null ? null : (
					<div className={styles.infoItem}>
						<dt className={styles.infoLabel}>{t("ticketEpic")}</dt>
						<dd className={styles.infoValue}>
							<span className={styles.epicTag} style={hueStyle(epicHueOf(boardEpic))}>
								<span aria-hidden="true" className={styles.epicDot} />
								<span className={styles.infoKey}>{details.epic.key}</span>
								<span className={styles.infoEpicName}>{details.epic.name}</span>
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
			</dl>
		</div>
	);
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

function StatusField({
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
		const ended = await write.send((ctx) =>
			held.plain.move({ key: ticket.key, column, seen, way: way.id, beside: null }, ctx),
		);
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
					className={styles.fieldTrigger}
					data-stage={ticket.status.stage}
					data-ticket-status=""
					disabled={write.pending || ways.length === 0}
				>
					<span className={styles.statusWord} data-stage={ticket.status.stage}>
						{ticket.status.name}
					</span>
					{ways.length > 0 ? <ExpandMoreIcon /> : null}
				</Menu.Trigger>
				<Menu.Portal>
					<Menu.Positioner align="start" sideOffset={4}>
						<Menu.Popup className={styles.menuPopup}>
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
	const { error, taken, isSending, pick: write } = usePick(held, read, details.ticket.key);
	const searchAction = useAction(held);
	const overlapRef = useRef(searchAction.overlap);
	useLayoutEffect(() => {
		overlapRef.current = searchAction.overlap;
	}, [searchAction.overlap]);
	const [query, setQuery] = useState("");
	const [people, setPeople] = useState<readonly Person[]>([]);
	const [searching, setSearching] = useState(false);
	const [searchError, setSearchError] = useState<string>();
	const requestRef = useRef(0);
	const { ticket } = details;
	const id = ticket.assignee?.id ?? null;
	const was = useSeen(popup.open, id);
	useEffect(() => {
		if (!popup.open) return;
		const controller = new AbortController();
		const id = ++requestRef.current;
		const timer = setTimeout(
			() => {
				setSearching(true);
				setSearchError(undefined);
				void overlapRef
					.current((ctx) => held.plain.people({ text: query }, withAbortSignal(controller.signal, ctx)))
					.then((result) => {
						if (controller.signal.aborted || id !== requestRef.current) return;
						setSearching(false);
						if (result.kind === "done") setPeople(result.value);
						else if (result.kind === "failed") setSearchError(result.error);
					});
			},
			query === "" ? 0 : 150,
		);
		return () => {
			clearTimeout(timer);
			controller.abort();
		};
	}, [popup.open, query, held]);
	const pick = (person: Person | null) => {
		popup.onOpenChange(false);
		const now = person?.id ?? null;
		if (now !== id) void write({ kind: "assignee", was, now });
	};
	return (
		<FieldRow error={error} label={t("ticketAssignee")} saving={isSending} taken={taken}>
			<Popover.Root popup={popup}>
				<Popover.Trigger className={styles.fieldTrigger} data-ticket-assignee="" disabled={isSending}>
					<PersonMark label={ticket.assignee?.name ?? t("ticketNobody")} person={ticket.assignee} size="small" />
					<span className={`${styles.truncate} ${ticket.assignee === null ? styles.mutedValue : ""}`}>
						{ticket.assignee?.name ?? t("ticketNobody")}
					</span>
					<ExpandMoreIcon />
				</Popover.Trigger>
				<Popover.Portal>
					<Popover.Positioner align="start" sideOffset={4}>
						<Popover.Popup className={styles.peoplePopup}>
							<Search
								aria-label={t("ticketSearchPeople")}
								autoFocus
								data-ticket-people-search=""
								density="compact"
								onChange={(event) => setQuery(event.currentTarget.value)}
								placeholder={t("ticketSearchPeople")}
								value={query}
							/>
							<div className={styles.peopleList} role="listbox">
								<button
									aria-selected={ticket.assignee === null}
									className={styles.peopleOption}
									data-ticket-person="nobody"
									onClick={() => pick(null)}
									role="option"
									type="button"
								>
									<PersonMark label={t("ticketNobody")} person={null} size="small" />
									<span>{t("ticketNobody")}</span>
									{ticket.assignee === null ? <CheckIcon /> : null}
								</button>
								{people.map((person) => (
									<button
										aria-selected={ticket.assignee?.id === person.id}
										className={styles.peopleOption}
										data-ticket-person={person.id}
										key={person.id}
										onClick={() => pick(person)}
										role="option"
										type="button"
									>
										<PersonMark label={person.name} person={person} size="small" />
										<span>{person.name}</span>
										{ticket.assignee?.id === person.id ? <CheckIcon /> : null}
									</button>
								))}
								{searchError !== undefined ? (
									<p className={styles.fieldError} data-ticket-error="">
										{searchError}
									</p>
								) : !searching && people.length === 0 ? (
									<p className={styles.peopleEmpty}>{t("ticketNoPeople")}</p>
								) : null}
							</div>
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
	const { error, taken, isSending, pick } = usePick(held, read, ticket.key);
	const id = ticket.priority?.id ?? null;
	const was = useSeen(popup.open, id);
	if (!board.can.priority) {
		return (
			<FieldRow label={t("ticketPriority")}>
				{ticket.priority === null ? (
					<span className={styles.mutedValue}>{t("ticketNone")}</span>
				) : (
					<span className={styles.staticRow}>
						<PriorityMark priority={ticket.priority} />
						<span>{ticket.priority.name}</span>
					</span>
				)}
			</FieldRow>
		);
	}
	return (
		<FieldRow error={error} label={t("ticketPriority")} saving={isSending} taken={taken}>
			<Menu.Root popup={popup}>
				<Menu.Trigger className={styles.fieldTrigger} data-ticket-priority="" disabled={isSending}>
					{ticket.priority === null ? (
						<span className={styles.mutedValue}>{t("ticketNone")}</span>
					) : (
						<>
							<PriorityMark priority={ticket.priority} />
							<span>{ticket.priority.name}</span>
						</>
					)}
					<ExpandMoreIcon />
				</Menu.Trigger>
				<Menu.Portal>
					<Menu.Positioner align="start" sideOffset={4}>
						<Menu.Popup className={styles.menuPopup}>
							{board.priorities.map((priority) => (
								<Menu.Item
									key={priority.id}
									onClick={() => {
										if (priority.id !== id) void pick({ kind: "priority", was, now: priority.id });
									}}
								>
									<span className={styles.menuItemRow}>
										<PriorityMark priority={priority} />
										<span>{priority.name}</span>
										{id === priority.id ? <CheckIcon /> : null}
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
	const draft = useFieldDraft(held, read, ticket.key, `${board.id}:${ticket.key}:points`, {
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
	if (!board.can.points) return <FieldRow label={t("ticketPoints")}>{words}</FieldRow>;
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
	const clear = usePick(held, read, ticket.key);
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
	const shown = ticket.due === null ? t("ticketDueEmpty") : formatDue(ticket.due);
	return (
		<FieldRow
			error={draft.why ?? clear.error}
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
						onClick={draft.open}
						type="button"
					>
						<span className={ticket.due === null ? styles.mutedValue : styles.tabular}>{shown}</span>
					</button>
					{ticket.due === null ? null : (
						<IconButton
							aria-label={t("ticketClearDue")}
							data-ticket-due-clear=""
							density="compact"
							disabled={clear.isSending}
							hierarchy="tertiary"
							onClick={() => void clear.pick({ kind: "due", was: ticket.due, now: null })}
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
					now={shown}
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
