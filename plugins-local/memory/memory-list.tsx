// The catalogue: every memory with the newest first, or those of one project, one kind, or both.

import { Button, Dropdown } from "@earendil-works/elanor-react";
import { ErrorLine, useAction, useMessages, type ViewRoute } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { type HeldMemories, useAsked } from "./ask.ts";
import { type Shown, useOnline } from "./hold.ts";
import light from "./light-page.module.css";
import styles from "./memory.module.css";
import { MemoryRow, MemoryRows } from "./memory-row.tsx";
import { messages } from "./messages.ts";
import type { Catalogue, MemoryRow as Row } from "./own.ts";
import { Empty } from "./states.tsx";

type Listed = Extract<Shown, { readonly kind: "list" }>;

/** The filters and the rows that they leave. */
export function MemoryList({
	held,
	catalogue,
	shown,
	route,
}: {
	readonly held: HeldMemories;
	readonly catalogue: Extract<Catalogue, { readonly kind: "read" }>;
	readonly shown: Listed;
	readonly route: ViewRoute<Shown>;
}) {
	const { t } = useMessages(messages);
	const { project, of } = shown;
	const inProject = catalogue.projects.filter((each) => project === null || each.project === project);
	const kinds = new Map<string, number>();
	for (const { kind, total } of inProject.flatMap((each) => each.kinds))
		kinds.set(kind, (kinds.get(kind) ?? 0) + total);
	return (
		<>
			<div className={styles.filters} data-tenant-tools="">
				<Filter
					every={t("everyProject")}
					label={t("project")}
					onPick={(next) => route.go({ kind: "list", project: next, of: null })}
					options={catalogue.projects.map(({ project: name, total }) => ({
						value: name,
						label: `${name === "" ? t("own") : name} (${total})`,
					}))}
					value={project}
				/>
				<Filter
					every={t("everyKind")}
					label={t("kind")}
					onPick={(next) => route.go({ kind: "list", project, of: next })}
					options={Array.from(kinds, ([name, total]) => ({
						value: name,
						label: `${name === "" ? t("noKind") : name} (${total})`,
					}))}
					value={of}
				/>
				<span className={`${styles.count} ${styles.listAt}`} data-memory-list-at="">
					{t("listAt", catalogue.at)}
				</span>
			</div>
			{/* A new read or another filter is another list. */}
			<Rows held={held} key={`${catalogue.at}/${project}/${of}`} of={of} project={project} />
		</>
	);
}

/** A choice of one value or of every one. */
function Filter({
	label,
	every,
	options,
	value,
	onPick,
}: {
	readonly label: string;
	readonly every: string;
	readonly options: readonly { readonly value: string; readonly label: string }[];
	readonly value: string | null;
	readonly onPick: (value: string | null) => void;
}) {
	const items = [{ value: null, label: every }, ...options];
	const online = useOnline();
	return (
		<div className={styles.filter} data-memory-filter="">
			{/* The menu is in a portal, out of reach of the `hidden` of a lost connection: another key closes it for good. */}
			<Dropdown.Root<string | null>
				items={items}
				key={String(online)}
				onValueChange={(next) => onPick(next)}
				value={value}
			>
				<Dropdown.Trigger aria-label={label}>
					<Dropdown.Value />
					<Dropdown.Icon />
				</Dropdown.Trigger>
				<Dropdown.Portal>
					<Dropdown.Positioner>
						<Dropdown.Popup className={light.light} data-servr-page="" data-tenant-page="">
							<Dropdown.List>
								{items.map((item) => (
									<Dropdown.Item key={item.value ?? "~any"} value={item.value}>
										<Dropdown.ItemText>{item.label}</Dropdown.ItemText>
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

function Rows({
	held,
	project,
	of,
}: {
	readonly held: HeldMemories;
	readonly project: string | null;
	readonly of: string | null;
}) {
	const { t } = useMessages(messages);
	const { asked, again } = useAsked(held, (ctx) => held.plain.rows({ project, kind: of, from: 0 }, ctx));
	const more = useAction(held);
	const [later, setLater] = useState<readonly Row[]>([]);
	if (asked.kind === "asking") return <Empty title={t("reading")} />;
	if (asked.kind === "failed")
		return (
			<Empty onRetry={again} title={t("notRead")}>
				{asked.error}
			</Empty>
		);
	const { total } = asked.value;
	const rows = [...asked.value.rows, ...later];
	if (rows.length === 0) return <Empty title={t("none")} />;
	const showMore = async () => {
		const next = await more.run((ctx) => held.plain.rows({ project, kind: of, from: rows.length }, ctx));
		if (next.kind === "done") setLater([...later, ...next.value.rows]);
	};
	return (
		<>
			<p className={styles.count}>{t("count", total)}</p>
			<MemoryRows>
				{rows.map(({ path, modified }) => (
					<MemoryRow key={path} modified={modified} path={path} />
				))}
			</MemoryRows>
			<ErrorLine text={more.error} />
			{rows.length < total ? (
				<Button
					className={styles.more}
					data-memory-more=""
					disabled={more.pending}
					hierarchy="secondary"
					onClick={() => void showMore()}
				>
					{t("more")}
				</Button>
			) : null}
		</>
	);
}
