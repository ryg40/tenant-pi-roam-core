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
	navigate,
	type RegisteredApp,
	slotOf,
	useHost,
	useLinkHref,
	useMessages,
	useMessageText,
	usePageSlot,
} from "@earendil-works/pi-roam/v1/web";
import {
	type CSSProperties,
	type MouseEvent,
	memo,
	type ReactNode,
	type RefObject,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useSyncExternalStore,
} from "react";
import { type BesidePage, besideAt, besideSegments } from "./beside.ts";
import { Divider } from "./divider.tsx";
import { LIST_TITLE, PagesEdit, PagesNote, RailBar } from "./edit-pages.tsx";
import {
	BesideShown,
	type PageCount,
	PageCounts,
	PagesInRail,
	RightRailFolds,
	RightRailWidth,
	WindowApp,
	windowRoute,
} from "./hold.ts";
import { HotkeysList } from "./hotkeys.tsx";
import { useHotkeys } from "./hotkeys-draft.ts";
import { messages } from "./messages.ts";
import type { Space, Terminal } from "./own.ts";
import { usePagesEditing, useSectionPages } from "./page-draft.ts";
import { PAGE_SECTIONS, type PageSection } from "./page-lists.ts";
import { NotesApp } from "./pages.ts";
import { isPlainClick, isShiftClick } from "./pane-view.tsx";
import { RIGHT_RAIL, usePanelWidth } from "./panel-width.ts";
import { usePress } from "./press.ts";
import { NeedsCount, PageCountPill, sinceText, stateText, useNow } from "./rail-common.tsx";
import styles from "./right-rail.module.css";
import type { RightRailFold } from "./right-rail-fold.ts";
import { StateMark } from "./state-mark.tsx";
import { TEAM_TABS, teamOf } from "./team.ts";
import { isThemeMenuOpen } from "./theme-picker.tsx";

/** What the rail shows and does. */
export type RightRailProps = {
	/** The chosen space. */
	readonly space: Space;
	/** The live terminals of `space`. */
	readonly terminals: readonly Terminal[];
	/** Whether the states are those of now. */
	readonly current: boolean;
	/** Whether deferred secondary holds may start. */
	readonly railReady: boolean;
	/** The terminal in use. */
	readonly address: string;
	/** The path of the team page of the space. */
	readonly team: string;
	/** Whether links open pages at their own address instead of beside the terminals. */
	readonly narrow: boolean;
	/** The terminal kept visible when opening a page at half width, hoisted once per active tab/layout. */
	readonly halfFrom: string;
	/** The pages that were open here, keeping their last piece. */
	readonly openPages: readonly BesidePage[];
	/** The route piece for Notes in this space (`~folder/<path>`, `~remote/<machine>[/<path>]`, `~choose`, or a picked note). */
	readonly notesPiece: readonly string[];
	readonly onUse: (address: string) => void;
	/** Opens `app` over all terminals (`Shift+Click`), falling back to `own`. */
	readonly onFullPage: (app: string, own: string) => void;
	/** A press opens a page in the window now. */
	readonly onOpening: () => void;
};

const NOOP = () => {};
const EMPTY_PIECE: readonly string[] = [];

