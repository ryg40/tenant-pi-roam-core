// The rail beside the views of one tab. The address of the page names the terminal in use, and with it the tab and the
// space. The splits are Pi Roam's own pane layout, and what the person changes in them goes into the shared layout of hc
// (`arranging.ts`). On a phone one view shows, the rail is a drawer, and nothing there changes the layout.

import { Button, Drawer, EmptyState, IconButton, Notice, Tabs } from "@earendil-works/elanor-react";
import {
	AddIcon,
	ChatBubbleIcon,
	DockToRightIcon,
	homePath,
	KeyboardArrowDownIcon,
	MenuIcon,
	MoreHorizIcon,
	navigate,
	slotOf,
	TerminalIcon,
	useCommand,
	useHost,
	useMessages,
	useNarrowViewport,
	usePageSlot,
	usePopup,
	useSheet,
	type ViewRoute,
} from "@earendil-works/pi-roam/v1/web";
import {
	groupOf,
	groupsOf,
	type Pane,
	type PaneEdit,
	type PaneGroupId,
	type PaneId,
	PaneLayout,
	type PaneNode,
	panesOf,
	zoomedGroup,
} from "@earendil-works/pi-roam/v1/web/layout";
import {
	type CSSProperties,
	memo,
	type RefObject,
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { ActionsButton, TabActions, tabActions, viewActions } from "./actions-menu.tsx";
import { NONE, useArranging } from "./arranging.ts";
import {
	type Beside,
	type BesidePage,
	besideAt,
	besideOf,
	besideSegments,
	coordinatorFor,
	coordinatorFrom,
	hasCoordinator,
	isAbout,
	OnItsOwn,
	pageIn,
	panelOf,
	withPage,
} from "./beside.ts";
import { BesidePanel } from "./beside-panel.tsx";
import { withCommandrFirst } from "./commandr.ts";
import {
	FoldPage,
	GoToSpace,
	GoToTab,
	NextAgent,
	NextNeedsYou,
	OpenActions,
	PreviousAgent,
	StepTab,
	SwitchChat,
	SwitchPage,
	ToggleRail,
} from "./commands.ts";
import styles from "./desk.module.css";
import { useKeyboardAndDialogs } from "./dialogs.tsx";
import { Divider } from "./divider.tsx";
import { type Old, OldNotice } from "./empty-page.tsx";
import { addressesOf, boxesOf, changeOf, closedOf, columnOf, gridOf, nextAfter, paneOf } from "./grid.ts";
import {
	type HeldWindow,
	KeyboardHeld,
	RailHidden,
	RailWidth,
	REMEMBERED,
	Recent,
	teamPath,
	WindowApp,
	windowRoute,
	Zoomed,
} from "./hold.ts";
import { messages } from "./messages.ts";
import { neighbourIn } from "./neighbours.ts";
import type { Group, Live, Space, Tab, Terminal } from "./own.ts";
import { type FolderPage, NotesApp, notesPieceFor, useFolderPages } from "./pages.ts";
import { PaneMenu } from "./pane-menu.tsx";
import { type PageAt, PaneView, useViews, type View, viewOfPage } from "./pane-view.tsx";
import { CONTENT_REM, RAIL, usePanelWidth, useRailRem } from "./panel-width.ts";
import { agentFrom, firstIn, type Places } from "./places.ts";
import { usePress } from "./press.ts";
import { Rail, type RailProps } from "./rail.tsx";
import { RightDrawer, RightRail } from "./right-rail.tsx";
import { useNarrowerThan, useRightRailFold } from "./right-rail-fold.ts";
import {
	EMPTY_GROUPS,
	EMPTY_TERMINALS,
	useStableList,
	useStableLive,
	useStableSet,
	useStableTree,
} from "./stable-live.ts";
import type { Ask } from "./start-dialog.ts";
import { STATE_ICONS, StateMark } from "./state-mark.tsx";
import { teamTabOf } from "./team.ts";
import { useTerminalKeys } from "./terminal-keys.ts";

/**
 * How long an address without a live terminal waits: one that was just started comes a moment later, and a machine that
 * was away for a moment is seen again only when the server reads the machines anew, each 2.5 s.
 */
const UNKNOWN_MS = 10_000;

/** Delay before flushing `Recent` to browser storage so switches do zero `localStorage` writes in the switch frame. */
const RECENT_FLUSH_MS = 250;

/** Maximum wait before deferred secondary rail holds start if the first terminal has not left "connecting". */
const RAIL_FALLBACK_MS = 1500;

/** The sheets of the phone's drawers: the rail, and the right rail. */
const DRAWER = "rail";
const RIGHT_DRAWER = "right-rail";

/** The tab of each shown view, and the shown tab of the space. */
const SHOWN_TABS = "[data-pane-tab][data-active], [data-hc-tab][data-active]";

/**
 * The shown tab of the space. An Enter on it types nothing and only gives its terminal the keyboard, so the focus can
 * wait there.
 */
const SHOWN_TAB = "[data-hc-tab][data-active]";

/** The page that shows beside or over the terminals. */
const SHOWN_PAGE = "[data-hc-beside]:not([hidden]) [data-hc-beside-page]";

const EMPTY_ACTION_GROUPS = [] as const;
const EMPTY_PIECE: readonly string[] = [];
const MORE_HORIZ_ICON = <MoreHorizIcon />;
const ARROW_DOWN_ICON = <KeyboardArrowDownIcon />;

const MemoPaneLayout = memo(PaneLayout);

/** What a tab shows while no artifact covers its views: it shows this again when the artifact is closed. */
type Open = {
	readonly tab: string;
	readonly address: string;
	readonly recent: readonly string[];
	/** The view in front of each stack, also behind one that is made large. All of these are mounted. */
	readonly fronts: ReadonlySet<string>;
	/** The views that can be seen. */
	readonly seen: ReadonlySet<string>;
};

/** A Notes piece kept for a space: `pick` was chosen in `spaceKey` during this visit; `alias` stands in for `from`. */
type NotesEntry =
	| { readonly kind: "pick"; readonly spaceKey: string; readonly piece: readonly string[] }
	| { readonly kind: "alias"; readonly from: readonly string[]; readonly piece: readonly string[] };

/**
 * The window with at least one terminal. `old`: why what it shows is not the state now. `allEnded`: hc has no terminal any
 * more, and the ended ones show only for the page beside them.
 */
export function Desk({
	allEnded,
	held,
	live: rawLive,
	old,
	route,
}: {
	readonly allEnded: boolean;
	readonly held: HeldWindow;
	readonly live: Live;
	readonly old: Old | undefined;
	readonly route: ViewRoute<string | undefined>;
}) {
	const { t } = useMessages(messages);
	const narrow = useNarrowViewport();
	const sheet = useSheet();
	const host = useHost();
	const root = useRef<HTMLDivElement>(null);
	/** What is between the rails, and the terminals in it: what they lose, a rail or a page beside them gets. */
	const main = useRef<HTMLElement>(null);
	const terminals = useRef<HTMLDivElement>(null);
	const leftRail = useRef<HTMLElement>(null);
	const rightRail = useRef<HTMLElement>(null);

	const [storedRecent, setStoredRecent] = usePageSlot(Recent);
	/** The terminals used since the last write, the newest first: a switch writes nothing to browser storage in its frame. */
	const used = useRef<readonly string[]>([]);
	const usedTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
	const recentNow = useCallback(() => withFirst(used.current, storedRecent), [storedRecent]);
	const flushRecent = useCallback(() => {
		clearTimeout(usedTimer.current);
		const first = used.current;
		if (first.length === 0) return;
		used.current = [];
		setStoredRecent((now) => withFirst(first, now));
	}, [setStoredRecent]);
	const replaceRecent = (next: readonly string[]) => {
		used.current = [];
		setStoredRecent(next);
	};
	useEffect(() => {
		const onVisibility = () => {
			if (document.visibilityState === "hidden") flushRecent();
		};
		window.addEventListener("pagehide", flushRecent);
		document.addEventListener("visibilitychange", onVisibility);
		return () => {
			window.removeEventListener("pagehide", flushRecent);
			document.removeEventListener("visibilitychange", onVisibility);
			flushRecent();
		};
	}, [flushRecent]);

	const [rail, setRail] = usePageSlot(RailHidden);
	const { sentOf, spacesOf, change, moveSpace, refusal } = useArranging(held, old !== undefined);
	const orderedLive = useMemo(() => withCommandrFirst(spacesOf(rawLive)), [spacesOf, rawLive]);
	const {
		live,
		places,
		terminalsBySpace,
		terminalsByMachine,
		commandrSpaces,
		spacesByMachine,
		looseSpaces,
		tabStatesBySpace,
	} = useStableLive(orderedLive);
	const beforeRef = useRef<{ readonly space: string; readonly tab: string } | undefined>(undefined);
	const near = usedIn(places, live, route.value, beforeRef.current, recentNow());
	const named = useMemo(() => besideOf(route.inner), [route.inner]);
	/**
	 * What was open here, each page at its last piece, and the last artifact until its "Close". They stay mounted: the
	 * person can have written in one.
	 */
	const [pages, setPages] = useState<readonly Beside[]>([]);
	/** The page that a link asked for, once it has its place here: a change of the state takes it to no other address. */
	const [placed, setPlaced] = useState<Beside>();
	/**
	 * The page of the right rail that is open, when a link of the title bar asks for it and there is no coordinator: on its
	 * own it would lose its text, so it stays as it is.
	 */
	const stays =
		route.value === undefined &&
		named?.kind === "page" &&
		named.place === "beside" &&
		placed?.kind === "page" &&
		placed.place !== "beside" &&
		placed.app === named.app &&
		coordinatorFrom(places, live, near) === undefined
			? pageIn(pages, named.app)
			: undefined;
	const beside = stays ?? named;
	const inner = useMemo(() => (stays === undefined ? route.inner : besideSegments(stays)), [stays, route.inner]);
	const artifact = beside?.kind === "artifact" ? beside.slug : undefined;
	const panel = beside && panelOf(beside);
	/** The end of the address that last showed something here: the key that folds it opens it again. */
	const [lastInner, setLastInner] = useState(EMPTY_PIECE);
	const isMounted = pages.some((one) => panelOf(one) === panel);
	/** Where the right rail opened the page; `undefined`: no page of the right rail is open. */
	const opened = beside?.kind === "page" && beside.place !== "beside" ? beside.place : undefined;
	/** Whether the address names the terminal. For an artifact it must be live: a shared link can be older than that. */
	const isNamed = route.value !== undefined && (artifact === undefined || places.has(route.value));
	/** Where a link leads that names a page beside the coordinator, and no terminal. */
	const placeFor =
		beside === undefined || isNamed || opened !== undefined
			? near
			: (artifact === undefined ? coordinatorFrom : coordinatorFor)(places, live, near);
	/**
	 * Whether the panel waits here, hidden, until there is a place for it: on its own the page would lose its text. A link
	 * that names no terminal still leads to the page where the space has no coordinator, else it would do nothing.
	 */
	const waits = isMounted && (narrow || route.value !== undefined);
	/** That page, when there is no place for it here as the link arrives: it shows on its own. */
	const isPlaced = beside === placed || (isAbout(beside) && placed !== undefined && panelOf(placed) === panel);
	const asksPlace = route.value === undefined || isAbout(beside);
	const alone = asksPlace && !isPlaced && !waits && (narrow || placeFor === undefined) ? beside : undefined;
	const toPlace = !asksPlace || alone !== undefined ? undefined : isPlaced ? placed : beside;
	if (toPlace !== placed) setPlaced(toPlace);
	/** A small screen mounts no panel. One that is there already is only hidden. */
	const mounts = alone === undefined && (!narrow || isMounted);
	const nextPages = beside !== undefined && mounts && !pages.includes(beside) ? withPage(pages, beside) : pages;
	if (nextPages !== pages) setPages(nextPages);
	const address = placeFor ?? near;
	const activePlace = places.get(address)!;
	const { space, tab, terminal } = activePlace;
	const created = terminal.created;
	const railReady = useRailReady(root, alone === undefined);
	const showsBeside = beside !== undefined && !narrow && (opened !== undefined || hasCoordinator(places, tab));
	/** Whether a page from the right rail has no room beside a terminal and the left rail: it is over all terminals then. */
	const isShort = useNarrowerThan(useRailRem(RailWidth, RAIL) + 2 * CONTENT_REM);
	/** Where the page of the right rail stands now. It has the place of that rail, and the left rail stays. */
	const over = !showsBeside || opened === undefined ? undefined : isShort ? "full" : opened;
	/** Whether that page is over all terminals: none of them shows, and none may get a key. */
	const isFull = over === "full";
	const hasTwo = showsBeside && !isFull;
	if (showsBeside && inner !== lastInner) setLastInner(inner);
	/** What the rails leave to the terminals and to a page beside them, in rem. The stylesheet has the same rule. */
	const keeps = hasTwo ? 2 * CONTENT_REM : CONTENT_REM;
	/**
	 * An artifact has the place of all views but the one in use. That one is made large, only on this page and without a
	 * change of the layout or of what the person made large: the others stay mounted.
	 */
	const isCovered = showsBeside && artifact !== undefined;
	const [zoomed, setZoomed] = usePageSlot(Zoomed, tab.id);
	// A terminal that came or ended since the change went out shows at once: then the layout of now counts.
	const sent = sentOf(tab);
	const inSent = addressesOf(sent.tab);
	const now = inSent.includes(address) && inSent.every((one) => places.has(one)) ? sent : { tab, changes: NONE };
	const rawGrid = useMemo(
		() => gridOf(now.tab, now.changes, { address, recent: recentNow(), zoomed: isCovered ? address : zoomed }),
		[now.tab, now.changes, address, recentNow, zoomed, isCovered],
	);
	const tree = useStableTree(rawGrid.tree);
	const views = useMemo(() => panesOf(tree), [tree]);
	const viewTerminals = useStableList(views.map((pane) => places.get(pane)!.terminal));
	const spaceTerminals = terminalsBySpace.get(space.id) ?? EMPTY_TERMINALS;
	const spaceTabStates = tabStatesBySpace.get(space.id) ?? EMPTY_GROUPS;
	/** What identifies the active project context for Notes: the space id, or the terminal itself when in no space. */
	const spaceKey = spaceKeyOf(space, address);
	const spaceNotesPiece = useStableList(
		useMemo(() => notesPieceFor(space, terminal, spaceTerminals), [space, terminal, spaceTerminals]),
	);
	const openNotes = beside?.kind === "page" && beside.app === NotesApp ? beside : undefined;
	const [notesEntries, setNotesEntries] = useState<readonly NotesEntry[]>([]);
	const notesBelongsTo = (
		piece: readonly string[],
		targetKey: string | undefined,
		autoPiece: readonly string[],
	): boolean =>
		samePiece(piece, autoPiece) ||
		notesEntries.some(
			(one) =>
				samePiece(one.piece, piece) &&
				(one.kind === "pick" ? one.spaceKey === targetKey : samePiece(one.from, autoPiece)),
		);
	const lastNotesPiece = pageIn(nextPages, NotesApp)?.piece;
	const notesPiece =
		lastNotesPiece !== undefined && notesBelongsTo(lastNotesPiece, spaceKey, spaceNotesPiece)
			? lastNotesPiece
			: spaceNotesPiece;
	/** The views that a page at half of the screen leaves; `undefined`: it covers none, or one view fills the tab. */
	const column = useMemo(
		() => (over === "half" && zoomedGroup(tree) === undefined ? columnOf(tree, address) : undefined),
		[over, tree, address],
	);
	/** Whether what is beside this tab hides views of it, or would when one view did not fill the tab. */
	const hidesViews = isCovered
		? groupsOf(tree).length > 1
		: over === "half" && columnOf(tree, address).size < views.length;
	/** Whether a page or an artifact has the place of the view `to`. An artifact leaves the stack of the one in use. */
	const covers = (to: string) => {
		if (isFull) return true;
		if (!views.includes(paneOf(to))) return false;
		if (isCovered) return groupOf(tree, paneOf(to)) !== groupOf(tree, paneOf(address));
		return column !== undefined && !column.has(to);
	};
	/**
	 * The one rule for the commands of the terminals: what covers a view that a command needs folds first, and then the
	 * command does what it does in Herdr. A way to a covered terminal has the rule in `besideFor`.
	 */
	const uncover = () => route.go(route.value ?? address, EMPTY_PIECE);
	// Pi Roam's pane layout hides no part of its tree but for the zoom of one view, and without a part it unmounts it.
	// biome-ignore lint/correctness/useExhaustiveDependencies: re-apply when a tab remounts or viewport width switches layout.
	useLayoutEffect(() => {
		for (const cell of root.current?.querySelectorAll<HTMLElement>("[data-share]") ?? []) {
			if (cell.closest("[data-hc-pane]") !== null) continue;
			const inside = [...cell.querySelectorAll<HTMLElement>("[data-hc-pane]")].map((pane) => pane.dataset.hcPane!);
			cell.toggleAttribute("data-hc-covered", column !== undefined && !inside.some((one) => column.has(one)));
		}
	}, [column, tab.id, narrow]);
	const { hasChat, viewOf, setView } = useViews(places, alone === undefined ? [address] : EMPTY_PIECE);
	useEffect(() => {
		if (zoomed !== null && !isCovered) setZoomed(zoomedGroup(tree) === undefined ? null : address);
	}, [zoomed, tree, address, isCovered, setZoomed]);
	/** It does not change while an artifact covers the tab, so a render may read it then. */
	const lastOpen = useRef<Open>(undefined);
	useEffect(() => {
		if (isCovered) return;
		const large = zoomedGroup(tree);
		const frontsOf = (groups: ReturnType<typeof groupsOf>) =>
			new Set<string>(groups.flatMap(({ active }) => active ?? []));
		const fronts = frontsOf(groupsOf(tree));
		lastOpen.current = {
			tab: tab.id,
			address,
			recent: recentNow(),
			fronts,
			seen: large ? frontsOf([large]) : fronts,
		};
	}, [isCovered, tree, tab.id, address, recentNow]);

	/** What goes along to a terminal (or a just-started one in `into`): folds what covers it, and moves Notes if foreign. */
	const besideFor = (to: string, into?: Space): readonly string[] => {
		if (covers(to)) return EMPTY_PIECE;
		if (openNotes === undefined) return inner;
		const next = places.get(to);
		const target = next?.space ?? into;
		if (target === undefined) return inner;
		const list = terminalsBySpace.get(target.id) ?? EMPTY_TERMINALS;
		const autoPiece = notesPieceFor(target, next?.terminal ?? terminal, list);
		const key = spaceKeyOf(target, to);
		return notesBelongsTo(openNotes.piece, key === spaceKey ? key : undefined, autoPiece)
			? inner
			: besideSegments({ ...openNotes, piece: autoPiece });
	};
	/** Drops earlier picks for `key` when entering another space; picks of the left space stay for Back. */
	const dropPicksFor = (key: string) => {
		if (key === spaceKey) return;
		setNotesEntries((now) =>
			now.some((one) => one.kind === "pick" && one.spaceKey === key)
				? now.filter((one) => one.kind !== "pick" || one.spaceKey !== key)
				: now,
		);
	};
	/** Goes to a terminal without a change of the keyboard: `push` moves Notes with the person; `replace` keeps it. */
	const show = (to: string, how: "push" | "replace") => {
		if (!places.has(to)) return;
		const nextInner = how === "push" ? besideFor(to) : isFull ? EMPTY_PIECE : inner;
		if (how === "push") dropPicksFor(spaceKeyOf(places.get(to)!.space, to));
		if (to !== route.value || nextInner !== inner) (how === "push" ? route.go : route.replace)(to, nextInner);
	};
	/** Where the person went and has not arrived yet. */
	const goal = useRef<string>(undefined);
	/** The terminal that shows again after an artifact: nobody chose it to type in it. */
	const shownAgain = useRef<string>(undefined);
	// Read once at the start of the window; a change of it draws nothing.
	const keyboardHeldSlot = slotOf(host, KeyboardHeld);
	const [initialKeyboardHeld] = useState(() => keyboardHeldSlot.read());
	const dialogs = useKeyboardAndDialogs(root, initialKeyboardHeld !== "no", {
		onUsed: (to) => {
			// Also in the pane that has the keyboard: it ends the wait for the terminal that the address names.
			if (to !== route.value) show(to, "replace");
		},
		// The person types on for a terminal that is gone: the one that the address names shows when it comes, no more.
		onStray: () => {
			goal.current = undefined;
		},
		onClosed: () => keyboardHeldSlot.set((now) => (now === "dialog" ? "released" : now)),
		// It gets the keyboard when it comes, unless the person types before.
		onStarted: (to, ask) => {
			const into =
				ask.kind === "new-tab"
					? live.spaces.find(({ id }) => id === ask.space)
					: ask.kind === "split"
						? places.get(ask.address)?.space
						: undefined;
			const target = places.get(to)?.space ?? into;
			if (target !== undefined) dropPicksFor(spaceKeyOf(target, to));
			// No layout has the new view yet, so `covers` cannot tell. What covers it folds in this one step of the history.
			const isUnder = ask.kind === "split" && (isCovered || (over === "half" && ask.side === "right"));
			route.go(to, isUnder ? EMPTY_PIECE : besideFor(to, into));
		},
		shows: (to) => places.has(to),
		onShell: (to) => use(to),
		// As in Herdr: the new view shows, and with it the others.
		onSplit: (beside) => {
			if (addressesOf(tab).includes(beside)) setZoomed(null);
		},
	});
	const { keyboard, asking } = dialogs;
	const { release, released, isApart, isOutside } = keyboard;
	useEffect(() => {
		const hasIt = !released && !isApart && !isOutside;
		keyboardHeldSlot.set((now) => (asking ? "dialog" : hasIt ? "no" : now === "dialog" ? now : "released"));
	}, [asking, released, isApart, isOutside, keyboardHeldSlot]);
	// The person goes to another page: to come back is a move again. A change of a plugin leaves the address as it is.
	useLayoutEffect(
		() => () => {
			if (new URLSearchParams(location.search).get("app") === WindowApp) return;
			keyboardHeldSlot.set((now) => (now === "released" ? "no" : now));
		},
		[keyboardHeldSlot],
	);
	const use = (to: string | undefined, how: "push" | "replace" = "push") => {
		if (to === undefined || !places.has(to)) return;
		const place = places.get(to)!;
		// Here the person opens a closed view for every screen. A small page shows each terminal anyway, and opens none.
		if (!narrow && old === undefined && closedOf(place.tab).includes(to))
			change(place.tab, { kind: "open", views: [to] });
		show(to, how);
		keyboard.take(to, place.terminal.created);
	};
	/** Chooses the terminal that shows now, also when the address still waits for another one. */
	const stay = () => {
		const nextInner = besideFor(address);
		if (nextInner !== inner) route.go(address, nextInner);
		else if (route.value !== address) route.replace(address, inner);
		keyboard.take(address, created);
	};
	/**
	 * After the person closed something: a press goes on in the terminal `next`. Whoever closed it with the keys, outside of
	 * the terminals, may press Enter once more: `next` only shows, and the focus waits at the tab.
	 */
	const goOnIn = (next: string) => {
		if (keyboard.isByKeys()) {
			if (next !== address) {
				shownAgain.current = next;
				keyboard.release();
				show(next, "replace");
			}
			keyboard.land(root.current?.querySelector<HTMLElement>(SHOWN_TAB) ?? null);
		} else if (next !== address) use(next, "replace");
		else if (!released) keyboard.take(address, created);
	};
	const switchView = (one: string) => {
		setView(one, viewOf(one) === "chat" ? "terminal" : "chat");
		use(one, "replace");
	};
	const toTab = (to: Tab | undefined) => {
		if (to !== undefined) use(firstIn([to], recentNow()));
	};
	const toSpace = (to: Space | undefined) => {
		if (to !== undefined) use(firstIn(to.tabs, recentNow()));
	};

	useLayoutEffect(() => {
		beforeRef.current = { space: space.id, tab: tab.id };
		used.current = withFirst([address], used.current);
		clearTimeout(usedTimer.current);
		usedTimer.current = setTimeout(flushRecent, RECENT_FLUSH_MS);
	}, [address, space.id, tab.id, flushRecent]);

	// The tab over each view names the terminal that takes the text. Pi Roam scrolls to a tab only from its own menu.
	// To the start: in a narrow split a tab is wider than its band, and its name is at its start.
	// biome-ignore lint/correctness/useExhaustiveDependencies: what the elements that it looks for depend on.
	useEffect(() => {
		for (const shownTab of root.current?.querySelectorAll(SHOWN_TABS) ?? []) {
			if (needsHorizontalScroll(shownTab)) shownTab.scrollIntoView({ block: "nearest", inline: "start" });
		}
	}, [tree, tab.id, narrow]);

	// Pi Roam's pane layout has no place for a tooltip on a tab.
	// biome-ignore lint/correctness/useExhaustiveDependencies: update only when panes in this tab or layout change.
	useEffect(() => {
		const byAddress = new Map(viewTerminals.map((one) => [one.address, one]));
		for (const shownTab of root.current?.querySelectorAll<HTMLElement>("[data-pane-tab]") ?? []) {
			const term = byAddress.get(shownTab.dataset.paneTab!);
			if (term !== undefined) shownTab.title = tooltipOf(term);
		}
	}, [tree, viewTerminals, narrow]);

	// The terminal in use changes by the person's move (the start of the page, Back, a link) or by the page, when the one
	// that the address names is not there. Only a move takes the keyboard along. A terminal that comes later than the move
	// gets it only when no pane has it then and no key was pressed for none: the person may be typing. A closed view shows
	// while it is in use, but not when all of a tab are closed: then no terminal shows that could have the keyboard. A
	// start of the window by a change of a plugin is no move while no terminal had it (`KeyboardHeld`).
	const { value: asked, replace } = route;
	const isAlone = alone !== undefined;
	/** What the address is about, when that is no terminal. */
	const about = isAbout(beside) ? `${opened} ${panel}` : undefined;
	const latest = useRef({ keyboard, initialKeyboardHeld, views, narrow });
	useEffect(() => {
		latest.current = { keyboard, initialKeyboardHeld, views, narrow };
	});
	// Before any other effect: a new terminal that shows first in this very render must find the move, not undo it.
	const { wentTo } = keyboard;
	useLayoutEffect(() => wentTo(asked), [asked, wentTo]);
	// A replacement at the same address has a new start: release before focus effects run or paint shows it.
	const shownStart = useRef<{ readonly address: string; readonly created: number }>(undefined);
	useLayoutEffect(() => {
		const prev = shownStart.current;
		shownStart.current = { address, created };
		if (prev !== undefined && prev.address === address && prev.created !== created) {
			goal.current = undefined;
			release();
		}
	}, [address, created, release]);
	const last = useRef<{
		readonly asked: string | undefined;
		readonly address: string;
		readonly created: number;
		readonly about: string | undefined;
	}>(undefined);
	useEffect(() => {
		const before = last.current;
		last.current = { asked, address, created, about };
		const moved = before === undefined || before.asked !== asked;
		// To open or to close an artifact or a page of the right rail chooses no terminal: the one that had the keyboard keeps
		// it while it stays in use.
		const opens = about !== undefined && before?.about !== about;
		const isAgain = shownAgain.current === address;
		shownAgain.current = undefined;
		if (opens || isAgain) {
			goal.current = undefined;
			if (before?.address !== address || before.created !== created) latest.current.keyboard.release();
			return;
		}
		// Mounted anew while no terminal had the keyboard: whether a key was pressed since is not known, so none waits.
		if (moved)
			goal.current =
				before === undefined && latest.current.initialKeyboardHeld !== "no" ? undefined : (asked ?? address);
		const arrived = goal.current === address;
		if (arrived) goal.current = undefined;
		const { keyboard, initialKeyboardHeld: startedHeld, views, narrow } = latest.current;
		if (before?.address === address) {
			if (before.created !== created) {
				keyboard.release();
				return;
			}
			// A link that names no terminal and leads to where the person is: the link has the focus now.
			if (moved && asked === undefined && !keyboard.released) keyboard.take(address, created);
			return;
		}
		if (!arrived || (views.length === 0 && !narrow) || (before === undefined && startedHeld !== "no"))
			keyboard.release();
		// Also after `use`, which came before the render that shows the pane: until now its field could take no focus.
		else if (moved) keyboard.take(address, created);
		else keyboard.offer(address, created);
	}, [asked, address, created, about]);
	// An ended terminal takes no keyboard, whatever gave it one. After the effect above, which can give it in this render.
	useEffect(() => {
		if (allEnded && !released) release();
	}, [allEnded, released, release]);
	/** The terminal in use when a press in the right rail opened a page, until that page shows. */
	const openedFrom = useRef<{ readonly address: string; readonly created: number }>(undefined);
	// After a press the terminal keeps the keyboard while it shows. Else the page has the focus: the link is gone, and an
	// Enter that is still held must do nothing.
	useEffect(() => {
		const { current: from } = openedFrom;
		if (over === undefined || from === undefined) return;
		openedFrom.current = undefined;
		const { keyboard } = latest.current;
		if (over === "full" || keyboard.isByKeys())
			keyboard.land(root.current?.querySelector<HTMLElement>(SHOWN_PAGE) ?? null);
		else if (from.address === address && from.created === created && !keyboard.released)
			keyboard.take(address, created);
	}, [over, address, created]);
	/** Which terminal had the keyboard until a page came over all of them. */
	const hadKeyboard = useRef<{ readonly address: string; readonly created: number }>(undefined);
	/** The person folded that page, and the terminals show with the next render. */
	const folds = useRef(false);
	useEffect(() => {
		if (isFull) {
			if (released) return;
			hadKeyboard.current = { address, created };
			release();
			return;
		}
		if (folds.current) {
			const { keyboard } = latest.current;
			if (keyboard.isByKeys()) keyboard.land(root.current?.querySelector<HTMLElement>(SHOWN_TAB) ?? null);
			else if (hadKeyboard.current?.address === address && hadKeyboard.current.created === created)
				keyboard.take(address, created);
		}
		folds.current = false;
		hadKeyboard.current = undefined;
	}, [isFull, released, release, address, created]);

	// The address follows what is shown, once its own terminal has had the time to come.
	useEffect(() => {
		if (asked === address || old !== undefined || isAlone) return;
		const timer = setTimeout(() => replace(address, inner), asked === undefined ? 0 : UNKNOWN_MS);
		return () => clearTimeout(timer);
	}, [asked, address, old, replace, inner, isAlone]);

	const toggleRail = () => {
		if (narrow) {
			if (sheet.isOpen(DRAWER)) sheet.close();
			else sheet.open(DRAWER);
			return;
		}
		if (over !== undefined) return;
		// What has the focus in the rail goes with it. This button brings the rail back.
		if (root.current?.querySelector("[data-hc-rail]")?.contains(document.activeElement))
			keyboard.land(root.current.querySelector<HTMLElement>("[data-hc-rail-toggle]"));
		setRail(rail === "hidden" ? "shown" : "hidden");
	};
	const step = (by: 1 | -1) => {
		const { tabs } = space;
		toTab(tabs[(tabs.indexOf(tab) + by + tabs.length) % tabs.length]);
	};
	useCommand(NextAgent, () => use(agentFrom(places, address, 1)));
	useCommand(PreviousAgent, () => use(agentFrom(places, address, -1)));
	useCommand(NextNeedsYou, old === undefined ? () => use(agentFrom(places, address, 1, "needs-you")) : undefined);
	useCommand(GoToTab, (nth) => toTab(space.tabs[nth - 1]));
	useCommand(StepTab, (to) => step(to === "next" ? 1 : -1));
	useCommand(GoToSpace, (nth) => toSpace(live.spaces[nth - 1]));
	/** A command on the terminal in use, which does nothing while the person uses the panel. */
	const onInUse = (act: () => void) => () => {
		if (!isFull && !keyboard.usesPanel()) act();
	};
	useCommand(SwitchChat, hasChat ? onInUse(() => switchView(address)) : undefined);
	useCommand(ToggleRail, toggleRail);
	const again = narrow || showsBeside ? undefined : besideOf(lastInner);
	const canShowAgain =
		again !== undefined && ((again.kind === "page" && again.place !== "beside") || hasCoordinator(places, tab));
	useCommand(FoldPage, showsBeside ? () => closePage() : canShowAgain ? () => reopen(again) : undefined);
	useTerminalKeys(activePlace, old?.why, dialogs, {
		go: (direction) => {
			const next = narrow ? undefined : neighbourIn(boxesOf(tree), address, direction, recentNow());
			if (next !== undefined) use(next, covers(next) ? "push" : "replace");
		},
		swap: (direction) => {
			// A small screen shows one view and changes no layout.
			if (narrow) return undefined;
			if (zoomed !== null) return t("swapLarge");
			// Which one was used last does not count here, as in Herdr.
			const other = neighbourIn(boxesOf(tree), address, direction, []);
			if (other === undefined) return undefined;
			// With an old list nothing is swapped, and a notice says so.
			if (old === undefined && covers(other)) uncover();
			// In a stack, it is in front at its new place too.
			if ((groupOf(tree, paneOf(address))?.tabs.length ?? 0) > 1) toFront(paneOf(other));
			change(tab, { kind: "swap", view: address, other });
			return undefined;
		},
		zoom: () => {
			if (!narrow) zoomTo(zoomed === null && groupsOf(tree).length > 1 ? address : null);
			return undefined;
		},
	});
	const team = teamPath({ space: space.id, tab: teamTabOf(terminal.role) });
	useCommand(SwitchPage, () => {
		flushRecent();
		navigate(team);
	});

	// The dialogs of `tenant.hc-start` do every write; without that plugin a menu has only the links to other pages.
	const popup = usePopup();
	const folderPages = useFolderPages();
	const inUse = useMemo(() => {
		const viewGroup = viewActions(activePlace, dialogs.canAsk, folderPages(activePlace.terminal), t);
		const tabGroup = dialogs.canAsk ? tabActions(space, tab, t) : undefined;
		if (viewGroup === undefined && tabGroup === undefined) return EMPTY_ACTION_GROUPS;
		return [viewGroup ?? [], tabGroup ?? []].flat();
	}, [activePlace, space, tab, dialogs.canAsk, folderPages, t]);
	const actionsOf = (one: string) => {
		const at = places.get(one);
		return at && viewActions(at, dialogs.canAsk, folderPages(at.terminal), t);
	};
	useCommand(OpenActions, inUse.length === 0 ? undefined : onInUse(() => popup.onOpenChange(true)));

	const fromRail = (move: () => void) => {
		// The drawer's sheet is an entry of the history: it goes first, then the move is a step from the page.
		if (sheet.isOpen(DRAWER) || sheet.isOpen(RIGHT_DRAWER)) sheet.close();
		move();
	};
	const closed = useStableSet(
		new Set(
			narrow
				? []
				: space.tabs.flatMap((one) =>
						one === tab ? [...rawGrid.closed].filter((view) => !views.includes(paneOf(view))) : closedOf(one),
					),
		),
	);

	const rightFold = useRightRailFold({
		rail: rail === "shown",
		beside: showsBeside && over === undefined,
		artifact: isCovered,
	});
	const halfFrom = isShort ? address : firstShown(tree, address);

	const close = (gone: readonly PaneId[]) => {
		change(tab, { kind: "close", views: [...gone] });
		if (old !== undefined) return;
		const next = nextAfter(tree, gone, address);
		if (next === undefined) keyboard.release();
		else goOnIn(next);
	};
	/** The view that comes to the front of its stack here: the terminal in use stays the newest one. */
	const toFront = (pane: PaneId) => {
		replaceRecent(withFirst([address, pane], recentNow()));
	};
	/** Makes a view large, or with `null` shows all again. */
	const zoomTo = (pane: string | null) => {
		if (hidesViews) uncover();
		setZoomed(pane);
	};
	const onEdit = (edit: PaneEdit) => {
		if (edit.kind === "zoom") {
			zoomTo(edit.pane);
		} else if (edit.kind !== "resize" && edit.kind !== "keep" && edit.pane !== address) toFront(edit.pane);
		const next = changeOf(tree, edit);
		if (next !== undefined) change(tab, next);
	};
	/** Leaves what is beside the terminals for `next`. After an artifact the tab shows what it showed before. */
	const leaveFor = (next: readonly string[]) => {
		const before = lastOpen.current;
		const isHidden = isCovered && before?.tab === tab.id && !before.seen.has(address) && places.has(before.address);
		if (!isHidden) return route.go(route.value ?? address, next);
		replaceRecent(before.recent);
		shownAgain.current = before.address;
		keyboard.release();
		route.go(before.address, next);
	};
	const replaceNotesPiece = (piece: readonly string[]) => {
		if (lastNotesPiece === undefined || samePiece(lastNotesPiece, piece)) return;
		const from = lastNotesPiece;
		setNotesEntries((now) => [
			...now
				.filter((one) => one.kind !== "alias" || !samePiece(one.from, from))
				.map((one) => (samePiece(one.piece, from) ? { ...one, piece } : one)),
			...(from.length === 0 ? [] : [{ kind: "alias" as const, from, piece }]),
		]);
	};
	const toPage = (to: BesidePage, how: "push" | "replace") => {
		if (how === "replace") {
			if (to.app === NotesApp) replaceNotesPiece(to.piece);
			route.replace(route.value ?? address, besideSegments(to));
			return;
		}
		if (to.app === NotesApp) {
			setNotesEntries((now) =>
				now.some((one) => one.kind === "pick" && one.spaceKey === spaceKey && samePiece(one.piece, to.piece))
					? now
					: [...now, { kind: "pick", spaceKey, piece: to.piece }],
			);
		}
		leaveFor(besideSegments(to));
	};
	/** A link in the panel to a live terminal goes to it. The panel stays, unless it covers that terminal. */
	const toLinked = (to: PageAt): boolean => {
		const isWindow = to.app === WindowApp;
		const linked = isWindow ? to.piece.join("/") : viewOfPage(to)?.address;
		if (linked === undefined || !places.has(linked)) return false;
		// One to a chat is for the panel (`besideAt`), so this is one to the terminal's own page.
		if (!isWindow) setView(linked, "terminal");
		use(linked);
		return true;
	};
	const closePage = () => {
		folds.current = isFull;
		leaveFor([]);
		if (isFull) return;
		// The button goes with the focus, and Pi Roam would give that to its main area.
		if (shownAgain.current === undefined || keyboard.isByKeys()) goOnIn(address);
	};
	/** The button in the head of the panel. It folds a page as the key does, and ends an artifact. */
	const onCloseButton = () => {
		closePage();
		if (artifact === undefined) return;
		setPages((now) => now.filter(({ kind }) => kind !== "artifact"));
		setLastInner(EMPTY_PIECE);
	};

	/** Where the page `app` is now, also while it does not show. */
	const pieceNow = (app: string) => (app === NotesApp ? notesPiece : (pageIn(nextPages, app)?.piece ?? EMPTY_PIECE));
	/** Opens again what was folded last, at the same place. */
	const reopen = (last: Beside) => {
		if (last.kind === "artifact") return leaveFor(lastInner);
		if (last.place !== "beside") openedFrom.current = { address, created };
		leaveFor(besideSegments({ ...last, piece: pieceNow(last.app) }));
	};

	// Keep stable callback identities for memoized rails, tabs, pane layout, and beside panels.
	const actions = {
		address,
		created,
		views,
		pieceNow,
		narrow,
		replaceNotesPiece,
		use,
		show,
		stay,
		switchView,
		toTab,
		toSpace,
		moveSpace,
		ask: dialogs.onAsk,
		fromRail,
		toggleRail,
		onEdit,
		close,
		toPage,
		toLinked,
		onCloseButton,
		setView,
	};
	const actionsRef = useRef(actions);
	useLayoutEffect(() => {
		actionsRef.current = actions;
	});

	const onToggleRail = useCallback(() => actionsRef.current.toggleRail(), []);
	const onSearchFromRail = useCallback(() => actionsRef.current.fromRail(() => {}), []);
	const onUseFromRail = useCallback((to: string) => actionsRef.current.fromRail(() => actionsRef.current.use(to)), []);
	const onSpaceFromRail = useCallback(
		(to: Space) => actionsRef.current.fromRail(() => actionsRef.current.toSpace(to)),
		[],
	);
	const onAskFromRail = useCallback((ask: Ask) => actionsRef.current.fromRail(() => actionsRef.current.ask(ask)), []);
	const onMoveSpaceFromRail = useCallback(
		(machine: string | null, spaceId: string, before: string | null) =>
			actionsRef.current.moveSpace(machine, spaceId, before),
		[],
	);
	const onOpeningRight = useCallback(() => {
		const { address: cur, created: curCreated } = actionsRef.current;
		openedFrom.current = { address: cur, created: curCreated };
	}, []);
	const onFullPage = useCallback((app: string, own: string) => {
		const { address: cur, pieceNow: pieceOf, narrow: isNarrow } = actionsRef.current;
		const page = isNarrow ? undefined : besideAt(app, pieceOf(app), "full");
		const target = page ? homePath([...windowRoute.format(cur), ...besideSegments(page)], WindowApp) : own;
		navigate(target);
	}, []);
	const onOpenPane = useCallback((to: string, view: View) => {
		actionsRef.current.setView(to, view);
		actionsRef.current.use(to);
	}, []);
	const onSwitchView = useCallback((one: string) => actionsRef.current.switchView(one), []);
	const onPaneChange = useCallback((edit: PaneEdit) => actionsRef.current.onEdit(edit), []);
	const onPaneClose = useCallback((gone: readonly PaneId[]) => actionsRef.current.close(gone), []);
	const onPaneFocus = useCallback((pane: PaneId, { by }: { readonly by: string }) => {
		if (by === "tab") actionsRef.current.use(pane);
		else actionsRef.current.show(pane, "replace");
	}, []);
	const onShownTab = useCallback(() => {
		// It opens no closed view: a double click for a new name changes no shared layout.
		const { views: openViews, address: cur, stay: stayHere, show: showHere } = actionsRef.current;
		if (openViews.length > 0) stayHere();
		else showHere(cur, "push");
	}, []);
	const onToTab = useCallback((to: Tab) => actionsRef.current.toTab(to), []);
	const onClosePage = useCallback(() => actionsRef.current.onCloseButton(), []);
	const onToPage = useCallback((to: BesidePage, how: "push" | "replace") => actionsRef.current.toPage(to, how), []);
	const onUpdateFoldedPage = useCallback((to: BesidePage, how: "push" | "replace") => {
		setPages((now) => withPage(now, to));
		if (to.app === NotesApp && how === "replace") actionsRef.current.replaceNotesPiece(to.piece);
	}, []);
	const onToLinked = useCallback((to: PageAt) => actionsRef.current.toLinked(to), []);
	const openAllClosed = () => {
		change(tab, { kind: "open", views: [...rawGrid.closed] });
		stay();
	};

	const current = old === undefined;
	const panes = useMemo(
		() =>
			views.map((pane, index): Pane => {
				const term = viewTerminals[index]!;
				return {
					pane,
					title: term.title,
					icon: STATE_ICONS[term.group ?? "shell"],
					// A view in no space has no layout that could keep it closed.
					closable: space.kind === "space",
					content: (
						<PaneView address={pane} created={term.created} key={pane} onOpen={onOpenPane} view={viewOf(pane)} />
					),
					// One that was in front of the stack of the coordinator would go, and with it what the person typed in its chat.
					keepMounted: isCovered && lastOpen.current?.tab === tab.id && lastOpen.current.fronts.has(pane),
				};
			}),
		[views, viewTerminals, space.kind, onOpenPane, viewOf, isCovered, tab.id],
	);

	const renderGroupEnd = useCallback(
		(group: PaneGroupId) => {
			const active = groupsOf(tree).find(({ paneGroup }) => paneGroup === group)?.active;
			const term = viewTerminals.find((one) => one.address === active);
			if (term === undefined) return null;
			return (
				<GroupEnd
					address={term.address}
					canAsk={dialogs.canAsk}
					current={current}
					finalFocus={keyboard.afterMenu}
					folderPages={folderPages}
					hasChat={hasChat}
					onAsk={dialogs.onAsk}
					onSwitchView={onSwitchView}
					space={space}
					tab={tab}
					terminal={term}
					view={viewOf(term.address)}
				/>
			);
		},
		[
			tree,
			viewTerminals,
			dialogs.canAsk,
			dialogs.onAsk,
			current,
			keyboard.afterMenu,
			folderPages,
			hasChat,
			onSwitchView,
			space,
			tab,
			viewOf,
		],
	);

	const railFold = over === undefined ? onToggleRail : undefined;
	const railProps: RailProps = {
		address,
		afterMenu: keyboard.afterMenu,
		closed,
		commandrSpaces,
		current,
		inPanel: keyboard.inPanel,
		looseSpaces,
		machines: live.machines,
		onAsk: dialogs.canAsk ? onAskFromRail : undefined,
		onFold: railFold,
		onMoveSpace: onMoveSpaceFromRail,
		onSearch: onSearchFromRail,
		onSpace: onSpaceFromRail,
		onUse: onUseFromRail,
		places,
		railReady,
		spacesByMachine,
		terminalsByMachine,
		terminalsBySpace,
	};

	if (alone !== undefined) return <OnItsOwn page={alone} />;
	return (
		<div
			className={styles.window}
			data-hc-old={old === undefined ? undefined : ""}
			data-hc-window={address}
			ref={root}
			tabIndex={-1}
		>
			{narrow || (rail === "hidden" && over === undefined) ? null : (
				<LeftRail
					{...railProps}
					element={leftRail}
					keeps={keeps}
					main={main}
					other={rightFold.isOpen && !rightFold.isOver && over === undefined ? rightRail : undefined}
				/>
			)}
			<main className={styles.main} data-two={hasTwo ? "" : undefined} ref={main}>
				<header className={styles.head} data-tenant-page="" data-tenant-pi-dark="" hidden={isFull}>
					{over === undefined ? (
						<IconButton
							aria-label={t("toggleRail")}
							data-hc-rail-toggle=""
							density={narrow ? "default" : "compact"}
							hierarchy="tertiary"
							onClick={onToggleRail}
						>
							{narrow ? <MenuIcon /> : <DockToRightIcon />}
						</IconButton>
					) : null}
					{narrow ? (
						<>
							<StateMark group={terminal.group} />
							<span className={styles.title} data-tenant-title="" title={tooltipOf(terminal)}>
								{terminal.title}
							</span>
							{hasChat ? (
								<ViewSwitcher address={address} onSwitchView={onSwitchView} view={viewOf(address)} />
							) : null}
						</>
					) : (
						<TabStrip
							activeTabId={tab.id}
							canAsk={dialogs.canAsk}
							current={current}
							finalFocus={keyboard.afterMenu}
							onAsk={dialogs.onAsk}
							onShownTab={onShownTab}
							onTab={onToTab}
							space={space}
							tabStates={spaceTabStates}
						/>
					)}
					{narrow ? (
						<RightDrawer
							address={address}
							current={current}
							halfFrom={halfFrom}
							isOpen={sheet.isOpen(RIGHT_DRAWER)}
							narrow={narrow}
							notesPiece={notesPiece}
							onClose={sheet.close}
							onFullPage={onFullPage}
							onOpen={() => sheet.open(RIGHT_DRAWER)}
							onOpening={onOpeningRight}
							onUse={onUseFromRail}
							openPages={pages}
							railReady={railReady}
							space={space}
							team={team}
							terminals={spaceTerminals}
						/>
					) : null}
					{inUse.length === 0 ? null : (
						<ActionsButton
							current={current}
							density={narrow ? "default" : "compact"}
							finalFocus={keyboard.afterMenu}
							groups={inUse}
							hook="in-use"
							icon={MORE_HORIZ_ICON}
							label={t("actions")}
							onAsk={dialogs.onAsk}
							popup={popup}
						/>
					)}
				</header>
				{old === undefined ? null : <OldNotice data-tenant-pi-dark="" old={old} />}
				{refusal === undefined ? null : (
					<Notice.Root data-hc-refused={refusal.why} data-tenant-pi-dark="" role="alert" semantic="negative">
						<Notice.Title>{t("notArranged", refusal)}</Notice.Title>
					</Notice.Root>
				)}
				{dialogs.failed === undefined ? null : (
					<Notice.Root data-hc-dialog-failed="" data-tenant-pi-dark="" role="alert" semantic="negative">
						<Notice.Title>{dialogs.failed}</Notice.Title>
					</Notice.Root>
				)}
				<div className={styles.row}>
					<div className={styles.views} data-tenant-pi-dark="" hidden={isFull} ref={terminals}>
						{keyboard.released ? (
							<div className={styles.noKeyboard} data-tenant-page="">
								<Notice.Root data-hc-no-keyboard="" role="status" semantic="information">
									<Notice.Title>{t("noKeyboard")}</Notice.Title>
								</Notice.Root>
							</div>
						) : null}
						{narrow ? (
							<PaneView
								address={address}
								created={terminal.created}
								key={address}
								onOpen={onOpenPane}
								view={viewOf(address)}
							/>
						) : views.length === 0 ? (
							<AllClosed onOpen={openAllClosed} />
						) : (
							<MemoPaneLayout
								focused={keyboard.released ? undefined : paneOf(address)}
								groupEnd={renderGroupEnd}
								key={tab.id}
								onChange={onPaneChange}
								onClose={onPaneClose}
								onFocus={onPaneFocus}
								panes={panes}
								tree={tree}
							/>
						)}
					</div>
					{pages.map((page) => {
						const key = panelOf(page);
						const isIn = panel === key;
						return (
							<BesidePanel
								inPanel={keyboard.inPanel}
								key={key}
								onClose={onClosePage}
								onLink={onToLinked}
								// A folded page can still go to another piece of its own by itself. The address is not about it.
								onPage={isIn ? onToPage : onUpdateFoldedPage}
								page={page}
								place={isIn && over !== undefined ? over : "beside"}
								shown={isIn && showsBeside}
								terminals={terminals}
								used={isIn && showsBeside && keyboard.usesPage}
							/>
						);
					})}
				</div>
			</main>
			{narrow ? null : (
				<RightRail
					address={address}
					away={over !== undefined}
					current={current}
					element={rightRail}
					fold={rightFold}
					halfFrom={halfFrom}
					keeps={keeps}
					main={main}
					narrow={narrow}
					notesPiece={notesPiece}
					onFullPage={onFullPage}
					onOpening={onOpeningRight}
					onUse={onUseFromRail}
					openPages={pages}
					other={leftRail}
					railReady={railReady}
					space={space}
					team={team}
					terminals={spaceTerminals}
				/>
			)}
			{dialogs.shown}
			<PaneMenu
				actionsOf={actionsOf}
				current={current}
				finalFocus={keyboard.afterMenu}
				onAsk={dialogs.onAsk}
				root={root}
			/>
			{narrow ? (
				<Drawer.Root
					onOpenChange={(open) => (open ? undefined : sheet.close())}
					open={sheet.isOpen(DRAWER)}
					swipeDirection="left"
				>
					<Drawer.Portal>
						<Drawer.Backdrop />
						<Drawer.Viewport>
							<Drawer.Popup className={styles.drawer} data-hc-drawer="" data-tenant-pi-dark="">
								<Drawer.Title className={styles.drawerTitle}>{t("spaces")}</Drawer.Title>
								<Rail {...railProps} />
							</Drawer.Popup>
						</Drawer.Viewport>
					</Drawer.Portal>
				</Drawer.Root>
			) : null}
		</div>
	);
}

/** The left rail of a wide page, and the divider after it. */
const LeftRail = memo(function LeftRail({
	element,
	other,
	main,
	keeps,
	...rail
}: RailProps & {
	readonly element: RefObject<HTMLElement | null>;
	/** The right rail, while it stands beside the content. */
	readonly other: RefObject<HTMLElement | null> | undefined;
	/** What is beside the rail, and what it keeps, in rem. */
	readonly main: RefObject<HTMLElement | null>;
	readonly keeps: number;
}) {
	const { t } = useMessages(messages);
	const width = usePanelWidth(element, RailWidth, { at: "start", giver: main, keeps, other, ...RAIL });
	return (
		<>
			<aside
				className={styles.side}
				data-tenant-pi-dark=""
				ref={element}
				style={width.width === undefined ? undefined : ({ "--side-width": `${width.width}px` } as CSSProperties)}
			>
				<Rail {...rail} />
			</aside>
			<Divider hidden={false} label={t("railWidth")} of="rail" width={width} />
		</>
	);
});

const ViewSwitcher = memo(function ViewSwitcher({
	address,
	view,
	onSwitchView,
}: {
	readonly address: string;
	readonly view: View;
	readonly onSwitchView: (address: string) => void;
}) {
	const { t } = useMessages(messages);
	const label = t(view === "chat" ? "asTerminal" : "asChat");
	return (
		<IconButton
			aria-label={label}
			data-hc-switch={address}
			density="compact"
			hierarchy="tertiary"
			onClick={() => onSwitchView(address)}
			title={label}
		>
			{view === "chat" ? <TerminalIcon /> : <ChatBubbleIcon />}
		</IconButton>
	);
});

const GroupEnd = memo(function GroupEnd({
	address,
	terminal,
	space,
	tab,
	hasChat,
	view,
	canAsk,
	current,
	folderPages,
	onSwitchView,
	onAsk,
	finalFocus,
}: {
	readonly address: string;
	readonly terminal: Terminal;
	readonly space: Space;
	readonly tab: Tab;
	readonly hasChat: boolean;
	readonly view: View;
	readonly canAsk: boolean;
	readonly current: boolean;
	readonly folderPages: (terminal: Terminal) => readonly FolderPage[];
	readonly onSwitchView: (address: string) => void;
	readonly onAsk: (ask: Ask) => void;
	readonly finalFocus: () => HTMLElement | boolean;
}) {
	const { t } = useMessages(messages);
	const groups = useMemo(() => {
		const group = viewActions({ terminal, space, tab }, canAsk, folderPages(terminal), t);
		return group === undefined ? EMPTY_ACTION_GROUPS : [group];
	}, [terminal, space, tab, canAsk, folderPages, t]);
	return (
		<>
			{hasChat ? <ViewSwitcher address={address} onSwitchView={onSwitchView} view={view} /> : null}
			{groups.length === 0 ? null : (
				<ActionsButton
					current={current}
					finalFocus={finalFocus}
					groups={groups}
					hook={address}
					icon={ARROW_DOWN_ICON}
					label={t("actionsFor", terminal.title)}
					onAsk={onAsk}
				/>
			)}
		</>
	);
});

/**
 * Whether secondary rail holds and plugin blocks may start: waits until a mounted terminal leaves "connecting" (or
 * starts immediately when no terminal pane is mounted, with a timeout fallback).
 */
function useRailReady(root: RefObject<HTMLElement | null>, enabled: boolean): boolean {
	const [ready, setReady] = useState(false);
	useEffect(() => {
		if (ready || !enabled) return;
		const element = root.current;
		if (element === null) return;
		const isReady = (): boolean => {
			if (element.querySelector('[data-hc-terminal-state]:not([data-hc-terminal-state="connecting"])') !== null)
				return true;
			// No terminal pane mounted (e.g., chat view, all views closed, or `hc-terminal` plugin absent): start at once.
			return element.querySelector('[data-hc-pane][data-hc-view="terminal"]') === null;
		};
		if (isReady()) {
			setReady(true);
			return;
		}
		const observer = new MutationObserver(() => {
			if (!isReady()) return;
			observer.disconnect();
			clearTimeout(timer);
			setReady(true);
		});
		observer.observe(element, {
			subtree: true,
			childList: true,
			attributes: true,
			attributeFilter: ["data-hc-terminal-state", "data-hc-view"],
		});
		const timer = setTimeout(() => {
			observer.disconnect();
			setReady(true);
		}, RAIL_FALLBACK_MS);
		return () => {
			observer.disconnect();
			clearTimeout(timer);
		};
	}, [root, ready, enabled]);
	return ready;
}

/** Whether `element` sits outside an overflowing horizontal scroll ancestor and actually needs `scrollIntoView`. */
function needsHorizontalScroll(element: Element): boolean {
	let parent = element.parentElement;
	while (parent !== null && parent !== document.body && parent !== document.documentElement) {
		if (parent.scrollWidth > parent.clientWidth) {
			const box = element.getBoundingClientRect();
			const host = parent.getBoundingClientRect();
			if (box.left < host.left || box.right > host.right) return true;
		}
		parent = parent.parentElement;
	}
	return false;
}

/** `list` with `first` before the others; `list` itself when they are first already. */
function withFirst(first: readonly string[], list: readonly string[]): readonly string[] {
	if (first.every((one, at) => list[at] === one)) return list;
	return [...first, ...list.filter((one) => !first.includes(one))].slice(0, REMEMBERED);
}

/** What identifies the active project context for Notes: the space id, or the terminal itself when in no space. */
function spaceKeyOf(space: Space, address: string): string {
	return space.kind === "loose" ? address : space.id;
}

/** Whether two route pieces hold the same segments in order. */
function samePiece(a: readonly string[], b: readonly string[]): boolean {
	return a === b || (a.length === b.length && a.every((one, index) => one === b[index]));
}

/** The view that stays when a page takes the right half: the one in use when it is in the first column, else its first. */
function firstShown(tree: PaneNode, address: string): string {
	const first = zoomedGroup(tree) === undefined ? columnOf(tree, undefined) : undefined;
	if (first === undefined || first.has(address)) return address;
	return boxesOf(tree).find((box) => first.has(box.address))?.address ?? address;
}

/** The whole title of a terminal, and its address, which shows nowhere in its view. */
function tooltipOf({ title, address }: Terminal): string {
	return `${title} · ${address}`;
}

/**
 * The tabs of the space, as Herdr names them (`layout.ts` names those without a name), and the button for a new one. A
 * double click on a tab renames it.
 */
const TabStrip = memo(function TabStrip({
	current,
	space,
	activeTabId,
	tabStates,
	canAsk,
	onAsk,
	finalFocus,
	onShownTab,
	onTab,
}: {
	/** Whether what shows is the state now: else nothing can be asked for. */
	readonly current: boolean;
	readonly space: Space;
	readonly activeTabId: string;
	readonly tabStates: readonly (Group | null)[];
	readonly canAsk: boolean;
	readonly onAsk: (ask: Ask) => void;
	readonly finalFocus: () => HTMLElement | boolean;
	/** The person pressed the tab that shows already. */
	readonly onShownTab: () => void;
	readonly onTab: (tab: Tab) => void;
}) {
	const { t } = useMessages(messages);
	const canEdit = canAsk && space.kind === "space";
	const onValueChange = useCallback(
		(id: unknown) => {
			const to = space.tabs.find((one) => one.id === id);
			if (to !== undefined) onTab(to);
		},
		[space.tabs, onTab],
	);
	return (
		<div className={styles.strip}>
			<Tabs.Root className={styles.tabs} onValueChange={onValueChange} value={activeTabId}>
				<Tabs.List aria-label={t("tabs")} data-tenant-tabs="">
					{space.tabs.map((one, index) => (
						<TabItem
							canAsk={canEdit}
							current={current}
							finalFocus={finalFocus}
							isActive={one.id === activeTabId}
							key={one.id}
							onAsk={onAsk}
							onShownTab={onShownTab}
							onTab={onTab}
							space={space}
							state={tabStates[index] ?? null}
							tab={one}
						/>
					))}
					<Tabs.Indicator className={styles.indicator} />
				</Tabs.List>
			</Tabs.Root>
			{canEdit ? (
				<IconButton
					aria-label={t("newTab", space.name)}
					data-hc-new-tab=""
					density="compact"
					disabled={!current}
					hierarchy="tertiary"
					onClick={() => onAsk({ kind: "new-tab", space: space.id })}
					title={t("newTab", space.name)}
				>
					<AddIcon />
				</IconButton>
			) : null}
		</div>
	);
});

const TabItem = memo(function TabItem({
	space,
	tab,
	isActive,
	state,
	current,
	canAsk,
	onAsk,
	finalFocus,
	onShownTab,
	onTab,
}: {
	readonly space: Space;
	readonly tab: Tab;
	readonly isActive: boolean;
	readonly state: Group | null;
	readonly current: boolean;
	readonly canAsk: boolean;
	readonly onAsk: (ask: Ask) => void;
	readonly finalFocus: () => HTMLElement | boolean;
	readonly onShownTab: () => void;
	readonly onTab: (tab: Tab) => void;
}) {
	const { t } = useMessages(messages);
	const group = useMemo(() => (canAsk ? tabActions(space, tab, t) : undefined), [canAsk, space, tab, t]);
	// Primary mouse press switches immediately on `pointerdown` without taking focus; touch and keyboard stay on
	// `click` (Base UI `Tabs.Root` calls `onValueChange` for inactive tabs on click, and `onClick` handles active ones).
	const press = usePress(
		() => (isActive ? onShownTab() : onTab(tab)),
		() => {
			if (isActive) onShownTab();
		},
	);
	const shown = (
		<Tabs.Tab
			data-hc-tab={tab.id}
			onClick={press.onClick}
			onDoubleClick={() => {
				if (current && canAsk) onAsk({ kind: "rename-tab", tab: tab.id, name: tab.name });
			}}
			onKeyDown={(event) => {
				// The Enter that closed a view with its button can still be held when the focus comes here.
				if (event.repeat && event.key === "Enter") event.preventDefault();
			}}
			onMouseDown={press.onMouseDown}
			onPointerDown={press.onPointerDown}
			value={tab.id}
		>
			<span className={styles.tabLabel}>
				<StateMark group={state} />
				{tab.name}
			</span>
		</Tabs.Tab>
	);
	return group === undefined ? (
		shown
	) : (
		<TabActions current={current} finalFocus={finalFocus} group={group} onAsk={onAsk}>
			{shown}
		</TabActions>
	);
});

function AllClosed({ onOpen }: { readonly onOpen: () => void }) {
	const { t } = useMessages(messages);
	return (
		<EmptyState.Root className={styles.empty} data-hc-all-closed="" data-tenant-empty="" data-tenant-page="">
			<EmptyState.Body>
				<EmptyState.Copy>
					<EmptyState.Title level={2}>{t("allClosed")}</EmptyState.Title>
					<EmptyState.Description>{t("allClosedWhat")}</EmptyState.Description>
				</EmptyState.Copy>
				<EmptyState.Actions>
					<Button hierarchy="secondary" onClick={onOpen}>
						{t("openAll")}
					</Button>
				</EmptyState.Actions>
			</EmptyState.Body>
		</EmptyState.Root>
	);
}

/**
 * The terminal in use: the one that the address asks for; else, when it ended or none was asked for, one of the same
 * tab, then of the same space, then the one used last, the first that needs the person, the first agent, the first.
 */
function usedIn(
	places: Places,
	live: Live,
	asked: string | undefined,
	before: { readonly space: string; readonly tab: string } | undefined,
	recent: readonly string[],
): string {
	if (asked !== undefined && places.has(asked)) return asked;
	const space = live.spaces.find(({ id }) => id === before?.space);
	const tab = space?.tabs.find(({ id }) => id === before?.tab);
	return (
		(tab && firstIn([tab], recent)) ??
		(space && firstIn(space.tabs, recent)) ??
		recent.find((address) => places.has(address)) ??
		agentFrom(places, undefined, 1, "needs-you") ??
		agentFrom(places, undefined, 1) ??
		[...places.keys()][0]!
	);
}
