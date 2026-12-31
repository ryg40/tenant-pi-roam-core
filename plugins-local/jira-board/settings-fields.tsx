// The fields of one ticked project: one row for each field, with the ticket types as buttons in the row.

import { Button, Checkbox, Dropdown } from "@earendil-works/elanor-react";
import { ErrorLine, LockIcon, NotAvailable, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useId, useState } from "react";
import { type HeldProject, useProjectSettings } from "./hold.ts";
import look from "./look.module.css";
import { settingsMessages } from "./messages-settings.ts";
import type { FieldRow, ProjectRow, ProjectSetup, SetupChange, TicketType } from "./own.ts";
import styles from "./settings.module.css";
import { ReadTrouble, STYLES } from "./settings-notes.tsx";
import { ValueField } from "./settings-value.tsx";
import type { Save } from "./use-saves.ts";
import { useWrite } from "./use-write.ts";

/**
 * Sends one press; whether it is saved. `shown`: the revision that the person saw, where it can be an older one than
 * that of now.
 */
export type Change = (change: SetupChange, shown?: number) => Promise<boolean>;

/** The fields of `project`. `top` stands beside its name; `variable` is the one of the key, for a refused sign-in. */
export function ProjectFields({
	project,
	save,
	top,
	variable,
}: {
	readonly project: ProjectRow;
	readonly save: Save;
	readonly top: ReactNode;
	readonly variable: string | null;
}) {
	const { t } = useMessages(settingsMessages);
	const hold = useProjectSettings(project);
	const titleId = useId();
	return (
		<section
			aria-labelledby={titleId}
			className={`${styles.card} ${styles.fields}`}
			data-jb-project-fields={project.key}
		>
			<header className={styles.cardHead}>
				<div className={styles.headText}>
					<h2 className={styles.cardTitle} id={titleId}>
						{project.name}
					</h2>
					<p className={styles.quiet}>{t("settingsFieldsOf", project.key, t(STYLES[project.style]))}</p>
				</div>
				{top}
			</header>
			{hold.kind === "loading" ? (
				<p className={styles.inner}>{t("settingsReading")}</p>
			) : hold.kind === "unavailable" ? (
				<NotAvailable />
			) : hold.kind === "failed" ? (
				<ErrorLine text={hold.error} />
			) : (
				<Now held={hold.held} save={save} variable={variable} />
			)}
		</section>
	);
}

function Now({
	held,
	save,
	variable,
}: {
	readonly held: HeldProject;
	readonly save: Save;
	readonly variable: string | null;
}) {
	const { t } = useMessages(settingsMessages);
	const reading = useAction(held);
	const { now } = held.data;
	switch (now.kind) {
		case "reading":
			return <p className={styles.inner}>{t("settingsReading")}</p>;
		case "failed":
			return (
				<>
					<ReadTrouble trouble={now.trouble} variable={variable} />
					<div className={styles.inner}>
						<Button
							className={styles.press}
							disabled={reading.pending}
							hierarchy="secondary"
							onClick={() => void reading.run((ctx) => held.plain.again(ctx))}
						>
							{t("settingsReadAgain")}
						</Button>
					</div>
				</>
			);
		case "setup":
			return <Fields held={held} save={save} setup={now.setup} />;
	}
}