/** The rail of a wide page, and the divider before it while it stands beside the content. */
export const RightRail = memo(function RightRail({
	element: rail,
	other,
	fold,
	away,
	main,
	keeps,
	onUse,
	...shown
}: RightRailProps & {
	readonly element: RefObject<HTMLElement | null>;
	/** The left rail. */
	readonly other: RefObject<HTMLElement | null>;
	readonly fold: RightRailFold;
	/** A page has its place, and it comes back as it is. */
	readonly away: boolean;
	/** What is between the rails, and what it keeps, in rem. */
	readonly main: RefObject<HTMLElement | null>;
	readonly keeps: number;
}) {
	const { isOpen, isOver, toggle, leave } = fold;
	const { t } = useMessages(messages);
	const button = useRef<HTMLButtonElement>(null);
	const isBeside = isOpen && !isOver && !away;
	const width = usePanelWidth(rail, RightRailWidth, {
		at: "end",
		giver: main,
		keeps,
		other: isBeside ? other : undefined,
		...RIGHT_RAIL,
	});
	const covers = isOver && isOpen && !away;
	useEffect(() => {
		if (!covers) return;
		const onPress = ({ target }: PointerEvent) => {
			if (!(target instanceof Node && rail.current?.contains(target)) && !isThemeMenuOpen()) leave();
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
	}, [covers, leave, rail]);
	const onUseAndLeave = useCallback(
		(to: string) => {
			leave();
			onUse(to);
		},
		[leave, onUse],
	);
	return (
		<>
			<Divider hidden={!isBeside} label={t("rightRailWidth")} of="right-rail" width={width} />
			<aside
				aria-label={t("rightRail")}
				className={styles.side}
				data-hc-right-rail={isOpen ? "open" : "folded"}
				data-over={covers ? "" : undefined}
				hidden={away}
				onKeyDown={(event) => {
					// React hands on a key in the menu of the Theme too, which "Escape" closes alone.
					if (!covers || event.key !== "Escape" || !event.currentTarget.contains(event.target as Node)) return;
					// What has the focus in the rail goes: without this, a terminal would get the next key.
					button.current?.focus();
					leave();
				}}
				ref={rail}
				style={width.width === undefined ? undefined : ({ "--side-width": `${width.width}px` } as CSSProperties)}
			>
				<div className={styles.panel}>
					<header className={styles.head}>
						{isOpen ? <SpaceName space={shown.space} /> : null}
						<button
							aria-expanded={isOpen}
							className={styles.toggle}
							data-hc-right-rail-toggle=""
							onClick={toggle}
							ref={button}
							title={t("toggleRightRail")}
							type="button"
						>
							<span className={styles.unseen}>{t("toggleRightRail")}</span>
							<DockToRightIcon aria-hidden="true" />
							{isOpen || away ? null : <FoldedPagesCount railReady={shown.railReady} />}
						</button>
					</header>
					{isOpen ? <Sections {...shown} onLeave={leave} onUse={onUseAndLeave} /> : null}
				</div>
				<HasPages />
			</aside>
		</>
	);
});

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
							<Sections {...shown} onLeave={NOOP} />
						</Drawer.Popup>
					</Drawer.Viewport>
				</Drawer.Portal>
			</Drawer.Root>
			<HasPages />
		</>
	);
}

/** Tells `tenant.bar` that the pages are in this rail, also while it is folded. */
const HasPages = memo(function HasPages() {
	const [, setInRail] = usePageSlot(PagesInRail);
	useEffect(() => {
		setInRail(true);
		return () => setInRail(false);
	}, [setInRail]);
	return null;
});

const SpaceName = memo(function SpaceName({ space }: { readonly space: Space }) {
	const { t } = useMessages(messages);
	const name = space.name || t("loose");
	return (
		<span className={styles.space} title={name}>
			{name}
		</span>
	);
});

/** `onLeave`: a link goes to a page that is not in the window. */
const Sections = memo(function Sections({
	onLeave,
	space,
	terminals,
	current,
	railReady,
	address,
	team,
	narrow,
	halfFrom,
	openPages,
	notesPiece,
	onUse,
	onFullPage,
	onOpening,
}: RightRailProps & { readonly onLeave: () => void }) {
	const editing = usePagesEditing(railReady);
	const hotkeys = useHotkeys();
	return (
		<>
			<div className={styles.sections} data-hc-old={current ? undefined : ""}>
				<TeamSection
					address={address}
					current={current}
					onUse={onUse}
					space={space}
					team={team}
					terminals={terminals}
				/>
				{editing.draft !== null ? (
					<PagesEdit editing={editing} />
				) : hotkeys.mode !== "closed" ? (
					<HotkeysList hotkeys={hotkeys} />
				) : (
					<PagesSection
						halfFrom={halfFrom}
						narrow={narrow}
						notesPiece={notesPiece}
						onFullPage={onFullPage}
						onLeave={onLeave}
						onOpening={onOpening}
						openPages={openPages}
						railReady={railReady}
					/>
				)}
			</div>
			<RailBar editing={editing} hotkeys={hotkeys} />
		</>
	);
});

