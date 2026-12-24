// The rail beside the views of one tab. The address of the page names the terminal in use, and with it the tab and the
// space. The splits are Pi Roam's own pane layout, and what the person changes in them goes into the shared layout of hc
// (`arranging.ts`). On a phone one view shows, the rail is a drawer, and nothing there changes the layout.

import { Button, Drawer, EmptyState, IconButton, Notice, Tabs } from "@earendil-works/elanor-react";
import {
	AddIcon,
	ChatBubbleIcon,
	DockToRightIcon,
	KeyboardArrowDownIcon,
	MenuIcon,
	MoreHorizIcon,
	navigate,
	TerminalIcon,
	useCommand,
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
	type PaneId,
	PaneLayout,
	panesOf,
	zoomedGroup,
} from "@earendil-works/pi-roam/v1/web/layout";
import { type ReactElement, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ActionsButton, TabActions, tabActions, viewActions } from "./actions-menu.tsx";
import { NONE, useArranging } from "./arranging.ts";
import {
	type Beside,
	type BesidePage,
	besideOf,
	besideSegments,
	coordinatorFor,
	coordinatorFrom,
	hasCoordinator,
	OnItsOwn,
} from "./beside.ts";
import { BesidePanel } from "./beside-panel.tsx";
import {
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
import { addressesOf, boxesOf, changeOf, closedOf, gridOf, nextAfter, paneOf } from "./grid.ts";
import { type HeldWindow, KeyboardHeld, RailHidden, REMEMBERED, Recent, teamPath, WindowApp, Zoomed } from "./hold.ts";
import { messages } from "./messages.ts";
import { neighbourIn } from "./neighbours.ts";
import type { Live, Space, Tab, Terminal } from "./own.ts";
import { useFolderPages } from "./pages.ts";
import { type PageAt, PaneView, useViews, viewOfPage } from "./pane-view.tsx";
import { agentFrom, firstIn, type Places, placesOf, worstOf } from "./places.ts";
import { Rail } from "./rail.tsx";
import { RightDrawer, RightRail } from "./right-rail.tsx";
import { useRightRailFold } from "./right-rail-fold.ts";
import type { Ask } from "./start-dialog.ts";
import { STATE_ICONS, StateMark } from "./state-mark.tsx";
import { teamTabOf } from "./team.ts";
import { useTerminalKeys } from "./terminal-keys.ts";

/**
 * How long an address without a live terminal waits: one that was just started comes a moment later, and a machine that
 * was away for a moment is seen again only when the server reads the machines anew, each 2.5 s.
 */
const UNKNOWN_MS = 10_000;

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

/**
 * The window with at least one terminal. `old`: why what it shows is not the state now. `allEnded`: hc has no terminal any
 * more, and the ended ones show only for the page beside them.
 */
export function Desk({
	allEnded,
	held,
	live,
	old,
	route,
}: {
	readonly allEnded: boolean;
	readonly held: HeldWindow;
	readonly live: Live;
	readonly old: string | undefined;
	readonly route: ViewRoute<string | undefined>;
}) {
	const { t } = useMessages(messages);
	const narrow = useNarrowViewport();
	const sheet = useSheet();
	const root = useRef<HTMLDivElement>(null);
	const [recent, setRecent] = usePageSlot(Recent);
	const [rail, setRail] = usePageSlot(RailHidden);
	const places = useMemo(() => placesOf(live), [live]);
	const [before, setBefore] = useState<{ readonly space: string; readonly tab: string }>();
	const { inner } = route;
	const beside = useMemo(() => besideOf(inner), [inner]);
	const artifact = beside?.kind === "artifact" ? beside.slug : undefined;
	const panel = artifact === undefined ? beside?.app : `artifact ${artifact}`;
	/** The panel that is there. On a small screen it is hidden: the person can have written in its page. */
	const [mounted, setMounted] = useState<string>();
	const toMount = narrow && panel !== mounted ? undefined : panel;
	if (toMount !== mounted) setMounted(toMount);
	const near = usedIn(places, live, route.value, before, recent);
	/** Whether the address names the terminal. For an artifact it must be live: a shared link can be older than that. */
	const isNamed = route.value !== undefined && (artifact === undefined || places.has(route.value));
	/** Where a link leads that names a page beside the coordinator, and no terminal. */
	const besideAt =
		beside === undefined || isNamed
			? near
			: (artifact === undefined ? coordinatorFrom : coordinatorFor)(places, live, near);
	/** The page that a link asked for, once it has its place here: a change of the state takes it to no other address. */
	const [placed, setPlaced] = useState<Beside>();
	/** That page, when there is no place for it here as the link arrives: it shows on its own. */
	const isPlaced = beside === placed || (placed?.kind === "artifact" && placed.slug === artifact);
	// An artifact is what a link is about, also one that names a terminal: it shows in each case.
	const asksPlace = route.value === undefined || artifact !== undefined;
	const alone = asksPlace && !isPlaced && (narrow || besideAt === undefined) ? beside : undefined;
	const toPlace = !asksPlace || alone !== undefined ? undefined : isPlaced ? placed : beside;
	if (toPlace !== placed) setPlaced(toPlace);
	const address = besideAt ?? near;
	const { space, tab } = places.get(address)!;
	const showsBeside = beside !== undefined && !narrow && hasCoordinator(places, tab);
	/**
	 * An artifact has the place of all views but the one in use. That one is made large, only on this page and without a
	 * change of the layout or of what the person made large: the others stay mounted.
	 */
	const isCovered = showsBeside && artifact !== undefined;
	const [zoomed, setZoomed] = usePageSlot(Zoomed, tab.id);
	const { sentOf, change, refusal } = useArranging(held, old !== undefined);
	// A terminal that came or ended since the change went out shows at once: then the layout of now counts.
	const sent = sentOf(tab);
	const inSent = addressesOf(sent.tab);
	const now = inSent.includes(address) && inSent.every((one) => places.has(one)) ? sent : { tab, changes: NONE };
	const grid = useMemo(
		() => gridOf(now.tab, now.changes, { address, recent, zoomed: isCovered ? address : zoomed }),
		[now.tab, now.changes, address, recent, zoomed, isCovered],
	);
	const { tree } = grid;
	const views = panesOf(tree);
	const { hasChat, viewOf, setView } = useViews();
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
		lastOpen.current = { tab: tab.id, address, recent, fronts, seen: large ? frontsOf([large]) : fronts };
	}, [isCovered, tree, tab.id, address, recent]);

	/** Goes to a terminal without a change of the keyboard: `push` is a step of the history. */
	const show = (to: string, how: "push" | "replace") => {
		if (!places.has(to) || to === route.value) return;
		if (how === "push") route.go(to, inner);
		else route.replace(to, inner);
	};
	/** Where the person went and has not arrived yet. */
	const goal = useRef<string>(undefined);
	/** The terminal that shows again after an artifact: nobody chose it to type in it. */
	const shownAgain = useRef<string>(undefined);
	const [keyboardHeld, setKeyboardHeld] = usePageSlot(KeyboardHeld);
	const dialogs = useKeyboardAndDialogs(root, keyboardHeld !== "no", {
		onUsed: (to) => {
			// Also in the pane that has the keyboard: it ends the wait for the terminal that the address names.
			if (to !== route.value) show(to, "replace");
		},
		// The person types on for a terminal that is gone: the one that the address names shows when it comes, no more.
		onStray: () => {
			goal.current = undefined;
		},
		onClosed: () => setKeyboardHeld((now) => (now === "dialog" ? "released" : now)),
		// It gets the keyboard when it comes, unless the person types before.
		onStarted: (to) => route.go(to, inner),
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
		setKeyboardHeld((now) => (asking ? "dialog" : hasIt ? "no" : now === "dialog" ? now : "released"));
	}, [asking, released, isApart, isOutside, setKeyboardHeld]);
	// The person goes to another page: to come back is a move again. A change of a plugin leaves the address as it is.
	useLayoutEffect(
		() => () => {
			if (new URLSearchParams(location.search).get("app") === WindowApp) return;
			setKeyboardHeld((now) => (now === "released" ? "no" : now));
		},
		[setKeyboardHeld],
	);
	const use = (to: string | undefined, how: "push" | "replace" = "push") => {
		if (to === undefined || !places.has(to)) return;
		const place = places.get(to)!;
		// Here the person opens a closed view for every screen. A small page shows each terminal anyway, and opens none.
		if (!narrow && old === undefined && closedOf(place.tab).includes(to))
			change(place.tab, { kind: "open", views: [to] });
		show(to, how);
		keyboard.take(to);
	};
	/** Chooses the terminal that shows now, also when the address still waits for another one. */
	const stay = () => {
		if (route.value !== address) route.replace(address, inner);
		keyboard.take(address);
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
		else if (!released) keyboard.take(address);
	};
	const switchView = (one: string) => {
		setView(one, viewOf(one) === "chat" ? "terminal" : "chat");
		use(one, "replace");
	};
	const toTab = (to: Tab | undefined) => {
		if (to !== undefined) use(firstIn([to], recent));
	};
	const toSpace = (to: Space | undefined) => {
		if (to !== undefined) use(firstIn(to.tabs, recent));
	};

	useEffect(() => {
		setRecent((now) =>
			now[0] === address ? now : [address, ...now.filter((one) => one !== address)].slice(0, REMEMBERED),
		);
		setBefore({ space: space.id, tab: tab.id });
	}, [address, space.id, tab.id, setRecent]);

	// The tab over each view names the terminal that takes the text. Pi Roam scrolls to a tab only from its own menu.
	// To the start: in a narrow split a tab is wider than its band, and its name is at its start.
	// biome-ignore lint/correctness/useExhaustiveDependencies: what the elements that it looks for depend on.
	useEffect(() => {
		for (const shownTab of root.current?.querySelectorAll(SHOWN_TABS) ?? [])
			shownTab.scrollIntoView({ block: "nearest", inline: "start" });
	}, [tree, tab.id, narrow]);

	// Pi Roam's pane layout has no place for a tooltip on a tab.
	// biome-ignore lint/correctness/useExhaustiveDependencies: what the elements that it looks for depend on.
	useEffect(() => {
		for (const shownTab of root.current?.querySelectorAll<HTMLElement>("[data-pane-tab]") ?? []) {
			const place = places.get(shownTab.dataset.paneTab!);
			if (place !== undefined) shownTab.title = tooltipOf(place.terminal);
		}
	}, [tree, places, narrow]);

	// The terminal in use changes by the person's move (the start of the page, Back, a link) or by the page, when the one
	// that the address names is not there. Only a move takes the keyboard along. A terminal that comes later than the move
	// gets it only when no pane has it then and no key was pressed for none: the person may be typing. A closed view shows
	// while it is in use, but not when all of a tab are closed: then no terminal shows that could have the keyboard. A
	// start of the window by a change of a plugin is no move while no terminal had it (`KeyboardHeld`).
	const { value: asked, replace } = route;
	const isAlone = alone !== undefined;
	const latest = useRef({ keyboard, keyboardHeld, views, narrow });
	useEffect(() => {
		latest.current = { keyboard, keyboardHeld, views, narrow };
	});
	// Before any other effect: a new terminal that shows first in this very render must find the move, not undo it.
	const { wentTo } = keyboard;
	useLayoutEffect(() => wentTo(asked), [asked, wentTo]);
	const last = useRef<{
		readonly asked: string | undefined;
		readonly address: string;
		readonly artifact: string | undefined;
	}>(undefined);
	useEffect(() => {
		const before = last.current;
		last.current = { asked, address, artifact };
		const moved = before === undefined || before.asked !== asked;
		// To open or to close an artifact chooses no terminal: the one that had the keyboard keeps it while it stays in use.
		const opens = artifact !== undefined && before?.artifact !== artifact;
		const isAgain = shownAgain.current === address;
		shownAgain.current = undefined;
		if (opens || isAgain) {
			goal.current = undefined;
			if (before?.address !== address) latest.current.keyboard.release();
			return;
		}
		// Mounted anew while no terminal had the keyboard: whether a key was pressed since is not known, so none waits.
		if (moved)
			goal.current = before === undefined && latest.current.keyboardHeld !== "no" ? undefined : (asked ?? address);
		const arrived = goal.current === address;
		if (arrived) goal.current = undefined;
		const { keyboard, keyboardHeld, views, narrow } = latest.current;
		if (before?.address === address) {
			// A link that names no terminal and leads to where the person is: the link has the focus now.
			if (moved && asked === undefined && !keyboard.released) keyboard.take(address);
			return;
		}
		if (!arrived || (views.length === 0 && !narrow) || (before === undefined && keyboardHeld !== "no"))
			keyboard.release();
		else if (moved) keyboard.take(address);
		else keyboard.offer(address);
	}, [asked, address, artifact]);
	// An ended terminal takes no keyboard, whatever gave it one. After the effect above, which can give it in this render.
	useEffect(() => {
		if (allEnded && !released) release();
	}, [allEnded, released, release]);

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
		if (!keyboard.usesPanel()) act();
	};
	useCommand(SwitchChat, hasChat ? onInUse(() => switchView(address)) : undefined);
	useCommand(ToggleRail, toggleRail);
	useTerminalKeys(places.get(address), old, dialogs, {
		go: (direction) => {
			if (!narrow) use(neighbourIn(boxesOf(tree), address, direction, recent), "replace");
		},
		swap: (direction) => {
			// A small screen shows one view and changes no layout.
			if (narrow) return undefined;
			if (isCovered) return t("viewsCovered");
			if (zoomedGroup(tree) !== undefined) return t("swapLarge");
			// Which one was used last does not count here, as in Herdr.
			const other = neighbourIn(boxesOf(tree), address, direction, []);
			if (other === undefined) return undefined;
			// In a stack, it is in front at its new place too.
			if ((groupOf(tree, paneOf(address))?.tabs.length ?? 0) > 1) toFront(paneOf(other));
			change(tab, { kind: "swap", view: address, other });
			return undefined;
		},
		zoom: () => {
			if (isCovered) return t("viewsCovered");
			if (!narrow) setZoomed(zoomedGroup(tree) === undefined && groupsOf(tree).length > 1 ? address : null);
			return undefined;
		},
	});
	const team = teamPath({ space: space.id, tab: teamTabOf(places.get(address)!.terminal.role) });
	useCommand(SwitchPage, () => navigate(team));

	// The dialogs of `tenant.hc-start` do every write; without that plugin a menu has only the links to other pages.
	const popup = usePopup();
	const folderPages = useFolderPages();
	const ofView = (one: string) => {
		const place = places.get(one)!;
		return viewActions(place, dialogs.canAsk, folderPages(place.terminal), t);
	};
	const ofTab = (one: Tab) => (dialogs.canAsk ? tabActions(space, one, t) : undefined);
	const inUse = [ofView(address) ?? [], ofTab(tab) ?? []].flat();
	useCommand(OpenActions, inUse.length === 0 ? undefined : onInUse(() => popup.onOpenChange(true)));
	const menu = {
		current: old === undefined,
		onAsk: dialogs.onAsk,
		finalFocus: keyboard.afterMenu,
	};

	const fromRail = (move: () => void) => () => {
		// The drawer's sheet is an entry of the history: it goes first, then the move is a step from the page.
		if (sheet.isOpen(DRAWER) || sheet.isOpen(RIGHT_DRAWER)) sheet.close();
		move();
	};
	const closed = new Set(
		narrow
			? []
			: space.tabs.flatMap((one) =>
					one === tab ? [...grid.closed].filter((view) => !views.includes(paneOf(view))) : closedOf(one),
				),
	);
	const theRail = (
		<Rail
			address={address}
			closed={closed}
			current={old === undefined}
			inPanel={keyboard.inPanel}
			live={live}
			onFold={toggleRail}
			onSearch={fromRail(() => {})}
			onSpace={(to) => fromRail(() => toSpace(to))()}
			onUse={(to) => fromRail(() => use(to))()}
			places={places}
		/>
	);
	const rightFold = useRightRailFold({ rail: rail === "shown", beside: showsBeside, artifact: isCovered });
	const inRight = {
		address,
		current: old === undefined,
		live,
		onUse: (to: string) => fromRail(() => use(to))(),
		space,
		team,
	};
	const viewShown = (one: string) => (
		<PaneView
			address={one}
			key={one}
			onOpen={(to, view) => {
				setView(to, view);
				use(to);
			}}
			view={viewOf(one)}
		/>
	);
	const switcher = (one: string) =>
		hasChat ? (
			<IconButton
				aria-label={t(viewOf(one) === "chat" ? "asTerminal" : "asChat")}
				data-hc-switch={one}
				density="compact"
				hierarchy="tertiary"
				onClick={() => switchView(one)}
				title={t(viewOf(one) === "chat" ? "asTerminal" : "asChat")}
			>
				{viewOf(one) === "chat" ? <TerminalIcon /> : <ChatBubbleIcon />}
			</IconButton>
		) : null;
	const actions = (one: string) => {
		const group = ofView(one);
		return group === undefined ? null : (
			<ActionsButton
				{...menu}
				groups={[group]}
				hook={one}
				icon={<KeyboardArrowDownIcon />}
				label={t("actionsFor", places.get(one)!.terminal.title)}
			/>
		);
	};
	const panes = views.map(
		(pane): Pane => ({
			pane,
			title: places.get(pane)!.terminal.title,
			icon: STATE_ICONS[places.get(pane)!.terminal.group ?? "shell"],
			// A view in no space has no layout that could keep it closed.
			closable: space.kind === "space",
			content: viewShown(pane),
			// One that was in front of the stack of the coordinator would go, and with it what the person typed in its chat.
			keepMounted: isCovered && lastOpen.current?.tab === tab.id && lastOpen.current.fronts.has(pane),
		}),
	);
	const close = (gone: readonly PaneId[]) => {
		change(tab, { kind: "close", views: [...gone] });
		if (old !== undefined) return;
		const next = nextAfter(tree, gone, address);
		if (next === undefined) keyboard.release();
		else goOnIn(next);
	};
	/** The view that comes to the front of its stack here: the terminal in use stays the newest one. */
	const toFront = (pane: PaneId) =>
		setRecent((now) => [address, pane, ...now.filter((one) => one !== address && one !== pane)].slice(0, REMEMBERED));
	const onEdit = (edit: PaneEdit) => {
		if (edit.kind === "zoom") {
			if (!isCovered) setZoomed(edit.pane);
		} else if (edit.kind !== "resize" && edit.kind !== "keep" && edit.pane !== address) toFront(edit.pane);
		const next = changeOf(tree, edit);
		if (next !== undefined) change(tab, next);
	};
	/** Leaves what is beside the terminals for `next`. After an artifact the tab shows what it showed before. */
	const leaveFor = (next: readonly string[]) => {
		const before = lastOpen.current;
		const isHidden = isCovered && before?.tab === tab.id && !before.seen.has(address) && places.has(before.address);
		if (!isHidden) return route.go(route.value ?? address, next);
		setRecent(before.recent);
		shownAgain.current = before.address;
		keyboard.release();
		route.go(before.address, next);
	};
	const toPage = (to: BesidePage, how: "push" | "replace") => {
		if (how === "push") leaveFor(besideSegments(to));
		else route.replace(route.value ?? address, besideSegments(to));
	};
	/** A link in the panel to a live terminal goes to it, and the panel stays. */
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
		leaveFor([]);
		// The button goes with the focus, and Pi Roam would give that to its main area.
		if (shownAgain.current === undefined || keyboard.isByKeys()) goOnIn(address);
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
			{narrow || rail === "hidden" ? null : <aside className={styles.side}>{theRail}</aside>}
			<main className={styles.main}>
				<header className={styles.head}>
					<IconButton
						aria-label={t("toggleRail")}
						data-hc-rail-toggle=""
						density={narrow ? "default" : "compact"}
						hierarchy="tertiary"
						onClick={toggleRail}
					>
						{narrow ? <MenuIcon /> : <DockToRightIcon />}
					</IconButton>
					{narrow ? (
						<>
							<StateMark group={places.get(address)!.terminal.group} />
							<span className={styles.title} title={tooltipOf(places.get(address)!.terminal)}>
								{places.get(address)!.terminal.title}
							</span>
							{switcher(address)}
						</>
					) : (
						<TabStrip
							current={old === undefined}
							onAsk={dialogs.canAsk && space.kind === "space" ? dialogs.onAsk : undefined}
							onShownTab={() => {
								// It opens no closed view: a double click for a new name changes no shared layout.
								if (views.length > 0) stay();
							}}
							onTab={toTab}
							places={places}
							space={space}
							tab={tab}
							withMenu={(one, shown) => {
								const group = ofTab(one);
								return group === undefined ? (
									shown
								) : (
									<TabActions {...menu} group={group} key={one.id}>
										{shown}
									</TabActions>
								);
							}}
						/>
					)}
					{narrow ? (
						<RightDrawer
							{...inRight}
							isOpen={sheet.isOpen(RIGHT_DRAWER)}
							onClose={sheet.close}
							onOpen={() => sheet.open(RIGHT_DRAWER)}
						/>
					) : null}
					{inUse.length === 0 ? null : (
						<ActionsButton
							{...menu}
							density={narrow ? "default" : "compact"}
							groups={inUse}
							hook="in-use"
							icon={<MoreHorizIcon />}
							label={t("actions")}
							popup={popup}
						/>
					)}
				</header>
				{old === undefined ? null : (
					<Notice.Root data-hc-window-notice="" role="status" semantic="warning">
						<Notice.Title>{old}</Notice.Title>
					</Notice.Root>
				)}
				{refusal === undefined ? null : (
					<Notice.Root data-hc-refused={refusal.why} role="alert" semantic="negative">
						<Notice.Title>{t("notArranged", refusal)}</Notice.Title>
					</Notice.Root>
				)}
				{dialogs.failed === undefined ? null : (
					<Notice.Root data-hc-dialog-failed="" role="alert" semantic="negative">
						<Notice.Title>{dialogs.failed}</Notice.Title>
					</Notice.Root>
				)}
				<div className={styles.row}>
					<div className={styles.views}>
						{keyboard.released ? (
							<div className={styles.noKeyboard}>
								<Notice.Root data-hc-no-keyboard="" role="status" semantic="information">
									<Notice.Title>{t("noKeyboard")}</Notice.Title>
								</Notice.Root>
							</div>
						) : null}
						{narrow ? (
							viewShown(address)
						) : views.length === 0 ? (
							<AllClosed
								onOpen={() => {
									change(tab, { kind: "open", views: [...grid.closed] });
									stay();
								}}
							/>
						) : (
							<PaneLayout
								focused={keyboard.released ? undefined : paneOf(address)}
								groupEnd={(group) => {
									const active = groupsOf(tree).find(({ paneGroup }) => paneGroup === group)?.active;
									return active ? (
										<>
											{switcher(active)}
											{actions(active)}
										</>
									) : null;
								}}
								key={tab.id}
								onChange={onEdit}
								onClose={close}
								onFocus={(pane, { by }) => {
									if (by === "tab") use(pane);
									else show(pane, "replace");
								}}
								panes={panes}
								tree={tree}
							/>
						)}
					</div>
					{beside === undefined || toMount === undefined ? null : (
						<BesidePanel
							inPanel={keyboard.inPanel}
							key={toMount}
							onClose={closePage}
							onLink={toLinked}
							onPage={toPage}
							page={beside}
							shown={showsBeside}
						/>
					)}
				</div>
			</main>
			{narrow ? null : <RightRail {...inRight} fold={rightFold} />}
			{dialogs.shown}
			{narrow ? (
				<Drawer.Root
					onOpenChange={(open) => (open ? undefined : sheet.close())}
					open={sheet.isOpen(DRAWER)}
					swipeDirection="left"
				>
					<Drawer.Portal>
						<Drawer.Backdrop />
						<Drawer.Viewport>
							<Drawer.Popup className={styles.drawer} data-hc-drawer="">
								<Drawer.Title className={styles.drawerTitle}>{t("spaces")}</Drawer.Title>
								{theRail}
							</Drawer.Popup>
						</Drawer.Viewport>
					</Drawer.Portal>
				</Drawer.Root>
			) : null}
		</div>
	);
}