function Fields({
	held,
	save,
	setup,
}: {
	readonly held: HeldProject;
	readonly save: Save;
	readonly setup: ProjectSetup;
}) {
	const { t } = useMessages(settingsMessages);
	const write = useWrite(held);
	const { project, types, fields, goals, goal } = setup;
	const [hasAll, setHasAll] = useState(false);
	/** The rows that were in use before: one that a person switches off must not go away below the hand. */
	const [before, setBefore] = useState(() => idsInUse(fields));
	const first = fields.filter((row) => isInUse(row) || before.has(row.id));
	const others = fields.length - first.length;
	const change: Change = (change, shown = project.revision) => {
		const name = change.kind === "goal" ? t("settingsGoal") : fields.find(({ id }) => id === change.field)?.name;
		return save({ write, what: `${project.name}, ${name}`, id: project.id, shown }, (revision, ctx) =>
			held.plain.change({ revision, change }, ctx),
		);
	};
	return (
		<>
			{fields.length === 0 ? (
				<p className={styles.inner}>{t("settingsNoFields")}</p>
			) : (
				<>
					<table className={styles.table}>
						<thead>
							<tr>
								<th scope="col">{t("settingsField")}</th>
								<th scope="col">{t("settingsOnCard")}</th>
								<th scope="col">{t("settingsInTicket")}</th>
								<th scope="col">{t("settingsInNew")}</th>
								<th scope="col">{t("settingsFilledWith")}</th>
							</tr>
						</thead>
						<tbody>
							{(hasAll ? fields : first).map((row) => (
								<Row
									change={change}
									held={held}
									key={row.id}
									revision={project.revision}
									row={row}
									types={types}
								/>
							))}
						</tbody>
					</table>
					<div className={styles.cardFoot}>
						{others === 0 ? null : (
							<Button
								aria-expanded={hasAll}
								className={styles.press}
								data-jb-more-fields=""
								hierarchy="tertiary"
								onClick={() => {
									setHasAll(!hasAll);
									setBefore(idsInUse(fields));
								}}
							>
								{hasAll ? t("settingsFewer") : t("settingsMore", others)}
							</Button>
						)}
						{fields.some(({ form }) => form.some((one) => one.state === "needed")) ? (
							<p>{t("settingsNeededNote")}</p>
						) : null}
						<p>{t("settingsAlwaysNote")}</p>
					</div>
				</>
			)}
			{goals.length > 1 ? <Goal change={change} goal={goal} goals={goals} /> : null}
		</>
	);
}

const isInUse = ({ card, ticket, form, value }: FieldRow) =>
	card === true ||
	ticket === true ||
	value !== null ||
	form.some(({ state }) => state === "needed" || state === "yes");

const idsInUse = (fields: readonly FieldRow[]) => new Set(fields.filter(isInUse).map(({ id }) => id));

function Row({
	row,
	types,
	held,
	change,
	revision,
}: {
	readonly row: FieldRow;
	readonly types: readonly TicketType[];
	readonly held: HeldProject;
	readonly change: Change;
	/** The revision that the page shows now. */
	readonly revision: number;
}) {
	const { t } = useMessages(settingsMessages);
	const { id, name, card, ticket } = row;
	return (
		<tr data-jb-field={id}>
			<th className={styles.fieldName} scope="row">
				{name}
			</th>
			<td>
				<span aria-hidden="true" className={styles.cellLabel}>
					{t("settingsOnCard")}
				</span>
				{card === null ? (
					<Dash says={t("settingsNotOnCard")} />
				) : (
					<Tick
						isOn={card}
						label={t("settingsFieldOnCard", name)}
						onTick={(on) => void change({ kind: "card", field: id, on })}
					/>
				)}
			</td>
			<td>
				<span aria-hidden="true" className={styles.cellLabel}>
					{t("settingsInTicket")}
				</span>
				{ticket === null ? (
					<span className={styles.quiet}>{t("settingsAlways")}</span>
				) : (
					<Tick
						isOn={ticket}
						label={t("settingsFieldInTicket", name)}
						onTick={(on) => void change({ kind: "ticket", field: id, on })}
					/>
				)}
			</td>
			<td className={styles.wide}>
				<span aria-hidden="true" className={styles.cellLabel}>
					{t("settingsInNew")}
				</span>
				<TypeButtons change={change} row={row} types={types} />
			</td>
			<td className={styles.wide}>
				<span aria-hidden="true" className={styles.cellLabel}>
					{t("settingsFilledWith")}
				</span>
				<ValueField change={change} held={held} revision={revision} row={row} />
			</td>
		</tr>
	);
}

function Tick({
	isOn,
	label,
	onTick,
}: {
	readonly isOn: boolean;
	readonly label: string;
	readonly onTick: (on: boolean) => void;
}) {
	return (
		<Checkbox.Root aria-label={label} checked={isOn} className={styles.check} onCheckedChange={onTick}>
			<Checkbox.Indicator />
		</Checkbox.Root>
	);
}

/** A cell without a choice; `says`: why, for a screen reader and under the mouse. */
function Dash({ says }: { readonly says: string }) {
	return (
		<span className={styles.quiet} title={says}>
			<span aria-hidden="true">–</span>
			<span className={styles.unseen}>{says}</span>
		</span>
	);
}

