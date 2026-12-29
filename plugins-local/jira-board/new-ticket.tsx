// Button, `c` keyboard shortcut, and dialog to create a ticket on the current board.

import { Button, Dropdown, Field, IconButton, Input, Modal } from "@earendil-works/elanor-react";
import { AddIcon, CloseIcon, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type Change, type Draft, useDraft } from "./draft.ts";
import { epicHueOf } from "./epic-hue.ts";
import { type HeldBoard, isInUse } from "./hold.ts";
import { hueStyle, TypeMarked } from "./marks.tsx";
import { messages } from "./messages.ts";
import styles from "./new-ticket.module.css";
import type { Board, Outcome } from "./own.ts";
import { type Ended, useWrite, whyNot } from "./use-write.ts";

const NONE_EPIC = "";
const MAX_SUMMARY = 255;

/** Where the title of a new ticket of `board` is kept until it is made. */
const partOf = (board: Board) => `${board.id}:new`;

/** A title that Jira has, or can have: it is not sent again. The last one sent, else the one before it. */
function lockOf(draft: Draft | null): Draft["older"] {
	if (draft === null || draft.sent === null) return draft?.older;
	return { sent: draft.sent, why: draft.why };
}

/** Head button, `c` shortcut listener, and creation dialog for one board. */
export function NewTicket({ held, board }: { readonly held: HeldBoard; readonly board: Board }) {
	const { t } = useMessages(messages);
	const [open, setOpen] = useState(false);
	const trigger = useRef<HTMLButtonElement>(null);
	const { draft, isSending, change } = useDraft(partOf(board));
	const close = () => {
		if (isSending) return;
		// A title that Jira has, or can have, stays with its reason: nobody makes the ticket again by mistake.
		const lock = lockOf(draft);
		change(lock === undefined ? null : { text: lock.sent });
		setOpen(false);
	};
	const creatableTypes = useMemo(
		() => board.types.filter((one) => one.mark !== "epic" && one.mark !== "subtask"),
		[board.types],
	);
	const canCreate = creatableTypes.length > 0 && board.columns.length > 0;

	const openDialog = useCallback(() => {
		if (!canCreate) return;
		setOpen(true);
	}, [canCreate]);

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

			{/* A press beside it does not close it: the title would be gone. */}
			<Modal.Root disablePointerDismissal onOpenChange={(next) => (next ? setOpen(true) : close())} open={open}>
				{open ? (
					<NewTicketDialog
						board={board}
						creatableTypes={creatableTypes}
						held={held}
						key={board.id}
						onClose={close}
						onDone={() => setOpen(false)}
					/>
				) : null}
			</Modal.Root>
		</>
	);
}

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
	/** The ticket is there. */
	readonly onDone: () => void;
}) {
	const { t } = useMessages(messages);
	const write = useWrite(held);
	const summaryRef = useRef<HTMLInputElement | null>(null);
	const { draft, isSending, change, press } = useDraft(partOf(board));
	const summary = draft?.text ?? "";
	const sent = draft?.sent ?? null;
	const lock = isSending ? undefined : [lockOf(draft), draft?.older].find((one) => one?.sent === summary.trim());
	const isLocked = lock !== undefined;
	const [isEmpty, setEmpty] = useState(false);
	const error = isEmpty
		? t("newTicketEmptyTitle")
		: isLocked
			? lock.why || t("newTicketUnknown")
			: sent === null
				? draft?.why || undefined
				: undefined;

	/** The sprint that stood there when the dialog opened, `undefined` after Jira had another one: then the one of now. */
	const [seenSprint, setSeenSprint] = useState<string | null | undefined>(board.sprint?.id ?? null);
	const [typeId, setTypeId] = useState(() => creatableTypes[0]?.id ?? "");
	const [columnId, setColumnId] = useState(() => board.columns[0]?.id ?? "");
	const [epicKey, setEpicKey] = useState(NONE_EPIC);

	const selectedType = creatableTypes.find((one) => one.id === typeId);
	const selectedColumn = board.columns.find((one) => one.id === columnId);
	const selectedEpic = epicKey === NONE_EPIC ? undefined : board.epics.find((one) => one.key === epicKey);

	const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (isSending || isLocked) return;
		const text = summary.trim();
		if (text === "") {
			setEmpty(true);
			summaryRef.current?.focus();
			return;
		}
		// What the person chose is not there any more: the dialog shows it as empty, and nothing takes its place.
		if (selectedType === undefined || selectedColumn === undefined || (epicKey !== NONE_EPIC && !selectedEpic)) {
			setEpicKey(selectedEpic?.key ?? NONE_EPIC);
			return change({ why: t("newTicketChanged"), sent: null, older: lockOf(draft) });
		}
		const fresh = {
			column: selectedColumn.id,
			type: selectedType.id,
			summary: text,
			epic: selectedEpic?.key ?? null,
			sprint: seenSprint === undefined ? (board.sprint?.id ?? null) : seenSprint,
		};
		const ended = await press(
			{ text, sent: text, why: "", older: lockOf(draft) },
			() => write.send((ctx) => held.plain.create(fresh, ctx)),
			(ended, now): Change => {
				const isChanged = ended.kind === "done" && ended.value.kind === "changed";
				if (isChanged) setSeenSprint(undefined);
				const why = isChanged ? t("newTicketChanged") : whyNot(ended, t);
				if (why !== undefined) return afterPress(ended, text, why);
				// After a long wait another title can stand here.
				return now.text.trim() === text ? null : { sent: null, why: "" };
			},
		);
		if (ended !== undefined && whyNot(ended, t) === undefined) onDone();
	};

	return (
		<Modal.Portal>
			<Modal.Backdrop />
			<Modal.Viewport>
				<Modal.Popup className={styles.dialog} data-jb-new-dialog="" initialFocus={summaryRef}>
					<form className={styles.form} onSubmit={(event) => void handleSubmit(event)}>
						<div className={styles.head}>
							<Modal.Title className={styles.title}>{t("newTicketTitle")}</Modal.Title>
							<Modal.Close
								render={
									<IconButton
										aria-label={t("cancel")}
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
							<Field.Root className={styles.field}>
								<Field.Label className={styles.label}>{t("newTicketSummary")}</Field.Label>
								<Input
									autoFocus
									className={styles.summaryInput}
									data-jb-new-summary=""
									disabled={isSending}
									maxLength={MAX_SUMMARY}
									onFocus={(event) => {
										// The next text is another title, not more of the one that Jira has.
										if (isLocked) event.currentTarget.select();
									}}
									onValueChange={(text) => {
										setEmpty(false);
										change(sent === null ? { text, why: "" } : { text });
									}}
									placeholder={t("newTicketSummaryPlaceholder")}
									ref={summaryRef}
									value={summary}
								/>
							</Field.Root>

							<div className={styles.row}>
								<Field.Root className={styles.field}>
									<Field.Label className={styles.label}>{t("newTicketType")}</Field.Label>
									<Dropdown.Root<string>
										onValueChange={(next) => {
											if (next !== null) setTypeId(next);
										}}
										value={selectedType?.id ?? ""}
									>
										<Dropdown.Trigger
											className={styles.selectTrigger}
											data-jb-new-type=""
											density="compact"
											disabled={isSending}
										>
											<Dropdown.Value className={styles.selectValue}>
												{selectedType === undefined ? null : (
													<span className={styles.optionRow}>
														<TypeMarked type={selectedType} />
														<span className={styles.optionText}>{selectedType.name}</span>
													</span>
												)}
											</Dropdown.Value>
											<Dropdown.Icon />
										</Dropdown.Trigger>
										<Dropdown.Portal>
											<Dropdown.Positioner align="start" sideOffset={4}>
												<Dropdown.Popup className={styles.selectPopup}>
													<Dropdown.List>
														{creatableTypes.map((type) => (
															<Dropdown.Item key={type.id} value={type.id}>
																<Dropdown.ItemText>
																	<span className={styles.optionRow}>
																		<TypeMarked type={type} />
																		<span className={styles.optionText}>{type.name}</span>
																	</span>
																</Dropdown.ItemText>
																<Dropdown.ItemIndicator />
															</Dropdown.Item>
														))}
													</Dropdown.List>
												</Dropdown.Popup>
											</Dropdown.Positioner>
										</Dropdown.Portal>
									</Dropdown.Root>
								</Field.Root>

								<Field.Root className={styles.field}>
									<Field.Label className={styles.label}>{t("newTicketColumn")}</Field.Label>
									<Dropdown.Root<string>
										onValueChange={(next) => {
											if (next !== null) setColumnId(next);
										}}
										value={selectedColumn?.id ?? ""}
									>
										<Dropdown.Trigger
											className={styles.selectTrigger}
											data-jb-new-column=""
											density="compact"
											disabled={isSending}
										>
											<Dropdown.Value className={styles.selectValue}>
												{selectedColumn?.name ?? ""}
											</Dropdown.Value>
											<Dropdown.Icon />
										</Dropdown.Trigger>
										<Dropdown.Portal>
											<Dropdown.Positioner align="start" sideOffset={4}>
												<Dropdown.Popup className={styles.selectPopup}>
													<Dropdown.List>
														{board.columns.map((column) => (
															<Dropdown.Item key={column.id} value={column.id}>
																<Dropdown.ItemText>{column.name}</Dropdown.ItemText>
																<Dropdown.ItemIndicator />
															</Dropdown.Item>
														))}
													</Dropdown.List>
												</Dropdown.Popup>
											</Dropdown.Positioner>
										</Dropdown.Portal>
									</Dropdown.Root>
								</Field.Root>
							</div>

							{board.epics.length === 0 ? null : (
								<Field.Root className={styles.field}>
									<Field.Label className={styles.label}>{t("newTicketEpic")}</Field.Label>
									<Dropdown.Root<string>
										onValueChange={(next) => {
											if (next !== null) setEpicKey(next);
										}}
										value={epicKey}
									>
										<Dropdown.Trigger
											className={styles.selectTrigger}
											data-jb-new-epic=""
											density="compact"
											disabled={isSending}
										>
											<Dropdown.Value className={styles.selectValue}>
												{selectedEpic === undefined ? (
													<span className={styles.mutedText}>{t("newTicketNoEpic")}</span>
												) : (
													<span className={styles.optionRow} style={hueStyle(epicHueOf(selectedEpic))}>
														<span aria-hidden="true" className={styles.epicDot} />
														<span className={styles.epicKey}>{selectedEpic.key}</span>
														<span className={styles.optionText}>{selectedEpic.name}</span>
													</span>
												)}
											</Dropdown.Value>
											<Dropdown.Icon />
										</Dropdown.Trigger>
										<Dropdown.Portal>
											<Dropdown.Positioner align="start" sideOffset={4}>
												<Dropdown.Popup className={styles.selectPopup}>
													<Dropdown.List>
														<Dropdown.Item value={NONE_EPIC}>
															<Dropdown.ItemText>
																<span className={styles.mutedText}>{t("newTicketNoEpic")}</span>
															</Dropdown.ItemText>
															<Dropdown.ItemIndicator />
														</Dropdown.Item>
														{board.epics.map((epic) => (
															<Dropdown.Item key={epic.key} value={epic.key}>
																<Dropdown.ItemText>
																	<span className={styles.optionRow} style={hueStyle(epicHueOf(epic))}>
																		<span aria-hidden="true" className={styles.epicDot} />
																		<span className={styles.epicKey}>{epic.key}</span>
																		<span className={styles.optionText}>{epic.name}</span>
																	</span>
																</Dropdown.ItemText>
																<Dropdown.ItemIndicator />
															</Dropdown.Item>
														))}
													</Dropdown.List>
												</Dropdown.Popup>
											</Dropdown.Positioner>
										</Dropdown.Portal>
									</Dropdown.Root>
								</Field.Root>
							)}

							{error === undefined ? null : (
								<p
									className={styles.error}
									data-jb-new-error=""
									data-locked={isLocked ? "true" : undefined}
									role="alert"
								>
									{error}
								</p>
							)}
						</Modal.Body>

						<Modal.Actions className={styles.actions}>
							<Button disabled={isSending} hierarchy="tertiary" onClick={onClose} type="button">
								{t("cancel")}
							</Button>
							<Button
								data-jb-new-submit=""
								disabled={isLocked}
								hierarchy="primary"
								pending={isSending}
								type="submit"
							>
								{isSending ? t("newTicketCreating") : t("newTicketCreate")}
							</Button>
						</Modal.Actions>
					</form>
				</Modal.Popup>
			</Modal.Viewport>
		</Modal.Portal>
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
