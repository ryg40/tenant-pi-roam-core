// The rail at the right edge: the team of the chosen space by role, and the pages of this fork. On a wide page it folds to
// a strip with its button; on a phone it is a drawer. The button is the same element in both states, so it keeps the
// focus: a press on it moves no key to a terminal.

import { ButtonLink, Drawer, IconButton } from "@earendil-works/elanor-react";
import {
	AppsIcon,
	DockToRightIcon,
	ExpandLessIcon,
	ExpandMoreIcon,
	GroupIcon,
	homePath,
	useLinkHref,
	useMessages,
	useMessageText,
	useNarrowViewport,
	usePageSlot,
} from "@earendil-works/pi-roam/v1/web";
import { type MouseEvent, type ReactNode, useEffect, useRef } from "react";
import { besideAt, besideSegments } from "./beside.ts";
import { BesideShown, PagesInRail, RightRailFolds, WindowApp } from "./hold.ts";
import { messages } from "./messages.ts";
import type { Live, Space, Terminal } from "./own.ts";
import { usePages } from "./pages.ts";
import { isPlainClick } from "./pane-view.tsx";
import { NeedsCount, Pill, sinceText, stateText, useNow } from "./rail-common.tsx";
import styles from "./right-rail.module.css";
import type { RightRailFold } from "./right-rail-fold.ts";
import { StateMark } from "./state-mark.tsx";
import { TEAM_TABS, teamOf } from "./team.ts";

/** What the rail shows and does. */
export type RightRailProps = {
	readonly live: Live;
	/** The chosen space. */
	readonly space: Space;
	/** Whether the states are those of now. */
	readonly current: boolean;
	/** The terminal in use. */
	readonly address: string;
	/** The path of the team page of the space. */
	readonly team: string;
	readonly onUse: (address: string) => void;
};

/** The rail of a wide page. */
export function RightRail({ fold, onUse, ...shown }: RightRailProps & { readonly fold: RightRailFold }) {
	const { isOpen, isOver, toggle, leave } = fold;
	const { t } = useMessages(messages);
	const rail = useRef<HTMLElement>(null);
	const button = useRef<HTMLButtonElement>(null);
	const covers = isOver && isOpen;
	useEffect(() => {
		if (!covers) return;
		const onPress = ({ target }: PointerEvent) => {
			if (!(target instanceof Node && rail.current?.contains(target))) leave();
		};
		/** Whether a Tab moves the focus now. */
		let tabbing = false;
		const onKey = ({ key }: KeyboardEvent) => {
			if (key !== "Tab") return;
			tabbing = true;
			setTimeout(() => {
				tabbing = false;
			});
		};
		// The page never sees a press inside a frame, only that the frame has the focus a moment later. A script of an
		// artifact that took it has lost it again by then (`beside-panel.tsx`), unless the pointer is over the frame.
		const onBlur = () => {
			if (tabbing) return;
			setTimeout(() => {
				const frame = document.activeElement;
				if (frame instanceof HTMLIFrameElement && frame.matches(":hover")) leave();
			});
		};
		window.addEventListener("pointerdown", onPress, true);
		window.addEventListener("keydown", onKey, true);
		window.addEventListener("blur", onBlur);
		return () => {
			window.removeEventListener("pointerdown", onPress, true);
			window.removeEventListener("keydown", onKey, true);
			window.removeEventListener("blur", onBlur);
		};
	}, [covers, leave]);
	return (
		<aside
			aria-label={t("rightRail")}
			className={styles.side}
			data-hc-right-rail={isOpen ? "open" : "folded"}
			data-over={covers ? "" : undefined}
			onKeyDown={(event) => {
				if (!covers || event.key !== "Escape") return;
				// What has the focus in the rail goes: without this, a terminal would get the next key.
				button.current?.focus();
				leave();
			}}
			ref={rail}
		>
			<div className={styles.panel}>
				<header className={styles.head}>
					{isOpen ? <SpaceName space={shown.space} /> : null}
					<IconButton
						aria-expanded={isOpen}
						aria-label={t("toggleRightRail")}
						className={styles.toggle}
						data-hc-right-rail-toggle=""
						density="compact"
						hierarchy="tertiary"
						onClick={toggle}
						ref={button}
						title={t("toggleRightRail")}
					>
						<DockToRightIcon />
					</IconButton>
				</header>
				{isOpen ? (
					<Sections
						{...shown}
						onLeave={leave}
						onUse={(to) => {
							leave();
							onUse(to);
						}}
					/>
				) : null}
			</div>
			<HasPages />
		</aside>
	);
}

/** The rail of a phone, and the button that opens it. A link in it takes the place of the drawer in the history. */
export function RightDrawer({
	isOpen,
	onOpen,
	onClose,
	...shown
}: RightRailProps & { readonly isOpen: boolean; readonly onOpen: () => void; readonly onClose: () => void }) {
	const { t } = useMessages(messages);
	return (
		<>
			<IconButton
				aria-label={t("rightRail")}
				className={styles.touch}
				data-hc-right-rail-toggle=""
				hierarchy="tertiary"
				onClick={onOpen}
			>
				<AppsIcon />
			</IconButton>
			<Drawer.Root onOpenChange={(open) => (open ? undefined : onClose())} open={isOpen} swipeDirection="right">
				<Drawer.Portal>
					<Drawer.Backdrop />
					<Drawer.Viewport>
						<Drawer.Popup className={styles.drawer} data-hc-right-drawer="">
							<Drawer.Title className={styles.unseen}>{t("rightRail")}</Drawer.Title>
							<header className={styles.head}>
								<SpaceName space={shown.space} />
							</header>
							<Sections {...shown} onLeave={() => {}} />
						</Drawer.Popup>
					</Drawer.Viewport>
				</Drawer.Portal>
			</Drawer.Root>
			<HasPages />
		</>
	);
}

