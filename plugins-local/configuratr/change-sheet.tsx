// The sheet of one change: the new value, then servr's review of it, then the save. Nothing is written before Save, and
// one review is good for one save.

import { Button, ControlAndLabel, Input, TextArea } from "@earendil-works/elanor-react";
import {
	ErrorLine,
	PickRow,
	RowList,
	SheetFrame,
	useAction,
	useMessages,
	useSheet,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { HARNESS_NAMES, HARNESSES, SLOT_HARNESS } from "./harnesses.ts";
import { unreadOf } from "./hold.ts";
import { messages } from "./messages.ts";
import type { Change, Copy, Harness, Review, Saved, SavedFile, Setting, Setup } from "./own.ts";
import styles from "./setup-view.module.css";
import type { SetupHeld } from "./states.tsx";
import { hasHidden } from "./veil.ts";

/** What a sheet is open for. */
export type Target =
	| { readonly kind: "skill"; readonly path: string; readonly harness: Harness; readonly on: boolean }
	| { readonly kind: "setting"; readonly harness: Harness; readonly key: string }
	| { readonly kind: "role"; readonly role: string; readonly harness: Harness }
	| { readonly kind: "slot"; readonly slot: string }
	| { readonly kind: "copies"; readonly file: SavedFile; readonly path: string };

const SHEET = "change";

/** A section's sheet, to place in it, and what opens it. */
export function useChangeSheet(held: SetupHeld, setup: Setup) {
	const sheet = useSheet();
	const [target, setTarget] = useState<Target>();
	const open = (next: Target) => {
		setTarget(next);
		sheet.open(SHEET);
	};
	const close = () => sheet.close();
	const shown =
		target !== undefined && sheet.isOpen(SHEET) ? (
			<TargetSheet held={held} onClose={close} setup={setup} target={target} />
		) : null;
	return { open, sheet: shown };
}

type SheetProps = { readonly held: SetupHeld; readonly setup: Setup; readonly onClose: () => void };

function TargetSheet({ target, ...props }: SheetProps & { readonly target: Target }) {
	switch (target.kind) {
		case "skill":
			return <SkillSheet {...props} target={target} />;
		case "setting":
			return <SettingSheet {...props} target={target} />;
		case "role":
			return <RoleSheet {...props} target={target} />;
		case "slot":
			return <SlotSheet {...props} target={target} />;
		case "copies":
			return <CopiesSheet {...props} target={target} />;
	}
}

type TargetOf<K extends Target["kind"]> = { readonly target: Extract<Target, { kind: K }> };

function SkillSheet({ held, setup, onClose, target }: SheetProps & TargetOf<"skill">) {
	const { t } = useMessages(messages);
	const { path, harness, on } = target;
	const skill = setup.skills.find((each) => each.path === path);
	const cell = skill?.cells[harness];
	const steps = useSteps(held);
	const change: Change = { kind: "skill", path, harness, on };
	const { ask } = steps;
	const locked = cell === undefined || cell.lock !== null || cell.on === null;
	const unread = cell?.on === null ? unreadOf(setup, "settings", harness) : undefined;
	const asked = useRef(false);
	// A switch says the whole change, so its review starts with the sheet.
	useEffect(() => {
		if (locked || asked.current) return;
		asked.current = true;
		ask({ kind: "skill", path, harness, on });
	}, [ask, harness, locked, on, path]);
	const name = t("skillFor", skill?.name ?? path, HARNESS_NAMES[harness]);
	// The lock of before the save: afterwards the row can have another one.
	if (locked && steps.step.kind === "edit")
		return (
			<SheetFrame onClose={onClose} title={name}>
				<div className={styles.sheet} data-setup-sheet="locked">
					<div className={styles.hint}>
						<strong>{t("cannotChange")}</strong>
						<p>{unread === undefined ? cell?.lock : t("unread", unread.path)}</p>
					</div>
				</div>
			</SheetFrame>
		);
	return (
		<ChangeFrame
			backup={t(harness === "pi" ? "backupSetting" : "backupLink")}
			change={change}
			onClose={onClose}
			steps={steps}
			title={t("turn", name, on)}
		>
			{cell?.hint === undefined || cell.hint === null ? null : <p>{cell.hint}</p>}
		</ChangeFrame>
	);
}

function SettingSheet({ held, setup, onClose, target: { harness, key } }: SheetProps & TargetOf<"setting">) {
	const { t } = useMessages(messages);
	const setting = setup.files.find((file) => file.harness === harness)?.settings.find((each) => each.key === key);
	const steps = useSteps(held);
	const [value, setValue] = useState(() => startOf(setting));
	const [entry, setEntry] = useState("");
	if (setting === undefined) {
		const unread = unreadOf(setup, "settings", harness);
		return unread === undefined ? null : (
			<SheetFrame onClose={onClose} title={key}>
				<div className={styles.sheet} data-setup-sheet="unread">
					<p>{t("unread", unread.path)}</p>
				</div>
			</SheetFrame>
		);
	}
	const { control } = setting;
	const now = <Lines lines={setting.lines} />;
	// Only before the review: a saved value can be a hidden one from then on, and its answer must still show.
	if ((control.kind === "read-only" || control.kind === "hidden") && steps.step.kind === "edit")
		return (
			<SheetFrame onClose={onClose} title={key}>
				<div className={styles.sheet} data-setup-sheet="read-only">
					{now}
					<p className={styles.note}>{t(control.kind === "hidden" ? "hidden" : "readOnly")}</p>
				</div>
			</SheetFrame>
		);
	const levels = control.kind === "levels";
	const change: Change = {
		kind: "setting",
		harness,
		key,
		entry: levels ? entry.trim() : null,
		value: levels && value === "" ? null : value,
	};
	return (
		<ChangeFrame
			backup={t("backupSetting")}
			change={change}
			incomplete={levels ? entry.trim() === "" : value.trim() === ""}
			onClose={onClose}
			steps={steps}
			title={t("change", `${HARNESS_NAMES[harness]} ${key}`)}
		>
			{now}
			{control.kind === "list" ? (
				<ControlAndLabel label={t("newList")}>
					<TextArea data-setup-value="" monospace onValueChange={setValue} rows={8} value={value} />
				</ControlAndLabel>
			) : control.kind === "choice" ? (
				<Pick label={t("newValue")} onPick={setValue} options={withNow(control.choices, setting)} value={value} />
			) : levels ? (
				<>
					<ControlAndLabel label={t("entry")}>
						<Input autoComplete="off" data-setup-entry="" onValueChange={setEntry} value={entry} />
					</ControlAndLabel>
					<Pick
						label={t("newValue")}
						none={t("removeEntry")}
						onPick={setValue}
						options={setup.levels}
						value={value}
					/>
				</>
			) : (
				<ControlAndLabel
					description={control.kind === "int" ? t("range", control.low, control.high) : undefined}
					label={t("newValue")}
				>
					<Input
						autoComplete="off"
						data-setup-value=""
						inputMode={control.kind === "int" ? "numeric" : undefined}
						onValueChange={setValue}
						value={value}
					/>
				</ControlAndLabel>
			)}
		</ChangeFrame>
	);
}

function RoleSheet({ held, setup, onClose, target: { role, harness } }: SheetProps & TargetOf<"role">) {
	const { t } = useMessages(messages);
	const now = setup.roles.cells.find((cell) => cell.role === role && cell.harness === harness);
	const steps = useSteps(held);
	const model = useModel(now);
	return (
		<ChangeFrame
			backup={t("backupSetting")}
			change={{ kind: "role", role, harness, value: model.chosen }}
			incomplete={model.chosen.model === ""}
			onClose={onClose}
			remove={now === undefined ? undefined : { kind: "role", role, harness, value: null }}
			steps={steps}
			title={t("change", t("roleName", role, HARNESS_NAMES[harness]))}
		>
			<ModelFields levels={setup.levels} model={model} />
		</ChangeFrame>
	);
}

function SlotSheet({ held, setup, onClose, target: { slot } }: SheetProps & TargetOf<"slot">) {
	const { t } = useMessages(messages);
	const now = setup.roles.filled.find((each) => each.slot === slot);
	const steps = useSteps(held);
	const listed = HARNESSES.find((name) => name === now?.harness);
	// The model of a harness that is not in the list is none of the harness that the form offers.
	const model = useModel(listed === undefined && now?.harness != null ? undefined : now);
	const harnesses = HARNESSES.map((name) => ({ value: name, label: HARNESS_NAMES[name] }));
	const [harness, setHarness] = useState<Harness>(listed ?? SLOT_HARNESS);
	return (
		<ChangeFrame
			backup={t("backupSetting")}
			change={{ kind: "slot", slot, value: { harness, ...model.chosen } }}
			incomplete={model.chosen.model === ""}
			onClose={onClose}
			remove={now === undefined ? undefined : { kind: "slot", slot, value: null }}
			steps={steps}
			title={t("change", t("slot", slot))}
		>
			{harnesses.length === 1 ? null : (
				<RowList>
					<PickRow
						data={{ "data-setup-pick": "harness" }}
						label={t("harness")}
						onPick={setHarness}
						options={harnesses}
						presentation="dropdown"
						value={harness}
					/>
				</RowList>
			)}
			<ModelFields levels={setup.levels} model={model} />
		</ChangeFrame>
	);
}

/** The copies of a file from before its last saves; the one that is chosen gets the same review as a change. */
function CopiesSheet({ held, onClose, target: { file, path } }: SheetProps & TargetOf<"copies">) {
	const { t } = useMessages(messages);
	const steps = useSteps(held);
	const { error, run } = useAction(held);
	const [copies, setCopies] = useState<readonly Copy[]>();
	const { plain } = held;
	const readNow = async () => {
		const result = await run((ctx) => plain.copies({ file }, ctx));
		if (result.kind === "done") setCopies(result.value);
	};
	const latest = useRef(readNow);
	latest.current = readNow;
	const choosing = steps.step.kind === "edit";
	// Also after a refused save: the file or its copies can be others now.
	useEffect(() => {
		if (choosing) void latest.current();
	}, [choosing]);
	return (
		<ChangeFrame backup={t("backupSetting")} onClose={onClose} steps={steps} title={t("copiesOf", path)}>
			<p className={styles.note}>{t("copiesWhat")}</p>
			{error !== undefined ? (
				<ErrorLine text={error} />
			) : copies === undefined ? (
				<p className={styles.note}>{t("readingCopies")}</p>
			) : copies.length === 0 ? (
				<p>{t("noCopies")}</p>
			) : (
				<RowList>
					{copies.map(({ copy, at, readable, changed }) => (
						<ValueRow
							data={{ "data-setup-copy": copy }}
							description={readable ? t("copyChanged", changed) : t("copyUnread")}
							key={copy}
							label={t("copyAt", at)}
							onChoose={readable && !steps.pending ? () => steps.ask({ kind: "back", file, copy }) : undefined}
						/>
					))}
				</RowList>
			)}
		</ChangeFrame>
	);
}

/** The fields of a model and its thinking level, from what the table names now. */
function useModel(now: { readonly model: string | null; readonly thinking: string | null } | undefined) {
	const [model, setModel] = useState(() => (now?.model != null && !hasHidden(now.model) ? now.model : ""));
	const [thinking, setThinking] = useState(now?.thinking ?? "");
	return { setModel, setThinking, chosen: { model: model.trim(), thinking: thinking === "" ? null : thinking } };
}

function ModelFields({
	model: { chosen, setModel, setThinking },
	levels,
}: {
	readonly model: ReturnType<typeof useModel>;
	readonly levels: readonly string[];
}) {
	const { t } = useMessages(messages);
	return (
		<>
			<ControlAndLabel label={t("model")}>
				<Input autoComplete="off" data-setup-value="" onValueChange={setModel} value={chosen.model} />
			</ControlAndLabel>
			<Pick
				label={t("thinking")}
				none={t("noThinking")}
				onPick={setThinking}
				options={levels}
				value={chosen.thinking ?? ""}
			/>
		</>
	);
}

/** A choice of texts; `none` names the empty one. */
function Pick({
	label,
	options,
	value,
	none,
	onPick,
}: {
	readonly label: string;
	readonly options: readonly string[];
	readonly value: string;
	readonly none?: string;
	readonly onPick: (value: string) => void;
}) {
	const { t } = useMessages(messages);
	const rows = options.map((option) => ({ value: option, label: option }));
	return (
		<RowList>
			<PickRow
				data={{ "data-setup-pick": "value" }}
				label={label}
				onPick={onPick}
				options={none === undefined ? rows : [{ value: "", label: none }, ...rows]}
				placeholder={t("notSet")}
				presentation="dropdown"
				value={value}
			/>
		</RowList>
	);
}

/** Where a change is: its value, its review, or saved. */
type Step =
	| { readonly kind: "edit" }
	| { readonly kind: "review"; readonly review: Review; readonly change: Change }
	| { readonly kind: "saved"; readonly saved: Saved };

const EDIT: Step = { kind: "edit" };

function useSteps(held: SetupHeld) {
	const { pending, error, run } = useAction(held);
	const [step, setStep] = useState<Step>(EDIT);
	const { plain } = held;
	const askNow = async (change: Change) => {
		const result = await run((ctx) => plain.review(change, ctx));
		if (result.kind === "done") setStep({ kind: "review", review: result.value, change });
	};
	// One function for the sheet's life, for the effect of a skill's sheet.
	const latest = useRef(askNow);
	latest.current = askNow;
	const [ask] = useState(() => (change: Change) => void latest.current(change));
	const save = async (ticket: string) => {
		const result = await run((ctx) => plain.save({ ticket }, ctx));
		// A refused save used its review up: the next one starts from the value.
		setStep(result.kind === "done" ? { kind: "saved", saved: result.value } : EDIT);
	};
	return { step, pending, error, ask, save, edit: () => setStep(EDIT) };
}

function ChangeFrame({
	title,
	change,
	remove,
	incomplete = false,
	backup,
	steps,
	onClose,
	children,
}: {
	readonly title: string;
	/** What Review asks for; none where the fields ask by themselves. */
	readonly change?: Change;
	/** The change that takes the entry away, where there is one. */
	readonly remove?: Change | undefined;
	readonly incomplete?: boolean;
	/** What servr keeps of the file before a save. */
	readonly backup: string;
	readonly steps: ReturnType<typeof useSteps>;
	readonly onClose: () => void;
	/** The fields of the new value. */
	readonly children: ReactNode;
}) {
	const { t } = useMessages(messages);
	const { step, pending, error, ask, save, edit } = steps;
	return (
		<SheetFrame onClose={onClose} title={title}>
			<div className={styles.sheet} data-setup-sheet={step.kind}>
				{step.kind === "edit" ? (
					<>
						{children}
						{pending ? <p className={styles.note}>{t("reviewing")}</p> : null}
						{error === undefined ? null : <ErrorLine text={error} />}
						<div className={styles.actions}>
							{remove === undefined ? null : (
								<Button
									data-setup-remove=""
									disabled={pending}
									hierarchy="tertiary"
									onClick={() => ask(remove)}
								>
									{t("remove")}
								</Button>
							)}
							{change === undefined ? null : (
								<Button data-setup-review="" disabled={pending || incomplete} onClick={() => ask(change)}>
									{t("review")}
								</Button>
							)}
						</div>
					</>
				) : step.kind === "review" ? (
					<>
						<Reviewed change={step.change} review={step.review} />
						{step.review.rest ? <p className={styles.hint}>{t("copyRest")}</p> : null}
						{step.review.changed ? <p className={styles.hint}>{backup}</p> : null}
						<div className={styles.actions}>
							<Button
								data-setup-back=""
								disabled={pending}
								hierarchy="tertiary"
								onClick={step.change.kind === "skill" ? onClose : edit}
							>
								{t(step.change.kind === "skill" ? "close" : "back")}
							</Button>
							{step.review.changed ? (
								<Button
									data-setup-save=""
									disabled={pending}
									hierarchy="primary"
									onClick={() => void save(step.review.ticket)}
								>
									{t("save")}
								</Button>
							) : null}
						</div>
					</>
				) : (
					<>
						<output className={step.saved.problem === null ? styles.savedOk : styles.alert}>
							{t(step.saved.problem === null ? "saved" : "savedPart")}
						</output>
						{step.saved.problem === null ? <p>{t("newSession")}</p> : <ErrorLine text={step.saved.problem} />}
						{step.saved.backup === null ? null : <p className={styles.path}>{t("backup", step.saved.backup)}</p>}
						<div className={styles.actions}>
							<Button data-setup-close="" onClick={onClose}>
								{t("close")}
							</Button>
						</div>
					</>
				)}
			</div>
		</SheetFrame>
	);
}

/** The value before and after, and the file. For a skill servr names its steps instead of values. */
function Reviewed({ change, review }: { readonly change: Change; readonly review: Review }) {
	const { t } = useMessages(messages);
	const { path, changed, lines } = review;
	const part = (label: string, words: readonly string[]) => (
		<>
			<dt>{label}</dt>
			{words.map((line) => (
				<dd key={line}>{line}</dd>
			))}
		</>
	);
	const of = (sign: "-" | "+") => lines.filter((line) => line.sign === sign).map(({ text }) => text);
	const or = (words: readonly string[], none: string) => (words.length === 0 ? [none] : words);
	return (
		<dl className={styles.review} data-setup-diff="">
			{part(t("file"), [path])}
			{!changed ? (
				part(t("valueNow"), [t(change.kind === "back" ? "copySame" : "same")])
			) : change.kind === "skill" ? (
				<>
					{part(t("before"), [t(change.on ? "off" : "on")])}
					{part(t("after"), [t(change.on ? "on" : "off")])}
					<dt>{t("steps")}</dt>
					<dd>
						<ol className={styles.steps}>
							{lines.map(({ text }, index) => (
								// biome-ignore lint/suspicious/noArrayIndexKey: static review steps in fixed order.
								<li key={index}>{text}</li>
							))}
						</ol>
					</dd>
				</>
			) : (
				<>
					{part(t("before"), or(of("-"), t("notSet")))}
					{part(t("after"), or(of("+"), t("notSet")))}
				</>
			)}
		</dl>
	);
}

function Lines({ lines }: { readonly lines: Setting["lines"] }) {
	const { t } = useMessages(messages);
	return (
		<dl className={styles.review} data-setup-now="">
			<dt>{t("valueNow")}</dt>
			{(lines ?? [t("notSet")]).map((line) => (
				<dd key={line}>{line}</dd>
			))}
			{lines?.length === 0 ? <dd>{t("none")}</dd> : null}
		</dl>
	);
}

/** What a setting's field starts with: its value; a level is chosen anew for each entry. */
function startOf(setting: Setting | undefined): string {
	if (setting === undefined || setting.control.kind === "levels") return "";
	return (setting.lines ?? []).join("\n");
}

/** The choices with the value that the file has now, which servr also takes. */
function withNow(choices: readonly string[], { lines }: Setting): readonly string[] {
	const [now] = lines ?? [];
	return now === undefined || choices.includes(now) ? choices : [...choices, now];
}
