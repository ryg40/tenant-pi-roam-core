// Owner's project rows. Read the same spaces as the window, with the same order and the same move in hc.

import {
	AddIcon,
	ErrorIcon,
	ErrorLine,
	MoreHorizIcon,
	navigate,
	useComponent,
	useLinkHref,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useRoute } from "@earendil-works/pi-roam/v1/web/kit";
import { useRef, useState } from "react";
import { useArranging } from "./arranging.ts";
import styles from "./coding.module.css";
import { agentPath, codingTarget, newPath, projectPath, ThreadStart } from "./coding-route.ts";
import { isCommandr } from "./commandr.ts";
import { type HeldWindow, spaceSegments, useOnline } from "./hold.ts";
import { messages } from "./messages.ts";
import type { Live } from "./own.ts";
import { machineOf } from "./pages.ts";
import { type Project, projectsOf } from "./projects.ts";
import machines from "./rail-machines.module.css";
import rail from "./rail-space.module.css";
import { type SpaceDrag, useSpaceDrag } from "./space-drag.ts";
import { StartDialog } from "./start-dialog.ts";
import { StateMark } from "./state-mark.tsx";
import { nameOf } from "./team.ts";

const EMPTY: Live = { kind: "live", machines: [], spaces: [], terminals: [], ended: [] };

/** Keep the list when the local link goes. A disconnected remote has no spaces in a current list. */
export function ProjectList({ held }: { readonly held: HeldWindow }) {
	const { overview } = held.data;
	const { t } = useMessages(messages);
	const current = useOnline() && overview.kind === "live";
	const [last, setLast] = useState(EMPTY);
	if (current && overview !== last) setLast(overview);
	const { spacesOf, moveSpace, refusal } = useArranging(held, !current);
	const live = spacesOf(current ? overview : last);
	// Commandr has no drag list. The other rows move within their own computer only.
	const lists = Map.groupBy(projectsOf(live), ({ space, inCharge }) =>
		isCommandr(space) ? null : machineOf(inCharge.address),
	);
	return (
		<>
			{current && <NewProject />}
			{lists.get(null)?.map((row) => (
				<ProjectRow current={current} key={row.space.id} row={row} />
			))}
			{[null, ...live.machines].map((machine) => {
				const rows = lists.get(machine?.name);
				return (
					rows && (
						<OneMachine
							current={current}
							key={machine?.name ?? ""}
							machine={machine}
							onMoveSpace={moveSpace}
							rows={rows}
						/>
					)
				);
			})}
			{refusal && <ErrorLine text={t("notArranged", refusal)} />}
		</>
	);
}

function NewProject() {
	const Dialog = useComponent(StartDialog);
	const { t } = useMessages(messages);
	const [open, setOpen] = useState(false);
	const sheet = useRef<HTMLDivElement>(null);
	if (!Dialog) return null;
	return (
		<div className={styles.project}>
			<button
				className={`${rail.main} ${styles.link}`}
				title={t("newAgent")}
				onClick={() => setOpen(true)}
				type="button"
			>
				<AddIcon aria-hidden="true" />
				{t("newProject")}
			</button>
			{open && (
				<div ref={sheet}>
					<Dialog
						ask={{ kind: "new-agent", machine: null }}
						onClose={() => setOpen(false)}
						onEnded={() => {}}
						onRefused={() => {}}
						onStarted={(address) => {
							if (sheet.current) navigate(agentPath(address));
						}}
					/>
				</div>
			)}
		</div>
	);
}

function OneMachine({ rows, ...list }: Omit<SpaceDrag, "open" | "spaces"> & { readonly rows: readonly Project[] }) {
	const drag = useSpaceDrag({
		...list,
		spaces: rows.flatMap(({ space }) => (space.tabs.length ? [space] : [])),
		open: true,
	});
	return (
		<>
			<div data-end={drag.drag?.target?.before === null || undefined} data-hc-machine-spaces="" ref={drag.listRef}>
				{rows.map((row) => (
					<ProjectRow current={list.current} drag={drag} key={row.space.id} row={row} />
				))}
			</div>
			<p aria-live="polite" className={machines.unseen}>
				{drag.said}
			</p>
		</>
	);
}

