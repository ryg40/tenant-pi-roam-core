// "Filled in with": the value that a new ticket gets in a field when the person sets none.

import { Button, Dropdown, Input, TextArea } from "@earendil-works/elanor-react";
import { ExpandMoreIcon, Popover, useMessages, usePopup } from "@earendil-works/pi-roam/v1/web";
import { useId, useRef, useState } from "react";
import { localTime } from "./entered.ts";
import type { HeldProject } from "./hold.ts";
import look from "./look.module.css";
import { settingsMessages } from "./messages-settings.ts";
import type { FieldRow, FieldValue } from "./own.ts";
import { PeopleChoice } from "./people-choice.tsx";
import styles from "./settings.module.css";
import type { Change } from "./settings-fields.tsx";
import ticketStyles from "./ticket.module.css";
import type { SettingsT } from "./use-saves.ts";

type ValueProps = {
	readonly row: FieldRow;
	readonly change: Change;
	/** The revision that the page shows now. */
	readonly revision: number;
};

/** The value of `row`, in the control for its kind. A field that no new ticket has gets none. */
export function ValueField({ held, ...props }: ValueProps & { readonly held: HeldProject }) {
	const { t } = useMessages(settingsMessages);
	const { kind, form, choices } = props.row;
	if (form.every(({ state }) => state === "none")) return <span className={styles.quiet}>–</span>;
	switch (kind) {
		case "other":
			return <span className={styles.quiet}>{t("settingsCannotFill")}</span>;
		case "choice":
		case "choices":
			if (choices === null || choices.length === 0)
				return (
					<span className={styles.quiet}>
						{t(choices === null ? "settingsNoNamedValue" : "settingsNoSharedValue")}
					</span>
				);
			return kind === "choice" ? <OneChoice {...props} /> : <ManyChoices {...props} />;
		case "person":
			return <PersonValue held={held} {...props} />;
		default:
			return <TypedValue {...props} kind={kind} />;
	}
}

const pickedOf = (value: FieldValue | null) => (value?.kind === "picked" ? value.picked : []);

const NOTHING = "";

function OneChoice({ row: { id: field, name, choices, value }, change }: ValueProps) {
	const { t } = useMessages(settingsMessages);
	const now = pickedOf(value)[0];
	const pick = (id: string) => {
		if (id === (now?.id ?? NOTHING)) return;
		const chosen = choices?.find((one) => one.id === id);
		void change({
			kind: "value",
			field,
			value: chosen === undefined ? null : { kind: "picked", picked: [chosen] },
		});
	};
	return (
		<Dropdown.Root<string>
			onValueChange={(id) => {
				if (id !== null) pick(id);
			}}
			value={now?.id ?? NOTHING}
		>
			<Dropdown.Trigger
				aria-label={`${t("settingsValueOf", name)} ${now?.name ?? t("settingsNothing")}`}
				className={styles.select}
				data-jb-value=""
				density="compact"
			>
				<Dropdown.Value className={styles.selectValue}>{now?.name ?? t("settingsNothing")}</Dropdown.Value>
				<Dropdown.Icon />
			</Dropdown.Trigger>
			<Dropdown.Portal>
				<Dropdown.Positioner align="start" sideOffset={4}>
					<Dropdown.Popup className={`${look.above} ${styles.popup}`}>
						<Dropdown.List>
							{[{ id: NOTHING, name: t("settingsNothing") }, ...(choices ?? [])].map((one) => (
								<Dropdown.Item key={one.id} value={one.id}>
									<Dropdown.ItemText>{one.name}</Dropdown.ItemText>
									<Dropdown.ItemIndicator />
								</Dropdown.Item>
							))}
						</Dropdown.List>
					</Dropdown.Popup>
				</Dropdown.Positioner>
			</Dropdown.Portal>
		</Dropdown.Root>
	);
}

/** What the person ticks in the open list, and what stood there when they opened it. */
type Opened = { readonly ids: readonly string[]; readonly was: readonly string[]; readonly revision: number };

