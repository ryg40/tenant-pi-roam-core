// The second line of the page: which fields the view shows, its filter, its order and its groups, each in a popover, and
// the search. A change is saved in the view, so each device shows it.

import { Button, IconButton, Search, Switch } from "@earendil-works/elanor-react";
import {
	AddIcon,
	ArrowDownwardIcon,
	ArrowUpwardIcon,
	CloseIcon,
	Popover,
	useMessages,
	ViewAgendaIcon,
	ViewColumn2Icon,
} from "@earendil-works/pi-roam/v1/web";
import { type ComponentType, type ReactNode, useEffect, useEffectEvent, useState } from "react";
import { useBase } from "./base.ts";
import { isComplete } from "./core/query.ts";
import type { Field, Operator, Rule, Sort } from "./core/types.ts";
import { movedTo, TYPE_ICONS, withColumn } from "./grid-head.tsx";
import { messages } from "./messages.ts";
import styles from "./tools.module.css";
import { Pill } from "./value.tsx";

/** The line. */
export function Tools({
	search,
	onSearch,
	count,
	total,
	groups,
	isFolded,
	onFoldAll,
	onAdd,
}: {
	readonly search: string;
	readonly onSearch: (text: string) => void;
	readonly count: number;
	readonly total: number;
	readonly groups: number;
	readonly isFolded: boolean;
	readonly onFoldAll: () => void;
	readonly onAdd: () => void;
}) {
	const { view, fields, canEdit } = useBase();
	const { t } = useMessages(messages);
	const { columns, filter, sorts, group } = view.config;
	const hidden = fields.filter(({ id }) => !columns.some((column) => column.field === id && !column.hidden)).length;
	const rules = filter.rules.filter(isComplete).length;
	return (
		<div className={styles.bar}>
			<div className={styles.tools}>
				<Tool Icon={ViewColumn2Icon} count={hidden} label={t("fields")} title={t("hiddenFields", hidden)}>
					<FieldList />
				</Tool>
				<Tool Icon={FilterSign} count={rules} label={t("filter")}>
					<FilterForm />
				</Tool>
				<Tool Icon={SortSign} count={sorts.length} label={t("sort")}>
					<SortForm />
				</Tool>
				<Tool Icon={ViewAgendaIcon} count={group === null ? 0 : 1} label={t("group")}>
					<GroupForm groups={groups} isFolded={isFolded} onFoldAll={onFoldAll} />
				</Tool>
			</div>
			<span className={styles.count}>{count === total ? t("records", total) : t("recordsOf", count, total)}</span>
			<Search
				aria-label={t("search")}
				density="compact"
				endAdornment={
					search === "" ? undefined : (
						<IconButton aria-label={t("clearSearch")} onClick={() => onSearch("")}>
							<CloseIcon />
						</IconButton>
					)
				}
				onValueChange={onSearch}
				placeholder={t("search")}
				rootClassName={styles.search}
				value={search}
			/>
			<Button
				aria-label={t("addRecord")}
				className={styles.new}
				density="compact"
				disabled={!canEdit}
				hierarchy="primary"
				iconStart={<AddIcon />}
				onClick={onAdd}
			>
				{t("add")}
			</Button>
		</div>
	);
}

function FilterSign() {
	return (
		<svg
			aria-hidden="true"
			fill="none"
			stroke="currentColor"
			strokeLinecap="round"
			strokeWidth="2"
			viewBox="0 0 24 24"
		>
			<path d="M4 7h16M7 12h10M10 17h4" />
		</svg>
	);
}

function SortSign() {
	return (
		<svg
			aria-hidden="true"
			fill="none"
			stroke="currentColor"
			strokeLinecap="round"
			strokeLinejoin="round"
			strokeWidth="2"
			viewBox="0 0 24 24"
		>
			<path d="M8 5v14M8 5 4.5 8.5M8 5l3.500 3.500M16 19V5M16 19l-3.500-3.500M16 19l3.500-3.500" />
		</svg>
	);
}