/** One button for each type that has the field. The types without it are named below: there is nothing to press. */
function TypeButtons({
	row: { id, name, form, isReadOnly },
	types,
	change,
}: {
	readonly row: FieldRow;
	readonly types: readonly TicketType[];
	readonly change: Change;
}) {
	const { t } = useMessages(settingsMessages);
	/** Why the button that the person pressed stays as it is; `""`: they pressed none. */
	const [fixed, setFixed] = useState("");
	const stateOf = ({ id }: TicketType) => form.find(({ type }) => type === id)?.state ?? "none";
	const lacking = types.filter((type) => stateOf(type) === "none");
	if (lacking.length === types.length)
		return <span className={styles.quiet}>{t(isReadOnly ? "settingsReadOnly" : "settingsLacksAll")}</span>;
	return (
		<div className={styles.typesCell}>
			<div className={styles.types}>
				{types.map((type) => {
					const state = stateOf(type);
					return state === "none" ? null : (
						<TypeButton
							change={change}
							field={{ id, name }}
							key={type.id}
							onFixed={setFixed}
							state={state}
							type={type}
						/>
					);
				})}
			</div>
			{lacking.length === 0 ? null : (
				<span className={styles.quiet}>{t("settingsLacks", lacking.map((type) => type.name).join(", "))}</span>
			)}
			{form.some(({ state }) => state === "needed") ? <output className={styles.fixed}>{fixed}</output> : null}
		</div>
	);
}

/** Whether "New ticket" of `type` shows the field. Where Jira refuses the ticket without it, a press says why it stays. */
function TypeButton({
	field,
	type,
	state,
	change,
	onFixed,
}: {
	readonly field: Pick<FieldRow, "id" | "name">;
	readonly type: TicketType;
	readonly state: "needed" | "yes" | "no";
	readonly change: Change;
	readonly onFixed: (why: string) => void;
}) {
	const { t } = useMessages(settingsMessages);
	const label = t("settingsInNewFor", field.name, type.name);
	if (state === "needed") {
		const why = t("settingsNeededWhy", field.name, type.name);
		return (
			<button
				aria-disabled="true"
				aria-label={`${label}. ${why}`}
				aria-pressed="true"
				className={styles.type}
				data-jb-form-type={type.id}
				data-needed=""
				onBlur={() => onFixed("")}
				onClick={() => onFixed(why)}
				title={why}
				type="button"
			>
				<LockIcon />
				{type.name}
				<span className={styles.needed}>{t("settingsNeeded")}</span>
			</button>
		);
	}
	return (
		<button
			aria-label={label}
			aria-pressed={state === "yes"}
			className={styles.type}
			data-jb-form-type={type.id}
			onClick={() => void change({ kind: "form", field: field.id, type: type.id, on: state === "no" })}
			type="button"
		>
			{type.name}
		</button>
	);
}

/** "Finished work goes to": the project has several statuses for it. */
function Goal({
	goals,
	goal,
	change,
}: Pick<ProjectSetup, "goals" | "goal"> & {
	readonly change: Change;
}) {
	const { t } = useMessages(settingsMessages);
	const now = goals.find(({ id }) => id === goal);
	return (
		<div className={styles.goal}>
			<div>
				<h3 className={styles.partTitle}>{t("settingsGoal")}</h3>
				<p className={styles.quiet}>{t("settingsGoalWhy")}</p>
			</div>
			<Dropdown.Root<string>
				onValueChange={(status) => {
					if (status !== null && status !== goal) void change({ kind: "goal", status });
				}}
				value={goal}
			>
				<Dropdown.Trigger
					aria-label={t("settingsGoal")}
					className={styles.select}
					data-jb-goal=""
					density="compact"
				>
					<Dropdown.Value className={styles.selectValue}>{now?.name ?? t("settingsGoalNone")}</Dropdown.Value>
					<Dropdown.Icon />
				</Dropdown.Trigger>
				<Dropdown.Portal>
					<Dropdown.Positioner align="start" sideOffset={4}>
						<Dropdown.Popup className={`${look.above} ${styles.popup}`}>
							<Dropdown.List>
								{goals.map(({ id, name }) => (
									<Dropdown.Item key={id} value={id}>
										<Dropdown.ItemText>{name}</Dropdown.ItemText>
										<Dropdown.ItemIndicator />
									</Dropdown.Item>
								))}
							</Dropdown.List>
						</Dropdown.Popup>
					</Dropdown.Positioner>
				</Dropdown.Portal>
			</Dropdown.Root>
		</div>
	);
}
