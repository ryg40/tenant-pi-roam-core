// Button, `c` keyboard shortcut, and dialog to create a ticket on the current board.

import { Button, IconButton, Input, Modal } from "@earendil-works/elanor-react";
import { uuidv7 } from "@earendil-works/pi-roam/v1";
import { AddIcon, CloseIcon, type Hold, useAction, useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type Change, type Draft, type Entered, useDraft } from "./draft.ts";
import { canFill, entryOf, type FaultKind, faultOf, isEmpty, shownIn, wordsOf } from "./entered.ts";
import { epicHueOf } from "./epic-hue.ts";
import { type HeldBoard, isInUse, useSeen } from "./hold.ts";
import look from "./look.module.css";
import { hueStyle, TypeMarked } from "./marks.tsx";
import { messages } from "./messages.ts";
import styles from "./new-ticket.module.css";
import { JiraFieldInput } from "./new-ticket-fields.tsx";
import { focusField, NewField, PickOne } from "./new-ticket-parts.tsx";
import { DescriptionField, JiraGets } from "./new-ticket-text.tsx";
import {
	type Board,
	type Epic,
	type FormField,
	type Fresh,
	OneForm,
	type Outcome,
	type ProjectRef,
	type TicketType,
	type Trouble,
} from "./own.ts";
import { withoutHints } from "./templates.ts";
import { type Ended, type JiraT, useWrite, whyNot } from "./use-write.ts";

const MAX_SUMMARY = 255;
const NOW = ["now"] as const;

/** Where all of a new ticket of `board` is kept until it is made. */
const partOf = (board: Board) => `${board.id}:new`;

/** A title that Jira has, or can have: it is not sent again. The last one sent, else the one before it. */
function lockOf(draft: Draft | null): Draft["older"] {
	if (draft === null || draft.sent === null) return draft?.older;
	return { sent: draft.sent, why: draft.why };
}

/** Whether the ticket of `draft` is in Jira, and the person did not go on. A draft from before can have another title. */
const isMade = (draft: Draft | null) =>
	draft !== null && draft.sent !== null && draft.why !== "" && draft.text.trim() === draft.sent;

/** Whether there is something in `draft` that a person typed or chose in a field. */
const hasWords = (draft: Draft | null) =>
	draft !== null &&
	(draft.text.trim() !== "" ||
		draft.description !== undefined ||
		draft.replaced !== undefined ||
		(draft.entered ?? []).some(({ value }) => !isEmpty(value)));

/** Takes `draft` away, but for a title that Jira has or can have: nobody makes that ticket again by mistake. */
function discard(draft: Draft | null, change: (next: Change) => void): void {
	const older = lockOf(draft);
	change(null);
	if (older !== undefined) change({ older });
}

/** Whether a new ticket can stand on `board`. */
const canCreateOn = ({ types, columns }: Board) => types.some(isCreatable) && columns.length > 0;

const isCreatable = ({ mark }: TicketType) => mark !== "epic" && mark !== "subtask";

/** What a new ticket gets from an answer of the chat. */
export type Filling = {
	readonly type: string;
	readonly title: string;
	readonly text: string;
	readonly epic: string | null;
};

/**
 * Fills in the dialog with the proposal `chat` of an answer, one time: after that it is the person's. `false`: they have
 * another new ticket in it, which stays as it is.
 */
export function useFilling(board: Board): (chat: string, filling: Filling) => boolean {
	const { draft, change } = useDraft(partOf(board));
	return (chat, { type, title, text, epic }) => {
		if (draft?.chat === chat) return true;
		if (hasWords(draft) || (draft?.sent ?? null) !== null) return false;
		const its = { ...(epic !== null && { epic }), ...(text !== "" && { description: { text, from: "" } }) };
		change({ chat, text: title, type, why: "", ...its });
		return true;
	};
}