/** A heading that folds what is below it. `beside`: what stands at its end and is no part of its button. */
function Section({
	name,
	title,
	count,
	foldedCount,
	beside,
	children,
}: {
	readonly name: "team" | PageSection;
	readonly title: string;
	readonly count?: ReactNode;
	/** Shown on the heading only while the section is folded. */
	readonly foldedCount?: ReactNode;
	readonly beside?: ReactNode;
	readonly children: ReactNode;
}) {
	const [folds, setFolds] = usePageSlot(RightRailFolds);
	const open = !folds.includes(name);
	return (
		<section className={styles.card} data-hc-right-section={name}>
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
						{open ? null : foldedCount}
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

const TeamSection = memo(function TeamSection({
	space,
	terminals,
	current,
	address,
	team: path,
	onUse,
}: Pick<RightRailProps, "space" | "terminals" | "current" | "address" | "team" | "onUse">) {
	const { t } = useMessages(messages);
	const linkHref = useLinkHref();
	const now = useNow();
	const team = useMemo(() => teamOf(space, terminals), [space, terminals]);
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
					<h3 className={styles.role}>{t(tab)}</h3>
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
});

const AgentRow = memo(function AgentRow({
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
	const press = usePress(() => onUse(address));
	return (
		<li>
			<button
				aria-current={inUse ? "true" : undefined}
				className={styles.row}
				data-hc-team-row={address}
				onClick={press.onClick}
				onMouseDown={press.onMouseDown}
				onPointerDown={press.onPointerDown}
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
});

/** A press opens a page at half of the screen, and one with Shift over all terminals (`beside.ts`). */
const PagesSection = memo(function PagesSection({
	narrow,
	halfFrom,
	openPages,
	notesPiece,
	railReady,
	onLeave,
	onOpening,
	onFullPage,
}: Pick<
	RightRailProps,
	"narrow" | "halfFrom" | "openPages" | "notesPiece" | "railReady" | "onOpening" | "onFullPage"
> & {
	readonly onLeave: () => void;
}) {
	const sections = useSectionPages(railReady);
	const text = useMessageText();
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	const [shown] = usePageSlot(BesideShown);
	const pieces = useMemo(() => new Map(openPages.map((page) => [page.app, page.piece])), [openPages]);
	const fromSegments = useMemo(() => windowRoute.format(halfFrom), [halfFrom]);
	const shownSections = PAGE_SECTIONS.filter((section) => sections[section].length > 0);
	return (
		<>
			{shownSections.map((section) => (
				<Section
					foldedCount={<SectionPagesCount pages={sections[section]} />}
					key={section}
					name={section}
					title={t(LIST_TITLE[section])}
				>
					<ul className={styles.rows}>
						{sections[section].map(({ id, title, icon: Icon }) => {
							const piece = id === NotesApp ? notesPiece : (pieces.get(id) ?? EMPTY_PIECE);
							const page = narrow ? undefined : besideAt(id, piece, "half");
							const half = page && homePath([...fromSegments, ...besideSegments(page)], WindowApp);
							const own = homePath(id === NotesApp ? notesPiece : EMPTY_PIECE, id);
							return (
								<li key={id}>
									<a
										aria-current={shown === id ? "page" : undefined}
										className={styles.row}
										data-hc-page={id}
										href={linkHref(half ?? own)}
										onClick={(event: MouseEvent) => {
											const withShift = isShiftClick(event);
											if (!withShift && !isPlainClick(event)) return;
											if (half === undefined) onLeave();
											else onOpening();
											if (!withShift) return;
											// The browser would open a window.
											event.preventDefault();
											if (narrow) navigate(own);
											else onFullPage(id, own);
										}}
										title={text(title)}
									>
										<span aria-hidden="true" className={styles.icon}>
											<Icon />
										</span>
										<span className={styles.name}>{text(title)}</span>
										<PageRowCount id={id} />
									</a>
								</li>
							);
						})}
					</ul>
				</Section>
			))}
			<PagesNote enabled={railReady} isEmpty={shownSections.length === 0} />
		</>
	);
});

/** Only positive integer counts show; 0, non-integers and missing entries count as none. */
function validCount(entry: PageCount | undefined): PageCount | undefined {
	return entry !== undefined && Number.isInteger(entry.count) && entry.count > 0 ? entry : undefined;
}

function sumCounts(counts: Readonly<Record<string, PageCount>>, pages: readonly RegisteredApp[]): number {
	let total = 0;
	for (const { id } of pages) total += validCount(counts[id])?.count ?? 0;
	return total;
}

/** Subscribes to one page's count only: unchanged keys keep their object identity so other rows skip re-renders. */
const PageRowCount = memo(function PageRowCount({ id }: { readonly id: string }) {
	const handle = slotOf(useHost(), PageCounts);
	const get = useCallback(() => validCount(handle.read()[id]), [handle, id]);
	const entry = useSyncExternalStore(handle.subscribe, get, get);
	const { t } = useMessages(messages);
	return entry === undefined ? null : (
		<PageCountPill count={entry.count} label={entry.label || t("toLookAt", entry.count)} />
	);
});

/** Sum of active pages' counts in a folded section: returns a primitive number so only a changing sum re-renders. */
const SectionPagesCount = memo(function SectionPagesCount({ pages }: { readonly pages: readonly RegisteredApp[] }) {
	const handle = slotOf(useHost(), PageCounts);
	const get = useCallback(() => sumCounts(handle.read(), pages), [handle, pages]);
	const sum = useSyncExternalStore(handle.subscribe, get, get);
	const { t } = useMessages(messages);
	return sum === 0 ? null : <PageCountPill count={sum} label={t("toLookAt", sum)} />;
});

/** Sum of all active (non-inactive) pages' counts on the folded rail toggle button. */
const FoldedPagesCount = memo(function FoldedPagesCount({ railReady }: { readonly railReady: boolean }) {
	const sections = useSectionPages(railReady);
	const pages = useMemo(() => PAGE_SECTIONS.flatMap((section) => sections[section]), [sections]);
	return <SectionPagesCount pages={pages} />;
});