function ProjectRow({
	current,
	row,
	drag,
}: {
	readonly current: boolean;
	readonly row: Project;
	readonly drag?: ReturnType<typeof useSpaceDrag>;
}) {
	const { t } = useMessages(messages);
	const route = useRoute();
	const start = useComponent(ThreadStart);
	const linkHref = useLinkHref();
	const target = route.kind === "home" ? codingTarget(route.piece) : undefined;
	const [open, setOpen] = useState(false);
	const { space, agents, inCharge, mark } = row;
	const { id } = space;
	const name = isCommandr(space) ? t("commandr") : space.name;
	const machine = machineOf(inCharge.address);
	const count = t("agentsOf", name, agents.length);
	const projectSelected =
		target?.kind === "p"
			? target.id === spaceSegments(id).join("/")
			: target?.kind === "t" &&
				(target.id === inCharge.address || (!open && agents.some((one) => one.address === target.id)));
	return (
		<div
			className={`${rail.space} ${styles.project}`}
			data-dragged={drag?.drag?.id === id || undefined}
			data-hc-old={!current || undefined}
			data-hc-space={id}
			data-landing={drag?.drag?.target?.before === id || undefined}
		>
			<RowLink
				current={current}
				href={projectPath(id)}
				machine={machine}
				mark={mark}
				name={name}
				selected={projectSelected}
			/>
			{agents.length > 0 && (
				<button
					aria-expanded={open}
					aria-label={count}
					className={rail.count}
					onClick={() => setOpen(!open)}
					title={count}
					type="button"
				>
					<span>{agents.length}</span>
				</button>
			)}
			{start && current && (
				<a
					href={linkHref(newPath(id))}
					className={`${rail.count} ${styles.add}`}
					title={t("newIn", name)}
					aria-label={t("newIn", name)}
					aria-current={target?.kind === "n" && target.id === spaceSegments(id).join("/") ? "page" : undefined}
				>
					<AddIcon aria-hidden="true" />
				</a>
			)}
			{drag?.canMove && space.tabs.length > 0 && (
				<button
					aria-label={t("moveSpace", name)}
					className={rail.handle}
					data-base-ui-swipe-ignore=""
					data-hc-space-handle={id}
					disabled={!current}
					onKeyDown={(event) => drag.onStep(event, id)}
					onPointerDown={(event) => drag.onDrag(event, id, "handle")}
					title={t("moveSpaceWhat")}
					type="button"
				>
					<MoreHorizIcon aria-hidden="true" />
				</button>
			)}
			{open && (
				<ul className={rail.rows}>
					{agents.map((agent) => (
						<li key={agent.address}>
							<RowLink
								current={current}
								href={agentPath(agent.address)}
								machine={machine}
								mark={agent.failed ? "failed" : agent.group === "idle" ? null : agent.group}
								name={nameOf(agent)}
								selected={target?.kind === "t" && target.id === agent.address}
							/>
						</li>
					))}
				</ul>
			)}
		</div>
	);
}

function RowLink({
	current,
	href,
	machine,
	mark,
	name,
	selected,
}: {
	readonly current: boolean;
	readonly href: string;
	readonly machine: string | undefined;
	readonly mark: Project["mark"];
	readonly name: string;
	readonly selected: boolean;
}) {
	const { t } = useMessages(messages);
	const linkHref = useLinkHref();
	const text = [name, machine, !current ? t("stateOld") : mark && t(mark)].filter(Boolean).join(", ");
	return (
		<a
			aria-current={selected ? "page" : undefined}
			aria-label={text}
			className={`${rail.main} ${styles.link}`}
			href={linkHref(href)}
			title={text}
		>
			<span className={styles.mark}>
				{!current ? (
					<StateMark group="idle" />
				) : mark === "endedState" ? (
					<StateMark group="idle" />
				) : mark === "failed" ? (
					<ErrorIcon aria-hidden="true" />
				) : (
					mark && <StateMark group={mark === "waits" ? "idle" : mark} />
				)}
			</span>
			<span className={rail.name}>{name}</span>
			{mark === "endedState" && <span className={rail.machine}>{t(mark)}</span>}
			{machine && <span className={rail.machine}>{machine}</span>}
		</a>
	);
}
