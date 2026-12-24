// The rail: how many agents need the person, the menu of the pages, and the spaces with their agents and states. The
// chosen space also shows its shells and says which views are closed.

import { Button, ButtonLink, IconButton } from "@earendil-works/elanor-react";
import {
	AddIcon,
	AppsIcon,
	ExpandLessIcon,
	ExpandMoreIcon,
	homePath,
	KeepIcon,
	Menu,
	navigate,
	useLinkHref,
	useMessages,
	useMessageText,
	usePageSlot,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useState } from "react";
import { addressesOf } from "./grid.ts";
import { Folds } from "./hold.ts";
import { messages, type Words } from "./messages.ts";
import type { Live, Machine, Space, Terminal } from "./own.ts";
import { usePages, useStartPage } from "./pages.ts";
import { type Places, worstOf } from "./places.ts";
import styles from "./rail.module.css";
import { StateMark } from "./state-mark.tsx";

/** How often the page counts the times on. They show whole minutes. */
const TICK_MS = 10_000;

/** What the rail shows and does. */
export type RailProps = {
	readonly live: Live;
	readonly places: Places;
	/** Whether the states are those of now. */
	readonly current: boolean;
	/** The terminal in use. */
	readonly address: string;
	/** The terminals of the chosen space whose view is closed. */
	readonly closed: ReadonlySet<string>;
	readonly onUse: (address: string) => void;
	readonly onSpace: (space: Space) => void;
	readonly onNeedsYou: () => void;
};

/** The rail. */
export function Rail({ live, places, current, address, closed, onUse, onSpace, onNeedsYou }: RailProps) {
	const { t } = useMessages(messages);
	const now = useNow();
	const needs = current ? live.terminals.filter(({ group }) => group === "needs-you").length : 0;
	const chosen = places.get(address)?.space.id;
	return (
		<nav aria-label={t("spaces")} className={styles.rail} data-hc-old={current ? undefined : ""} data-hc-rail="">
			<header className={styles.head}>
				<PagesMenu />
				<StartLink />
				{needs > 0 ? (
					<Button data-hc-needs={needs} density="compact" hierarchy="secondary" onClick={onNeedsYou}>
						{t("needYou", needs)}
					</Button>
				) : null}
			</header>
			<div className={styles.spaces}>
				{live.machines.map((machine) =>
					machine.state === "connected" ? null : (
						<p className={styles.machineAway} data-hc-machine={machine.state} key={machine.name}>
							{machineText(machine, t)}
						</p>
					),
				)}
				{live.spaces.map((space) => (
					<SpaceShown
						address={address}
						chosen={space.id === chosen}
						closed={closed}
						current={current}
						key={space.id}
						local={live.spaces[0]!.machine}
						now={now}
						onSpace={onSpace}
						onUse={onUse}
						places={places}
						space={space}
					/>
				))}
			</div>
		</nav>
	);
}

/** The time now, counted on while the rail shows. */
function useNow(): number {
	const [now, setNow] = useState(Date.now);
	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), TICK_MS);
		return () => clearInterval(timer);
	}, []);
	return now;
}

function machineText({ name, state }: Machine, t: Words): string {
	switch (state) {
		case "needs-login":
			return t("machineLogin", name);
		case "unreachable":
			return t("machineAway", name);
		default:
			return t("machineConnecting", name);
	}
}

/** The menu that joins the pages of this fork. */
function PagesMenu() {
	const pages = usePages();
	const text = useMessageText();
	const { t } = useMessages(messages);
	if (pages.length === 0) return null;
	return (
		<Menu.Root>
			<Menu.Trigger
				render={<Button data-hc-pages="" density="compact" hierarchy="tertiary" iconStart={<AppsIcon />} />}
			>
				{t("pages")}
			</Menu.Trigger>
			<Menu.Portal>
				<Menu.Positioner align="start" sideOffset={4}>
					<Menu.Popup data-hc-pages-menu="">
						{pages.map(({ id, title, icon: Icon }) => (
							<Menu.Item
								closeOnClick
								data-hc-page={id}
								icon={<Icon />}
								key={id}
								onClick={() => navigate(homePath([], id))}
							>
								{text(title)}
							</Menu.Item>
						))}
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	);
}