/** The whole title of a terminal, and its address, which shows nowhere in its view. */
function tooltipOf({ title, address }: Terminal): string {
	return `${title} · ${address}`;
}

/** The tabs of the space, as Herdr names them, and the button for a new one. A double click on a tab renames it. */
function TabStrip({
	current,
	space,
	tab,
	places,
	onAsk,
	onShownTab,
	onTab,
	withMenu,
}: {
	/** Whether what shows is the state now: else nothing can be asked for. */
	readonly current: boolean;
	readonly space: Space;
	readonly tab: Tab;
	readonly places: Places;
	/** Opens a form of `tenant.hc-start`; `undefined`: that plugin or Herdr does not have it. */
	readonly onAsk: ((ask: Ask) => void) | undefined;
	/** The person pressed the tab that shows already. */
	readonly onShownTab: () => void;
	readonly onTab: (tab: Tab) => void;
	/** `shown`, the tab `one` of the line, with its menu. */
	readonly withMenu: (one: Tab, shown: ReactElement) => ReactElement;
}) {
	const { t } = useMessages(messages);
	return (
		<div className={styles.strip}>
			<Tabs.Root
				className={styles.tabs}
				onValueChange={(id) => {
					const to = space.tabs.find((one) => one.id === id);
					if (to !== undefined) onTab(to);
				}}
				value={tab.id}
			>
				<Tabs.List aria-label={t("tabs")}>
					{space.tabs.map((one) =>
						withMenu(
							one,
							<Tabs.Tab
								data-hc-tab={one.id}
								key={one.id}
								onClick={one === tab ? onShownTab : undefined}
								onDoubleClick={() => {
									if (current) onAsk?.({ kind: "rename-tab", tab: one.id });
								}}
								onKeyDown={(event) => {
									// The Enter that closed a view with its button can still be held when the focus comes here.
									if (event.repeat && event.key === "Enter") event.preventDefault();
								}}
								value={one.id}
							>
								<span className={styles.tabLabel}>
									<StateMark group={worstOf(places, addressesOf(one))} />
									{one.name}
								</span>
							</Tabs.Tab>,
						),
					)}
					<Tabs.Indicator />
				</Tabs.List>
			</Tabs.Root>
			{onAsk === undefined ? null : (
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
			)}
		</div>
	);
}

function AllClosed({ onOpen }: { readonly onOpen: () => void }) {
	const { t } = useMessages(messages);
	return (
		<EmptyState.Root className={styles.empty} data-hc-all-closed="">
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