/** Tells `tenant.bar` that the pages are in this rail, also while it is folded. */
function HasPages() {
	const [, setInRail] = usePageSlot(PagesInRail);
	useEffect(() => {
		setInRail(true);
		return () => setInRail(false);
	}, [setInRail]);
	return null;
}

function SpaceName({ space }: { readonly space: Space }) {
	const { t } = useMessages(messages);
	const name = space.name || t("loose");
	return (
		<span className={styles.space} title={name}>
			{name}
		</span>
	);
}

/** `onLeave`: a link goes to another page in this window. */
function Sections({ onLeave, ...team }: RightRailProps & { readonly onLeave: () => void }) {
	return (
		<div className={styles.sections} data-hc-old={team.current ? undefined : ""}>
			<TeamSection {...team} />
			<PagesSection onLeave={onLeave} />
		</div>
	);
}

/** A heading that folds what is below it. `beside`: what stands at its end and is no part of its button. */
function Section({
	name,
	title,
	count,
	beside,
	children,
}: {
	readonly name: "team" | "pages";
	readonly title: string;
	readonly count?: ReactNode;
	readonly beside?: ReactNode;
	readonly children: ReactNode;
}) {
	const [folds, setFolds] = usePageSlot(RightRailFolds);
	const open = !folds.includes(name);
	return (
		<section data-hc-right-section={name}>
			<div className={styles.sectionHead}>
				<h2 className={styles.heading}>
					<button
						aria-expanded={open}
						className={styles.fold}
						onClick={() => setFolds((now) => (open ? [...now, name] : now.filter((one) => one !== name)))}
						type="button"
					>
						<span>{title}</span>
						{count}
						<span aria-hidden="true" className={styles.arrow}>
							{open ? <ExpandLessIcon /> : <ExpandMoreIcon />}
						</span>
					</button>
				</h2>
				{beside}
			</div>
			{open ? children : null}
		</section>
	);
}

function TeamSection({ live, space, current, address, team: path, onUse }: RightRailProps) {
	const { t } = useMessages(messages);
	const linkHref = useLinkHref();
	const now = useNow();
	const team = teamOf(space, live.terminals);
	const needs = current
		? TEAM_TABS.flatMap((tab) => team[tab]).filter(({ group }) => group === "needs-you").length
		: 0;
	const label = t("teamOf", space.name || t("loose"));
	return (
		<Section
			beside={
				<ButtonLink
					aria-label={label}
					data-hc-to-team=""
					density="compact"
					hierarchy="tertiary"
					href={linkHref(path)}
					iconStart={<GroupIcon />}
					title={label}
				/>
			}
			count={needs === 0 ? null : <NeedsCount count={needs} />}
			name="team"
			title={t("team")}
		>
			{TEAM_TABS.filter((tab) => team[tab].length > 0).map((tab) => (
				<div key={tab}>
					<h3 className={styles.role}>
						<Pill>{t(tab)}</Pill>
					</h3>
					<ul className={styles.rows}>
						{team[tab].map((terminal) => (
							<AgentRow
								current={current}
								inUse={terminal.address === address}
								key={terminal.address}
								now={now}
								onUse={onUse}
								terminal={terminal}
							/>
						))}
					</ul>
				</div>
			))}
		</Section>
	);
}

function AgentRow({
	terminal,
	current,
	inUse,
	now,
	onUse,
}: {
	readonly terminal: Terminal;
	readonly current: boolean;
	readonly inUse: boolean;
	readonly now: number;
	readonly onUse: (address: string) => void;
}) {
	const { t } = useMessages(messages);
	const { address, group, title } = terminal;
	const state = stateText(group, current, t);
	return (
		<li>
			<button
				aria-current={inUse ? "true" : undefined}
				className={styles.row}
				data-hc-team-row={address}
				onClick={() => onUse(address)}
				title={`${state} · ${title} · ${address}`}
				type="button"
			>
				<span className={styles.name}>{title}</span>
				<span className={styles.unseen}>{state}</span>
				<span className={styles.time}>{sinceText(terminal, current, now, t)}</span>
				<StateMark group={group} />
			</button>
		</li>
	);
}

function PagesSection({ onLeave }: { readonly onLeave: () => void }) {
	const pages = usePages();
	const text = useMessageText();
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	const narrow = useNarrowViewport();
	const [shown] = usePageSlot(BesideShown);
	return (
		<Section name="pages" title={t("pages")}>
			<ul className={styles.rows}>
				{pages.map(({ id, title, icon: Icon }) => {
					// As the title bar's links: the window finds the coordinator, or opens the page on its own (`beside.ts`).
					const beside = narrow ? undefined : besideAt(id, []);
					const path = beside === undefined ? homePath([], id) : homePath(besideSegments(beside), WindowApp);
					return (
						<li key={id}>
							<a
								aria-current={shown === id ? "page" : undefined}
								className={styles.row}
								data-hc-page={id}
								href={linkHref(path)}
								onClick={(event: MouseEvent) => {
									if (isPlainClick(event)) onLeave();
								}}
								title={text(title)}
							>
								<span aria-hidden="true" className={styles.icon}>
									<Icon />
								</span>
								<span className={styles.name}>{text(title)}</span>
							</a>
						</li>
					);
				})}
			</ul>
		</Section>
	);
}