/** The dialog while it is open. `onEnd` hears whether the ticket was made. */
export function NewTicketWindow({
	held,
	board,
	open,
	onEnd,
}: {
	readonly held: HeldBoard;
	readonly board: Board;
	readonly open: boolean;
	readonly onEnd: (isMade: boolean) => void;
}) {
	const { draft, isSending, change } = useDraft(partOf(board));
	const close = () => {
		if (isSending) return;
		const isThere = isMade(draft);
		// Its text is in Jira: the next ticket begins empty.
		if (isThere) discard(draft, change);
		onEnd(isThere);
	};
	const creatableTypes = useMemo(() => board.types.filter(isCreatable), [board.types]);
	return (
		// A press beside it does not close it: that is mostly a slip.
		<Modal.Root disablePointerDismissal onOpenChange={(next) => (next ? undefined : close())} open={open}>
			{open ? (
				<NewTicketDialog
					board={board}
					creatableTypes={creatableTypes}
					held={held}
					key={board.id}
					onClose={close}
					onDone={onEnd}
				/>
			) : null}
		</Modal.Root>
	);
}

/** Head button, `c` shortcut listener, and creation dialog for one board. */
export function NewTicket({ held, board }: { readonly held: HeldBoard; readonly board: Board }) {
	const { t } = useMessages(messages);
	const [open, setOpen] = useState(false);
	const trigger = useRef<HTMLButtonElement>(null);
	const canCreate = canCreateOn(board);

	/** What had the focus when the dialog opened: a card, or the button. */
	const cameFrom = useRef<Element>(null);
	const openDialog = useCallback(() => {
		if (!canCreate) return;
		cameFrom.current = document.activeElement;
		setOpen(true);
	}, [canCreate]);
	// The dialog leaves the page at once, so it gives the focus back to nobody.
	useEffect(() => {
		if (!open) return;
		return () => {
			const from = cameFrom.current;
			const isThere = from instanceof HTMLElement && from.isConnected && from !== document.body;
			(isThere ? from : trigger.current)?.focus();
		};
	}, [open]);

	useEffect(() => {
		if (!canCreate) return;
		const onKeyDown = (event: KeyboardEvent) => {
			if (open || event.defaultPrevented || event.repeat) return;
			if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
			if (event.key !== "c" || !isInUse(trigger.current)) return;
			if (isTypingContext(event.target) || isTypingContext(document.activeElement)) return;
			event.preventDefault();
			openDialog();
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [canCreate, open, openDialog]);

	return (
		<>
			<Button
				aria-keyshortcuts="c"
				className={styles.trigger}
				data-jb-new-ticket=""
				disabled={!canCreate}
				hierarchy="primary"
				iconStart={<AddIcon />}
				onClick={openDialog}
				ref={trigger}
				title={`${t("newTicket")} (c)`}
			>
				{t("newTicket")}
			</Button>

			<NewTicketWindow board={board} held={held} onEnd={() => setOpen(false)} open={open} />
		</>
	);
}

/** The dialog. All that the person does in it stands in the draft at once, so closing it loses nothing. */
function NewTicketDialog({
	held,
	board,
	creatableTypes,
	onClose,
	onDone,
}: {
	readonly held: HeldBoard;
	readonly board: Board;
	readonly creatableTypes: Board["types"];
	/** The person leaves it. */
	readonly onClose: () => void;
	/** The ticket is there, or the person threw the draft away. */
	readonly onDone: (isMade: boolean) => void;
}) {
	const { t } = useMessages(messages);
	const write = useWrite(held);
	const summaryRef = useRef<HTMLInputElement>(null);
	const { draft, isSending, change, press } = useDraft(partOf(board));
	const summary = draft?.text ?? "";
	const sent = draft?.sent ?? null;
	const last = lockOf(draft);
	const lock = !isSending && last?.sent === summary.trim() ? last : undefined;
	const isLocked = lock !== undefined;
	/** A change by the person. After a ticket that was sent it begins the next one, whose title is still locked. */
	const edit = (next: Partial<Draft>) =>
		change(sent === null ? { ...next, why: "" } : { ...next, sent: null, why: "", older: last });

	const selectedType = creatableTypes.find((one) => one.id === (draft?.type ?? creatableTypes[0]?.id));
	const selectedColumn = board.columns.find((one) => one.id === (draft?.column ?? board.columns[0]?.id));
	const hold = useHeld(OneForm, selectedType && { board: board.id, type: selectedType.id }, NOW);
	const now = hold.kind === "ready" ? hold.held.data.now : undefined;
	const form = now?.kind === "form" ? now.form : undefined;
	// One form for each opened dialog, also when the person tries several types.
	useSeen("form", form === undefined ? null : 0, async (ctx) => hold.kind === "ready" && hold.held.plain.seen(ctx));

	/** The sprint that stood there when the dialog opened, `undefined` after Jira had another one: then the one of now. */
	const [seenSprint, setSeenSprint] = useState<string | null | undefined>(board.sprint?.id ?? null);
	/** The project of the first form that the dialog got, for each press: a later one would be another project. */
	const [project, setProject] = useState<ProjectRef>();
	if (project === undefined && now?.kind === "form") setProject(now.project);
	const isHome = project?.id === board.project.id && project.site === board.project.site;
	const { name, key, site } = board.project;

	const text = draft?.description?.text ?? form?.template?.text ?? "";
	const known = [form?.template?.text, draft?.description?.from].flatMap((one) =>
		one === undefined ? [] : [{ text: one }],
	);
	const jiraText = form?.template ? withoutHints(text, known) : "";
	const epic = form?.epic?.shown ? form.epic : undefined;
	const epicKey = (draft?.epic ?? (epic === undefined ? "" : wordsOf(shownIn(epic, undefined)))) || null;
	const epics = epicsFor(board, epic);
	const enteredIn = (field: FormField) => shownIn(field, draft?.entered?.find((one) => one.id === field.id)?.value);
	const fields = form?.fields.filter(({ shown }) => shown) ?? [];

	/** The press that something stopped, and the dates in it with a part missing: their inputs have no value. */
	const [stopped, setStopped] = useState<{ readonly unfinished: readonly string[] }>();
	const faultsWith = (unfinished: readonly string[]): readonly Fault[] => {
		const all: readonly { readonly id: string; readonly name: string; readonly kind: FaultKind | undefined }[] = [
			{ id: "summary", name: t("newTicketSummary"), kind: summary.trim() === "" ? "needed" : undefined },
			{ id: "type", name: t("newTicketType"), kind: selectedType === undefined ? "needed" : undefined },
			{ id: "column", name: t("newTicketColumn"), kind: selectedColumn === undefined ? "needed" : undefined },
			{
				id: "description",
				name: t("newTicketDescription"),
				kind: form?.template?.required && jiraText === "" ? "needed" : undefined,
			},
			{ id: "epic", name: epic?.name ?? "", kind: epic && faultOfEpic(epic, epics, epicKey) },
			...fields.map((field) => ({
				id: field.id,
				name: field.name,
				kind: unfinished.includes(field.id) ? "date" : faultOf(field, enteredIn(field)),
			})),
		];
		return all.flatMap(({ id, name, kind }) => (kind === undefined ? [] : [{ id, name, kind }]));
	};
	const faults = stopped === undefined ? [] : faultsWith(stopped.unfinished);
	const faultIn = (id: string) => faults.find((one) => one.id === id)?.kind;

	const enter = (id: string, value: Entered) => {
		setStopped((last) => last && { unfinished: last.unfinished.filter((one) => one !== id) });
		edit({ entered: [...(draft?.entered ?? []).filter((one) => one.id !== id), { id, value }] });
	};

	const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (isSending || isLocked) return;
		const unfinished = unfinishedIn(event.currentTarget);
		const [first] = faultsWith(unfinished);
		if (first !== undefined) {
			setStopped({ unfinished });
			focusField(event.currentTarget, first.id);
			return;
		}
		if (selectedType === undefined || selectedColumn === undefined || !form || !project || hold.kind !== "ready")
			return;
		setStopped(undefined);
		const title = summary.trim();
		const id = uuidv7();
		const fresh: Fresh = {
			draft: id,
			project,
			description: jiraText,
			fields: fields.filter(canFill).map((field) => entryOf(field, enteredIn(field))),
			column: selectedColumn.id,
			type: selectedType.id,
			summary: title,
			epic: epic === undefined ? null : epicKey,
			sprint: seenSprint === undefined ? (board.sprint?.id ?? null) : seenSprint,
		};
		const reason = (ended: Ended<Outcome>) => {
			if (ended.kind !== "done") return whyNot(ended, t);
			if (ended.value.kind === "changed") return t("newTicketChanged");
			return ended.value.kind === "needs" ? t("newTicketNeeds", ended.value.fields) : whyNot(ended, t);
		};
		const ended = await press(
			{ id, text: title, sent: title, why: "", older: last },
			() => write.send((ctx) => held.plain.create(fresh, ctx)),
			(ended): Change => {
				if (ended.kind === "done" && ended.value.kind === "changed") setSeenSprint(undefined);
				const why = reason(ended);
				return why === undefined ? null : afterPress(ended, title, why);
			},
		);
		if (ended === undefined) return;
		if (reason(ended) === undefined) return onDone(true);
		// Jira can want another field than the form had.
		const isRefused = ended.kind === "done" && (ended.value.kind === "needs" || ended.value.kind === "refused");
		if (isRefused) void write.send((ctx) => hold.held.plain.again(ctx));
	};

	const error =
		faults.length > 0
			? wordsOfFaults(faults, t)
			: isLocked
				? lock.why || t("newTicketUnknown")
				: sent === null
					? draft?.why || undefined
					: undefined;

	return (
		<Modal.Portal>
			<Modal.Backdrop />
			<Modal.Viewport>
				<Modal.Popup className={`${look.above} ${styles.dialog}`} data-jb-new-dialog="" initialFocus={summaryRef}>
					<form className={styles.form} noValidate onSubmit={(event) => void handleSubmit(event)}>
						<div className={styles.head}>
							<Modal.Title className={styles.title}>{t("newTicketTitle")}</Modal.Title>
							{isHome ? <span className={styles.project}>{`${name} (${key})`}</span> : null}
							<Modal.Close
								render={
									<IconButton
										aria-label={t("newTicketClose")}
										density="compact"
										disabled={isSending}
										hierarchy="tertiary"
									/>
								}
							>
								<CloseIcon />
							</Modal.Close>
						</div>

						<Modal.Body className={styles.body}>
							<NewField
								fault={faultIn("summary")}
								hint={form?.template?.hint}
								label={t("newTicketSummary")}
								name="summary"
								wide
							>
								<Input
									autoFocus
									data-jb-new-summary=""
									disabled={isSending}
									maxLength={MAX_SUMMARY}
									onFocus={(event) => {
										// The next text is another title, not more of the one that Jira has.
										if (isLocked) event.currentTarget.select();
									}}
									onValueChange={(text) => edit({ text })}
									placeholder={t("newTicketSummaryPlaceholder")}
									ref={summaryRef}
									value={summary}
								/>
							</NewField>

							<NewField fault={faultIn("type")} label={t("newTicketType")} name="type">
								<PickOne
									disabled={isSending}
									mark="type"
									onPick={(type) => {
										setStopped(undefined);
										if (type !== null) edit({ type });
									}}
									options={creatableTypes.map((type) => ({ id: type.id, label: <TypeLine type={type} /> }))}
									value={selectedType?.id ?? null}
								>
									{selectedType === undefined ? null : <TypeLine type={selectedType} />}
								</PickOne>
							</NewField>

							<NewField fault={faultIn("column")} label={t("newTicketColumn")} name="column">
								<PickOne
									disabled={isSending}
									mark="column"
									onPick={(column) => {
										if (column !== null) edit({ column });
									}}
									options={board.columns.map(({ id, name }) => ({ id, label: name }))}
									value={selectedColumn?.id ?? null}
								>
									{selectedColumn?.name ?? ""}
								</PickOne>
							</NewField>

							{selectedType === undefined ? null : (
								<DescriptionField
									change={edit}
									disabled={isSending}
									draft={draft}
									fault={faultIn("description")}
									form={form}
									type={selectedType}
								/>
							)}

							{form !== undefined || selectedType === undefined ? null : (
								<FormWait hold={hold} trouble={now?.kind === "failed" ? now.trouble : undefined} />
							)}

							{epic === undefined || (epics.length === 0 && epicKey === null && !epic.required) ? null : (
								<EpicField
									disabled={isSending}
									epicKey={epicKey}
									epics={epics}
									fault={faultIn("epic")}
									field={epic}
									onPick={(key) => edit({ epic: key ?? "" })}
								/>
							)}

							{fields.map((field) => (
								<JiraFieldInput
									disabled={isSending}
									entered={enteredIn(field)}
									fault={faultIn(field.id)}
									field={field}
									held={held}
									jiraHref={isHome && site !== "" ? `${site}/browse/${key}` : ""}
									key={field.id}
									onEnter={(value) => enter(field.id, value)}
								/>
							))}

							{form === undefined ? null : <JiraGets form={form} text={jiraText} />}
						</Modal.Body>

						{error === undefined ? null : (
							<p
								className={styles.error}
								data-jb-new-error=""
								data-locked={isLocked && faults.length === 0 ? "true" : undefined}
								role="alert"
							>
								{error}
							</p>
						)}

						<Foot
							canSend={!isLocked && (form !== undefined || selectedType === undefined)}
							isSending={isSending}
							onClose={onClose}
							onDiscard={() => {
								discard(draft, change);
								onDone(false);
							}}
							typed={hasWords(draft) && !isMade(draft)}
						/>
					</form>
				</Modal.Popup>
			</Modal.Viewport>
		</Modal.Portal>
	);
}

/** A field that stopped the press. */
type Fault = { readonly id: string; readonly name: string; readonly kind: FaultKind };

/** Names the fields of `faults`: what Jira needs, and what has to be put right. */
function wordsOfFaults(faults: readonly Fault[], t: JiraT): string {
	const isNeeded = ({ kind }: Fault) => kind === "needed" || kind === "cannot";
	const needed = faults.filter(isNeeded).map(({ name }) => name);
	if (needed.length > 0) return t("newTicketNeeds", needed);
	return t(
		"newTicketCheck",
		faults.map(({ name }) => name),
	);
}

/** The fields of `form` in which a date has only some of its parts: such an input says that it is empty. */
const unfinishedIn = (form: HTMLFormElement): readonly string[] =>
	[...form.querySelectorAll<HTMLInputElement>("[data-jb-new-field] input")].flatMap((input) =>
		input.validity.badInput ? [input.closest<HTMLElement>("[data-jb-new-field]")?.dataset.jbNewField ?? ""] : [],
	);

/** What the list of epics shows of one. */
type EpicChoice = Pick<Epic, "key" | "name" | "hue">;

/** The epics of the board, and the one that the settings fill in, which can be on no card of it. */
function epicsFor(board: Board, field: FormField | undefined): readonly EpicChoice[] {
	const key = field === undefined ? "" : wordsOf(shownIn(field, undefined));
	if (key === "" || board.epics.some((one) => one.key === key)) return board.epics;
	return [...board.epics, { key, name: "", hue: "grey" }];
}

/** Why the epic `key` can not go to Jira; `undefined`: it can. */
function faultOfEpic(field: FormField, epics: readonly EpicChoice[], key: string | null): FaultKind | undefined {
	if (key === null) return field.required ? "needed" : undefined;
	return epics.some((one) => one.key === key) ? undefined : "gone";
}

/** The epic, out of those of the board: Jira names no choices for it. */
function EpicField({
	field,
	epics,
	epicKey,
	fault,
	disabled,
	onPick,
}: {
	readonly field: FormField;
	readonly epics: readonly EpicChoice[];
	/** `null`: none. */
	readonly epicKey: string | null;
	readonly fault: FaultKind | undefined;
	readonly disabled: boolean;
	readonly onPick: (key: string | null) => void;
}) {
	const { t } = useMessages(messages);
	const none = t(field.required ? "newTicketChoose" : "newTicketNoEpic");
	const chosen = epics.find((one) => one.key === epicKey);
	return (
		<NewField fault={fault} label={field.name} name="epic" needed={field.required}>
			<PickOne
				disabled={disabled}
				mark="epic"
				none={field.required ? undefined : none}
				onPick={onPick}
				options={epics.map((epic) => ({ id: epic.key, label: <EpicLine epic={epic} /> }))}
				value={epicKey}
			>
				{chosen === undefined ? (
					<span className={styles.mutedText}>{epicKey ?? none}</span>
				) : (
					<EpicLine epic={chosen} />
				)}
			</PickOne>
		</NewField>
	);
}

function TypeLine({ type }: { readonly type: TicketType }) {
	return (
		<span className={styles.optionRow}>
			<TypeMarked type={type} />
			<span className={styles.optionText}>{type.name}</span>
		</span>
	);
}

function EpicLine({ epic }: { readonly epic: EpicChoice }) {
	return (
		<span className={styles.optionRow} style={hueStyle(epicHueOf(epic))}>
			<span aria-hidden="true" className={styles.epicDot} />
			<span className={styles.epicKey}>{epic.key}</span>
			<span className={styles.optionText}>{epic.name}</span>
		</span>
	);
}

/** Stands where the fields come, until Jira gave them, or says why it did not. */
function FormWait({
	hold,
	trouble,
}: {
	readonly hold: Hold<typeof OneForm, typeof NOW>;
	readonly trouble: Trouble | undefined;
}) {
	const { t } = useMessages(messages);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const action = useAction(held);
	const reason =
		hold.kind === "failed"
			? hold.error
			: hold.kind === "unavailable"
				? (hold.why ?? "")
				: trouble && t("trouble", trouble.why, trouble.detail);
	if (reason === undefined) return <p className={styles.wait}>{t("newTicketReadingFields")}</p>;
	return (
		<div className={styles.note} data-jb-new-no-form="" role="alert">
			<span>{t("newTicketNoFields", reason)}</span>
			{held === undefined ? null : (
				<Button
					density="compact"
					disabled={action.pending}
					hierarchy="secondary"
					onClick={() => void action.run((ctx) => held.plain.again(ctx))}
					type="button"
				>
					{t("retry")}
				</Button>
			)}
		</div>
	);
}

/** The buttons. "Close" keeps all; "Discard" asks first when something was typed. */
function Foot({
	typed,
	canSend,
	isSending,
	onClose,
	onDiscard,
}: {
	/** Whether something is lost by "Discard". */
	readonly typed: boolean;
	readonly canSend: boolean;
	readonly isSending: boolean;
	readonly onClose: () => void;
	readonly onDiscard: () => void;
}) {
	const { t } = useMessages(messages);
	const [asking, setAsking] = useState<"no" | "yes" | "kept">("no");
	if (asking === "yes") {
		return (
			<Modal.Actions className={styles.actions} role="group">
				<span className={styles.ask} role="alert">
					{t("newTicketDiscardAsk")}
				</span>
				<Button autoFocus hierarchy="tertiary" key="keep" onClick={() => setAsking("kept")} type="button">
					{t("newTicketKeep")}
				</Button>
				<Button data-jb-new-discard-yes="" hierarchy="secondary" key="yes" onClick={onDiscard} type="button">
					{t("newTicketDiscard")}
				</Button>
			</Modal.Actions>
		);
	}
	return (
		<Modal.Actions className={styles.actions}>
			<Button
				// The button that had the focus is gone.
				autoFocus={asking === "kept"}
				className={styles.discard}
				data-jb-new-discard=""
				disabled={isSending}
				hierarchy="tertiary"
				key="discard"
				onClick={() => (typed ? setAsking("yes") : onDiscard())}
				type="button"
			>
				{t("newTicketDiscard")}
			</Button>
			<Button
				data-jb-new-close=""
				disabled={isSending}
				hierarchy="secondary"
				key="close"
				onClick={onClose}
				type="button"
			>
				{t("newTicketClose")}
			</Button>
			<Button
				data-jb-new-submit=""
				disabled={!canSend}
				hierarchy="primary"
				key="send"
				pending={isSending}
				type="submit"
			>
				{isSending ? t("newTicketCreating") : t("newTicketCreate")}
			</Button>
		</Modal.Actions>
	);
}

/** What a draft keeps of a press that was not simply done. `sent`: the ticket is in Jira, or can be. */
function afterPress(ended: Ended<Outcome>, text: string, why: string): Pick<Draft, "sent" | "why"> {
	const free = { sent: null, why };
	// Without words of its own the dialog says where to look for the ticket.
	const unknown = { sent: text, why: "" };
	switch (ended.kind) {
		case "failed":
		case "offline":
			return free;
		case "lost":
			return unknown;
		case "done":
			break;
	}
	switch (ended.value.kind) {
		case "refused":
		case "changed":
		case "choose":
		case "needs":
			return free;
		case "unknown":
			return unknown;
		case "done":
		case "unplaced":
		case "made":
			return { sent: text, why };
	}
}

/** True when focus sits inside a text field, menu, listbox, or another dialog so `c` does not steal input. */
function isTypingContext(target: EventTarget | null): boolean {
	if (!(target instanceof HTMLElement)) return false;
	if (target.isContentEditable) return true;
	const tag = target.tagName;
	if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
	return (
		target.closest(
			'[contenteditable="true"], [role="textbox"], [role="combobox"], [role="dialog"], [role="menu"]',
		) !== null
	);
}