function Tool({
	Icon,
	label,
	title,
	count,
	children,
}: {
	readonly Icon: ComponentType;
	readonly label: string;
	readonly title?: string;
	/** How much is set. The button is marked when something is. */
	readonly count: number;
	readonly children: ReactNode;
}) {
	const { t } = useMessages(messages);
	return (
		<Popover.Root>
			<Popover.Trigger
				// On a narrow page the word is not drawn.
				aria-label={count > 0 ? t("toolSet", label, count) : label}
				className={styles.tool}
				data-set={count > 0 ? "" : undefined}
				render={<button title={count > 0 ? title : undefined} type="button" />}
			>
				<Icon />
				<span className={styles.word}>{label}</span>
				{count > 0 ? <span className={styles.badge}>{count}</span> : null}
			</Popover.Trigger>
			<Popover.Portal>
				<Popover.Positioner align="start" className={styles.positioner} sideOffset={4}>
					<Popover.Popup aria-label={label} className={styles.popup}>
						{children}
					</Popover.Popup>
				</Popover.Positioner>
			</Popover.Portal>
		</Popover.Root>
	);
}

function FieldList() {
	const { view, table, fields, setConfig, canEdit } = useBase();
	const { t } = useMessages(messages);
	const { config } = view;
	const byId = new Map(fields.map((field) => [field.id, field]));
	const placed = config.columns.flatMap(({ field: id, hidden }) => {
		const field = byId.get(id);
		return field === undefined ? [] : [{ field, isShown: !hidden }];
	});
	const rest = fields
		.filter(({ id }) => !config.columns.some((column) => column.field === id))
		.map((field) => ({ field, isShown: false }));
	const all = [...placed, ...rest];
	const setAll = (hidden: boolean) =>
		setConfig(
			all.reduce(
				(now, { field }) => (field.id === table.primary ? now : withColumn(now, field.id, { hidden })),
				config,
			),
		);
	return (
		<>
			<ul className={styles.fields}>
				{all.map(({ field, isShown }, index) => {
					const Icon = TYPE_ICONS[field.type];
					return (
						<li key={field.id}>
							<Switch.Root
								aria-label={t("showField", field.name)}
								checked={isShown}
								disabled={!canEdit || field.id === table.primary}
								onCheckedChange={(checked) => setConfig(withColumn(config, field.id, { hidden: !checked }))}
							>
								<Switch.Thumb />
							</Switch.Root>
							<Icon className={styles.type} />
							<span className={styles.field}>{field.name}</span>
							<IconButton
								aria-label={t("moveUp", field.name)}
								disabled={!canEdit || index < 2 || index >= placed.length}
								onClick={() => setConfig(movedTo(config, field.id, all[index - 1]!.field.id))}
							>
								<ArrowUpwardIcon />
							</IconButton>
							<IconButton
								aria-label={t("moveDown", field.name)}
								disabled={!canEdit || index === 0 || index >= placed.length - 1}
								onClick={() => setConfig(movedTo(config, field.id, all[index + 2]?.field.id ?? null))}
							>
								<ArrowDownwardIcon />
							</IconButton>
						</li>
					);
				})}
			</ul>
			<div className={styles.foot}>
				<Button density="compact" disabled={!canEdit} hierarchy="tertiary" onClick={() => setAll(false)}>
					{t("showAll")}
				</Button>
				<Button density="compact" disabled={!canEdit} hierarchy="tertiary" onClick={() => setAll(true)}>
					{t("hideAll")}
				</Button>
			</div>
		</>
	);
}

/** The conditions that fit to a type; the first one is that of a new condition. */
function operatorsOf({ type }: Field): readonly Operator[] {
	switch (type) {
		case "select":
		case "multi":
			return ["any-of", "none-of", "empty", "not-empty"];
		case "number":
			return ["is", "is-not", "more", "less", "empty", "not-empty"];
		case "date":
			return ["is", "more", "less", "empty", "not-empty"];
		case "checkbox":
			return ["not-empty", "empty"];
		case "link":
			return ["contains", "not-contains", "empty", "not-empty"];
		default:
			return ["contains", "not-contains", "is", "is-not", "empty", "not-empty"];
	}
}