/** Several values: they are saved together, when the list closes. While that runs, the list does not open again. */
function ManyChoices({ row: { id: field, name, choices, value }, change, revision }: ValueProps) {
	const { t } = useMessages(settingsMessages);
	const saved = pickedOf(value);
	const [opened, setOpened] = useState<Opened>();
	const [isSaving, setSaving] = useState(false);
	const was = saved.map(({ id }) => id);
	const now = opened?.ids ?? was;
	const names = now.map((id) => [...(choices ?? []), ...saved].find((one) => one.id === id)?.name ?? id).join(", ");
	const close = async () => {
		if (opened === undefined) return;
		const { ids } = opened;
		if (ids.length !== opened.was.length || !opened.was.every((id) => ids.includes(id))) {
			const picked = [...(choices ?? [])].filter(({ id }) => ids.includes(id));
			setSaving(true);
			await change(
				{ kind: "value", field, value: picked.length === 0 ? null : { kind: "picked", picked } },
				opened.revision,
			);
			setSaving(false);
		}
		setOpened(undefined);
	};
	return (
		<Dropdown.Root<string, true>
			multiple
			onOpenChange={(isOpen) => (isOpen ? setOpened({ ids: was, was, revision }) : void close())}
			onValueChange={(ids) => setOpened((before) => before && { ...before, ids })}
			readOnly={isSaving}
			value={[...now]}
		>
			<Dropdown.Trigger
				aria-label={`${t("settingsValueOf", name)} ${names || t("settingsNothing")}`}
				className={styles.select}
				data-jb-value=""
				density="compact"
			>
				<Dropdown.Value className={styles.selectValue}>{names || t("settingsNothing")}</Dropdown.Value>
				<Dropdown.Icon />
			</Dropdown.Trigger>
			<Dropdown.Portal>
				<Dropdown.Positioner align="start" sideOffset={4}>
					<Dropdown.Popup className={`${look.above} ${styles.popup}`}>
						<Dropdown.List>
							{choices?.map((one) => (
								<Dropdown.Item key={one.id} value={one.id}>
									<Dropdown.ItemText>{one.name}</Dropdown.ItemText>
									<Dropdown.ItemIndicator />
								</Dropdown.Item>
							))}
						</Dropdown.List>
					</Dropdown.Popup>
				</Dropdown.Positioner>
			</Dropdown.Portal>
		</Dropdown.Root>
	);
}

function PersonValue({ row: { id: field, name, value }, change, held }: ValueProps & { readonly held: HeldProject }) {
	const { t } = useMessages(settingsMessages);
	const popup = usePopup();
	const now = pickedOf(value)[0];
	return (
		<Popover.Root popup={popup}>
			<Popover.Trigger
				aria-label={`${t("settingsValueOf", name)} ${now?.name ?? t("settingsNothing")}`}
				className={styles.person}
				data-jb-value=""
			>
				<span className={styles.selectValue}>{now?.name ?? t("settingsNothing")}</span>
				<ExpandMoreIcon />
			</Popover.Trigger>
			<Popover.Portal>
				<Popover.Positioner align="start" sideOffset={4}>
					<Popover.Popup className={`${look.above} ${ticketStyles.peoplePopup}`}>
						<PeopleChoice
							chosen={now?.id ?? null}
							label={t("settingsValueOf", name)}
							of={held}
							onPick={(person) => {
								popup.onOpenChange(false);
								if (person?.id === now?.id) return;
								const value: FieldValue | null = person && { kind: "picked", picked: [person] };
								void change({ kind: "value", field, value });
							}}
							search={(text, ctx) => held.plain.people({ text }, ctx)}
							seen={(ctx) => held.plain.seen(ctx)}
						/>
					</Popover.Popup>
				</Popover.Positioner>
			</Popover.Portal>
		</Popover.Root>
	);
}

type TypedKind = Exclude<FieldRow["kind"], "other" | "choice" | "choices" | "person">;

const HINTS = {
	line: "settingsNothing",
	number: "settingsNothing",
	words: "settingsWordsHint",
	ticket: "settingsTicketHint",
} as const;

/** What the person typed and is not saved. */
type Draft = {
	readonly text: string;
	/** The revision that the page showed when they began. */
	readonly revision: number;
	readonly isRefused: boolean;
};

/**
 * A typed value: it is saved with Enter and when the person leaves the field, which is read-only while that runs. What
 * is not saved stays in the field. It is then sent again only when the person asks for it, beside the value of now.
 */
