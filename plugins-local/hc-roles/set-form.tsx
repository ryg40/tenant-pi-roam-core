// The roles of a space. Each pick is kept at once, over the set that the page shows: a change of another window in
// between is not written over.

import { Button } from "@earendil-works/elanor-react";
import {
	ErrorLine,
	InputRow,
	PickRow,
	RowHeading,
	RowList,
	RowNote,
	useAction,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import type { HeldSet } from "./hold.ts";
import { messages } from "./messages.ts";
import { OFF_TABLE } from "./off-table.ts";
import { type Choice, MAX_REVIEWERS, type Model, type Models, type RoleSet, type ShownSet } from "./own.ts";
import { offeredLevels, pastedSet } from "./paste.ts";
import styles from "./roles.module.css";

/** The value of "no model" and of "no level". No label and no level is this. */
const ANY = "/any";

/** The roles with one model. */
export const SINGLE = ["coordinator", "researcher", "worker"] as const;

/** What the parts of the form take: the models are those of the space's machine. */
type FormProps = { readonly held: HeldSet; readonly kept: ShownSet; readonly models: Models };

/** Keeps another set over the shown one; `error` says why it was not kept. */
function useSave(held: HeldSet, { space, revision }: ShownSet) {
	const action = useAction(held);
	const { t } = useMessages(messages);
	const [changed, setChanged] = useState(false);
	const save = async (roles: RoleSet) => {
		const result = await action.run((ctx) => held.plain.save({ space, revision, roles }, ctx));
		if (result.kind !== "busy") setChanged(result.kind === "done" && result.value === "changed");
	};
	return { save, error: changed ? t("changed") : action.error };
}

type Save = (roles: RoleSet) => Promise<void>;

/** The form. */
export function SetForm({ held, kept, models }: FormProps) {
	const { save, error } = useSave(held, kept);
	return (
		<div className={styles.panel} data-hc-roles-set={kept.revision} data-tenant-parts="">
			<SetNotes kept={kept} models={models} />
			<div className={styles.roles} data-tenant-parts="">
				{SINGLE.map((role) => (
					<OneRole card={CARD} key={role} kept={kept} models={models} role={role} save={save} />
				))}
				<Reviewers card={CARD} kept={kept} models={models} save={save} />
			</div>
			<ErrorLine text={error} />
		</div>
	);
}

/** Each role of the page is a panel; the choice of one role in the rail is in a popup and is none. */
const CARD = { "data-tenant-card": "" };

/** The choice of one tile of the rail, with the same rows as the form: a role, or all reviewers. */
export function RoleForm({
	held,
	kept,
	models,
	role,
}: FormProps & { readonly role: (typeof SINGLE)[number] | "reviewer" }) {
	const { save, error } = useSave(held, kept);
	return (
		<div className={styles.panel} data-hc-roles-set={kept.revision}>
			<SetNotes kept={kept} models={models} />
			{role === "reviewer" ? (
				<Reviewers kept={kept} models={models} save={save} />
			) : (
				<OneRole kept={kept} models={models} role={role} save={save} />
			)}
			<ErrorLine text={error} />
		</div>
	);
}

const WARNING = { "data-semantic": "warning", "data-tenant-notice": "" };

/** What is not as it should be with the models or with the kept set. */
function SetNotes({ kept: { lost }, models }: Omit<FormProps, "held">) {
	const { t } = useMessages(messages);
	return (
		<>
			{models.kind === "read" ? null : (
				<p className={styles.quiet} {...(models.kind === "failed" ? WARNING : {})}>
					{models.kind === "reading" ? t("modelsReading") : t("modelsFailed", models.detail)}
				</p>
			)}
			{models.kind === "read" && models.note !== "" ? <p className={styles.quiet}>{models.note}</p> : null}
			{lost.length === 0 ? null : (
				<p className={styles.quiet} data-hc-roles-lost={lost.join(" ")} {...WARNING}>
					{t("leftOut", lost)}
				</p>
			)}
		</>
	);
}

type RowsProps = Omit<FormProps, "held"> & { readonly save: Save; readonly card?: typeof CARD };

const knownIn = (models: Models) => (models.kind === "read" ? models.models : undefined);

/** A role with one model. */
function OneRole({
	card,
	kept: { roles },
	models,
	role,
	save,
}: RowsProps & { readonly role: (typeof SINGLE)[number] }) {
	const { t } = useMessages(messages);
	return (
		<div {...card}>
			<div className={styles.role} data-hc-roles-role={role}>
				<RowHeading>{role === "researcher" ? t("researcherAndScout") : t("role", role)}</RowHeading>
				<RowList data={{ "data-tenant-list": "" }}>
					<ChoiceRows
						choice={roles[role]}
						models={knownIn(models)}
						onPick={(choice) => save({ ...roles, [role]: choice })}
					/>
				</RowList>
			</div>
		</div>
	);
}

/** The reviewers in their order, and the place for one more. */
function Reviewers({ card, kept: { roles }, models, save }: RowsProps) {
	const { t } = useMessages(messages);
	const { reviewers } = roles;
	const setReviewers = (next: readonly (Choice | null)[]) =>
		save({ ...roles, reviewers: next.filter((choice) => choice !== null) });
	const without = (at: number) =>
		knownIn(models)?.filter(({ label }) => reviewers.every((one, i) => i === at || one.model !== label));
	return (
		<>
			{reviewers.map((reviewer, at) => (
				<div {...card} key={reviewer.model}>
					<div className={styles.role} data-hc-roles-role={`reviewer${at + 1}`}>
						<RowHeading>{at === 0 ? t("mainReviewer") : t("reviewer", at + 1)}</RowHeading>
						<RowList data={{ "data-tenant-list": "" }}>
							<ChoiceRows
								choice={reviewer}
								models={without(at)}
								none={t("takeAway")}
								onPick={(choice) => setReviewers(reviewers.with(at, choice as Choice))}
							/>
							{at === 0 ? null : (
								<RowNote
									end={
										<Button
											data-hc-roles-up=""
											density="compact"
											hierarchy="tertiary"
											onClick={() =>
												setReviewers(reviewers.toSpliced(at - 1, 2, reviewer, reviewers[at - 1]!))
											}
										>
											{t("moveUp")}
										</Button>
									}
								>
									{" "}
								</RowNote>
							)}
						</RowList>
					</div>
				</div>
			))}
			{reviewers.length === MAX_REVIEWERS ? null : (
				<div {...card}>
					<div className={styles.role} data-hc-roles-role="new-reviewer">
						<RowHeading>{reviewers.length === 0 ? t("mainReviewer") : t("addReviewer")}</RowHeading>
						<RowList data={{ "data-tenant-list": "" }}>
							<ChoiceRows
								choice={null}
								key={reviewers.length}
								models={without(-1)}
								onPick={(choice) => setReviewers([...reviewers, choice])}
							/>
						</RowList>
					</div>
				</div>
			)}
		</>
	);
}

/** The model of a role and its level. */
function ChoiceRows({
	choice,
	models,
	none,
	onPick,
}: {
	readonly choice: Choice | null;
	/** `undefined`: not known, so nothing can be picked. */
	readonly models: readonly Model[] | undefined;
	/** The word for "no model", when it is not "Any". */
	readonly none?: string;
	readonly onPick: (choice: Choice | null) => unknown;
}) {
	const { t } = useMessages(messages);
	const model = models?.find(({ label }) => label === choice?.model);
	const levels = model === undefined ? [] : offeredLevels(model);
	const level = choice?.level ?? null;
	const name = choice?.model.split("/").at(-1) ?? "";
	return (
		<>
			<PickRow
				data={{ "data-hc-roles-model": choice?.model ?? "" }}
				description={model?.problem || undefined}
				label={t("model")}
				onPick={
					models === undefined
						? undefined
						: (label) => {
								const next = models.find((one) => one.label === label);
								if (next === undefined) return onPick(null);
								const offered = offeredLevels(next);
								const kept = level !== null && offered.includes(level) ? level : null;
								// Without a level such a model does not start. `high` is what the helper takes for the old names.
								const needed = offered.includes("high") ? "high" : (offered.at(-1) ?? null);
								onPick({ model: next.label, level: kept ?? (next.needsLevel ? needed : null) });
							}
				}
				options={[
					{ value: ANY, label: none ?? t("any") },
					...(models ?? []).map((one) => ({
						value: one.label,
						label: t(
							"modelLabel",
							one.name,
							one.family === OFF_TABLE.family ? OFF_TABLE.label : one.harness,
							one.account,
						),
					})),
				]}
				// A kept model that this machine does not list stays kept, and the helper refuses it.
				placeholder={models === undefined ? name : t("notAvailable", name)}
				value={choice === null ? ANY : (model?.label ?? "")}
			/>
			{choice === null || model === undefined ? null : (
				<PickRow
					data={{ "data-hc-roles-level": level ?? "" }}
					label={t("level")}
					onPick={(value) => onPick({ ...choice, level: levels.find((one) => one === value) ?? null })}
					options={[
						...(model.needsLevel ? [] : [{ value: ANY, label: t("anyLevel") }]),
						...levels.map((one) => ({ value: one, label: one })),
					]}
					// A kept level that is not offered stays: the helper decides about it.
					placeholder={level ?? undefined}
					value={level === null ? ANY : levels.includes(level) ? level : ""}
				/>
			)}
		</>
	);
}

/** The field for a line of the helper, and why it is there. */
export function Paste({ held, kept, models }: FormProps) {
	const action = useAction(held);
	const [text, setText] = useState("");
	const [note, setNote] = useState("");
	const { t } = useMessages(messages);
	const off = models.kind !== "read" || action.pending || text.trim() === "";
	const use = async () => {
		if (off) return;
		const { space, revision } = kept;
		const pasted = pastedSet(text, models.models, kept.roles);
		if (pasted === undefined) return setNote(t("pasteNone"));
		setNote("");
		const result = await action.run((ctx) => held.plain.save({ space, revision, roles: pasted.roles }, ctx));
		if (result.kind !== "done") return;
		if (result.value === "changed") return setNote(t("changed"));
		// What the owner typed meanwhile stays.
		setText((now) => (now === text ? "" : now));
		if (pasted.left.length > 0) setNote(t("pasteLeft", pasted.left.join("; ")));
	};
	return (
		<section data-hc-roles-paste="" data-tenant-card="">
			<div className={styles.role}>
				<RowHeading>{t("paste")}</RowHeading>
				<RowList data={{ "data-tenant-list": "" }}>
					<RowNote>{t("ownSets")}</RowNote>
					<InputRow
						end={
							<Button data-hc-roles-use="" density="compact" disabled={off} onClick={use}>
								{t("pasteUse")}
							</Button>
						}
						label={t("pasteLabel")}
						onChange={setText}
						onSubmit={use}
						placeholder={t("pasteHint")}
						value={text}
					/>
				</RowList>
				<ErrorLine text={action.error} />
				{note === "" ? null : (
					<output className={styles.quiet} data-hc-roles-note="">
						{note}
					</output>
				)}
			</div>
		</section>
	);
}