const newRule = (field: Field): Rule => {
	const op = operatorsOf(field)[0]!;
	return { field: field.id, op, value: op === "any-of" ? [] : "" };
};

/** A choice in a form. The control of the browser: on a phone it opens the list of the phone. */
function Pick<V extends string>({
	label,
	value,
	options,
	onPick,
}: {
	readonly label: string;
	readonly value: V;
	readonly options: readonly { readonly value: V; readonly name: string }[];
	readonly onPick: (value: V) => void;
}) {
	return (
		<select
			aria-label={label}
			className={styles.pick}
			onChange={(event) => {
				const picked = options.find((option) => option.value === event.currentTarget.value);
				if (picked !== undefined) onPick(picked.value);
			}}
			value={value}
		>
			{options.map((option) => (
				<option key={option.value} value={option.value}>
					{option.name}
				</option>
			))}
		</select>
	);
}

const fieldOptions = (fields: readonly Field[]) => fields.map(({ id, name }) => ({ value: String(id), name }));

function FilterForm() {
	const { view, fields, setConfig } = useBase();
	const { t } = useMessages(messages);
	const { config } = view;
	const { join, rules } = config.filter;
	const setRules = (next: readonly Rule[]) => setConfig({ ...config, filter: { join, rules: next } });
	return (
		<div className={styles.form}>
			{rules.length === 0 ? <p className={styles.note}>{t("noFilter")}</p> : null}
			{rules.length > 1 ? (
				<div className={styles.join}>
					<span>{t("join")}</span>
					<Pick
						label={t("join")}
						onPick={(next) => setConfig({ ...config, filter: { join: next, rules } })}
						options={[
							{ value: "and", name: t("joinAnd") },
							{ value: "or", name: t("joinOr") },
						]}
						value={join}
					/>
				</div>
			) : null}
			{rules.map((rule, index) => {
				const field = fields.find(({ id }) => id === rule.field);
				if (field === undefined) return null;
				const set = (next: Rule) => setRules(rules.with(index, next));
				return (
					// The conditions have no name of their own; their place is what they are.
					<div className={styles.rule} key={`${index}-${rule.field}`}>
						<Pick
							label={t("field")}
							onPick={(id) => set(newRule(fields.find((one) => String(one.id) === id)!))}
							options={fieldOptions(fields)}
							value={String(field.id)}
						/>
						<Pick
							label={t("condition")}
							onPick={(op) => set({ ...rule, op })}
							options={operatorsOf(field).map((op) => ({ value: op, name: t("operator", op) }))}
							value={rule.op}
						/>
						<IconButton aria-label={t("removeRule")} onClick={() => setRules(rules.toSpliced(index, 1))}>
							<CloseIcon />
						</IconButton>
						{rule.op === "empty" || rule.op === "not-empty" ? null : typeof rule.value === "string" ? (
							<RuleText field={field} onText={(value) => set({ ...rule, value })} text={rule.value} />
						) : (
							<RuleOptions field={field} chosen={rule.value} onChoose={(value) => set({ ...rule, value })} />
						)}
					</div>
				);
			})}
			<Button
				density="compact"
				hierarchy="tertiary"
				iconStart={<AddIcon />}
				onClick={() => setRules([...rules, newRule(fields[0]!)])}
			>
				{t("addRule")}
			</Button>
		</div>
	);
}

/** How long a person stops typing before a filter is saved. */
const TYPING_MS = 500;