function StartLink() {
	const start = useStartPage();
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	if (start === undefined) return null;
	return (
		<ButtonLink
			data-hc-start=""
			density="compact"
			hierarchy="tertiary"
			href={linkHref(homePath([], start.id))}
			iconStart={<AddIcon />}
		>
			{t("start")}
		</ButtonLink>
	);
}

function SpaceShown({
	space,
	places,
	local,
	chosen,
	current,
	address,
	closed,
	now,
	onUse,
	onSpace,
}: Omit<RailProps, "live" | "onNeedsYou"> & {
	readonly space: Space;
	/** The machine that needs no name. */
	readonly local: string;
	readonly chosen: boolean;
	readonly now: number;
}) {
	const [folds, setFolds] = usePageSlot(Folds);
	const { t } = useMessages(messages);
	const loose = space.kind === "loose";
	const name = loose ? t("loose") : space.name;
	const open = folds.includes(space.id) === loose;
	const all = space.tabs.flatMap(addressesOf);
	const terminals = all.flatMap((one) => places.get(one)?.terminal ?? []);
	const agents = terminals.filter(({ group }) => group !== null);
	// Beside agents, the shells of a space that is not in use are only noise.
	const rows = chosen || loose || agents.length === 0 ? terminals : agents;
	const fold = () =>
		setFolds((before) =>
			before.includes(space.id) ? before.filter((id) => id !== space.id) : [...before, space.id],
		);
	return (
		<section className={styles.space} data-hc-chosen={chosen ? "" : undefined} data-hc-space={space.id}>
			<div className={styles.spaceHead}>
				<button className={styles.spaceName} onClick={() => onSpace(space)} type="button">
					{open ? null : <StateMark group={worstOf(places, all)} />}
					<span className={styles.name}>{name}</span>
					{space.machine === "" || space.machine === local ? null : (
						<span className={styles.facts}>{space.machine}</span>
					)}
				</button>
				<IconButton
					aria-expanded={open}
					aria-label={t("fold", name)}
					density="compact"
					hierarchy="tertiary"
					onClick={fold}
				>
					{open ? <ExpandLessIcon /> : <ExpandMoreIcon />}
				</IconButton>
			</div>
			{open && rows.length > 0 ? (
				<ul className={styles.rows}>
					{rows.map((terminal) => (
						<Row
							closed={chosen && closed.has(terminal.address)}
							current={current}
							inUse={terminal.address === address}
							key={terminal.address}
							now={now}
							onUse={onUse}
							terminal={terminal}
						/>
					))}
				</ul>
			) : null}
		</section>
	);
}

function Row({
	terminal,
	current,
	inUse,
	closed,
	now,
	onUse,
}: {
	readonly terminal: Terminal;
	readonly current: boolean;
	readonly inUse: boolean;
	readonly closed: boolean;
	readonly now: number;
	readonly onUse: (address: string) => void;
}) {
	const { t } = useMessages(messages);
	const { address, group, title, role, program, pinned, since } = terminal;
	const state = current || group === null ? t(group ?? "shell") : t("stateOld");
	return (
		<li>
			<button
				aria-current={inUse ? "true" : undefined}
				className={styles.row}
				data-hc-closed={closed ? "" : undefined}
				data-hc-row={address}
				onClick={() => onUse(address)}
				title={closed ? t("closedView") : `${state} · ${title}`}
				type="button"
			>
				<StateMark group={group} />
				<span className={styles.name}>{title}</span>
				{pinned ? (
					<span aria-label={t("pinned")} className={styles.pin} role="img">
						<KeepIcon />
					</span>
				) : null}
				<span className={styles.time}>
					{since === null || group === null || !current ? "" : t("time", Math.max(0, now - since))}
				</span>
				<span className={styles.facts}>
					{[state, role || program, address].filter((fact) => fact !== "").join(" · ")}
				</span>
			</button>
		</li>
	);
}