function TypedValue({
	row: { id: field, name, value },
	change,
	revision,
	kind,
}: ValueProps & { readonly kind: TypedKind }) {
	const { t } = useMessages(settingsMessages);
	const noteId = useId();
	const input = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
	const saved = textOf(kind, value);
	/** `undefined`: the field shows what is saved. */
	const [draft, setDraft] = useState<Draft>();
	const [why, setWhy] = useState<string>();
	const [isSaving, setSaving] = useState(false);
	const save = async (isAsked: boolean) => {
		if (draft === undefined || isSaving) return;
		const next = input.current?.validity.badInput
			? { kind: "wrong" as const, why: t("settingsWrongDate") }
			: parsed(kind, draft.text, t);
		if (next.kind === "wrong") return setWhy(next.why);
		const text = textOf(kind, next.value);
		if (text === saved) return setDraft(undefined);
		if (draft.isRefused && !isAsked) return;
		setDraft({ ...draft, text });
		setSaving(true);
		const isSaved = await change(
			{ kind: "value", field, value: next.value },
			draft.isRefused ? revision : draft.revision,
		);
		setSaving(false);
		setDraft(isSaved ? undefined : { ...draft, text, isRefused: true });
	};
	// A save whose answer was lost can have arrived after all.
	const isRefused = draft?.isRefused === true && draft.text !== saved;
	const hasNote = why !== undefined || isRefused;
	const shared = {
		"aria-describedby": hasNote ? noteId : undefined,
		"aria-invalid": why === undefined ? undefined : true,
		"aria-label": t("settingsValueOf", name),
		"data-jb-value": "",
		onBlur: () => void save(false),
		onKeyDown: (event: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
			if (event.key === "Escape" && !isSaving) {
				setDraft(undefined);
				setWhy(undefined);
			} else if (event.key === "Enter" && kind !== "text" && !event.nativeEvent.isComposing) {
				void save(true);
			}
		},
		readOnly: isSaving,
		ref: input,
		value: draft?.text ?? saved,
	};
	const type = (text: string) => {
		setDraft({ text, revision: draft?.revision ?? revision, isRefused: draft?.isRefused ?? false });
		setWhy(undefined);
	};
	return (
		<div className={styles.typed}>
			{kind === "text" ? (
				<TextArea {...shared} maxLength={32_767} onValueChange={type} placeholder={t("settingsNothing")} rows={2} />
			) : kind === "date" || kind === "time" ? (
				<input
					{...shared}
					className={styles.date}
					onChange={(event) => type(event.currentTarget.value)}
					type={kind === "date" ? "date" : "datetime-local"}
				/>
			) : (
				<Input
					{...shared}
					inputMode={kind === "number" ? "decimal" : undefined}
					maxLength={32_767}
					onValueChange={type}
					placeholder={t(HINTS[kind])}
				/>
			)}
			{hasNote ? (
				<div className={styles.wrong} id={noteId}>
					{why === undefined ? null : <p role="alert">{why}</p>}
					{isRefused ? <p>{t("settingsValueNow", saved || t("settingsNothing"))}</p> : null}
				</div>
			) : null}
			{isRefused ? (
				// Enter does the same, but a long text and a date on a phone have no Enter.
				<Button
					className={styles.press}
					data-jb-value-over=""
					hierarchy="secondary"
					onClick={() => {
						input.current?.focus();
						void save(true);
					}}
					pending={isSaving}
				>
					{t("settingsTextOver")}
				</Button>
			) : null}
		</div>
	);
}

/** `value` as the person types it. */
function textOf(kind: TypedKind, value: FieldValue | null): string {
	if (value === null || value.kind === "picked") return "";
	if (value.kind === "words") return value.words.join(" ");
	return kind === "time" ? localTime(value.text) : value.text;
}

type Parsed =
	| { readonly kind: "value"; readonly value: FieldValue | null }
	| { readonly kind: "wrong"; readonly why: string };

/** What the person typed as a value, or what is wrong with it. An empty field is no value. */
function parsed(kind: TypedKind, typed: string, t: SettingsT): Parsed {
	const text = typed.trim();
	const wrong = (why: string): Parsed => ({ kind: "wrong", why });
	const good = (text: string): Parsed => ({ kind: "value", value: { kind: "text", text } });
	if (text === "") return { kind: "value", value: null };
	switch (kind) {
		case "number":
			return Number.isFinite(Number(text)) ? good(text) : wrong(t("settingsWrongNumber"));
		case "date":
			return /^[1-9]\d{3}-\d{2}-\d{2}$/.test(text) ? good(text) : wrong(t("settingsWrongDate"));
		case "time":
			return /^[1-9]\d{3}-/.test(text) ? good(new Date(text).toISOString()) : wrong(t("settingsWrongDate"));
		case "ticket": {
			const key = text.toUpperCase();
			return /^[A-Z][A-Z0-9_]*-\d+$/.test(key) ? good(key) : wrong(t("settingsWrongTicket"));
		}
		case "words": {
			const words = [...new Set(text.split(/\s+/))];
			if (words.length > 50 || words.some((word) => word.length > 255)) return wrong(t("settingsWrongWords"));
			return { kind: "value", value: { kind: "words", words } };
		}
		case "line":
		case "text":
			return good(text);
	}
}