function RuleText({
	field,
	text,
	onText,
}: {
	readonly field: Field;
	readonly text: string;
	readonly onText: (text: string) => void;
}) {
	const { t } = useMessages(messages);
	/** What the person typed and the view does not have yet. Without it the field follows the view. */
	const [typed, setTyped] = useState<string>();
	const save = useEffectEvent(() => {
		if (typed !== undefined && typed !== text) onText(typed);
		setTyped(undefined);
	});
	// biome-ignore lint/correctness/useExhaustiveDependencies: each typed letter starts the wait again
	useEffect(() => {
		const timer = setTimeout(save, TYPING_MS);
		return () => clearTimeout(timer);
	}, [typed]);
	return (
		<input
			aria-label={t("value")}
			className={styles.text}
			onBlur={save}
			onChange={(event) => setTyped(event.currentTarget.value)}
			placeholder={t("value")}
			type={field.type === "date" ? "date" : field.type === "number" ? "number" : "text"}
			value={typed ?? text}
		/>
	);
}

function RuleOptions({
	field,
	chosen,
	onChoose,
}: {
	readonly field: Field;
	readonly chosen: readonly number[];
	readonly onChoose: (ids: readonly number[]) => void;
}) {
	return (
		<div className={styles.options}>
			{field.options.map((option) => (
				<button
					aria-pressed={chosen.includes(option.id)}
					key={option.id}
					onClick={() =>
						onChoose(
							chosen.includes(option.id) ? chosen.filter((id) => id !== option.id) : [...chosen, option.id],
						)
					}
					type="button"
				>
					<Pill option={option} />
				</button>
			))}
		</div>
	);
}

function SortForm() {
	const { view, fields, setConfig } = useBase();
	const { t } = useMessages(messages);
	const { config } = view;
	const { sorts } = config;
	const setSorts = (next: readonly Sort[]) => setConfig({ ...config, sorts: next });
	const free = fields.filter(({ id }) => !sorts.some((sort) => sort.field === id));
	return (
		<div className={styles.form}>
			{sorts.length === 0 ? <p className={styles.note}>{t("noSort")}</p> : null}
			{sorts.map((sort, index) => (
				<div className={styles.rule} key={sort.field}>
					<Pick
						label={t("field")}
						onPick={(id) => setSorts(sorts.with(index, { ...sort, field: Number(id) }))}
						options={fieldOptions(fields.filter((field) => field.id === sort.field || free.includes(field)))}
						value={String(sort.field)}
					/>
					<Pick
						label={t("sort")}
						onPick={(way) => setSorts(sorts.with(index, { ...sort, down: way === "down" }))}
						options={[
							{ value: "up", name: t("up") },
							{ value: "down", name: t("down") },
						]}
						value={sort.down ? "down" : "up"}
					/>
					<IconButton aria-label={t("removeSort")} onClick={() => setSorts(sorts.toSpliced(index, 1))}>
						<CloseIcon />
					</IconButton>
				</div>
			))}
			{free[0] === undefined ? null : (
				<Button
					density="compact"
					hierarchy="tertiary"
					iconStart={<AddIcon />}
					onClick={() => setSorts([...sorts, { field: free[0]!.id, down: false }])}
				>
					{t("addSort")}
				</Button>
			)}
		</div>
	);
}

function GroupForm({
	groups,
	isFolded,
	onFoldAll,
}: {
	readonly groups: number;
	readonly isFolded: boolean;
	readonly onFoldAll: () => void;
}) {
	const { view, fields, setConfig } = useBase();
	const { t } = useMessages(messages);
	const { config } = view;
	return (
		<div className={styles.form}>
			<div className={styles.join}>
				<span>{t("groupBy")}</span>
				<Pick
					label={t("groupBy")}
					onPick={(id) => setConfig({ ...config, group: id === "" ? null : Number(id) })}
					options={[{ value: "", name: t("noGroup") }, ...fieldOptions(fields)]}
					value={config.group === null ? "" : String(config.group)}
				/>
			</div>
			{groups === 0 ? null : (
				<Button density="compact" hierarchy="tertiary" onClick={onFoldAll}>
					{t(isFolded ? "unfoldAll" : "foldAll")}
				</Button>
			)}
		</div>
	);
}
