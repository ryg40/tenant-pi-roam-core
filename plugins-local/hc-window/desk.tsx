// The rail beside the views of one tab. The address of the page names the terminal in use, and with it the tab and the
// space. The splits are Pi Roam's own pane layout, and what the person changes in them goes into the shared layout of hc
// (`arranging.ts`). On a phone one view shows, the rail is a drawer, and nothing there changes the layout.

import { Button, ButtonLink, Drawer, EmptyState, IconButton, Notice, Tabs } from "@earendil-works/elanor-react";
import {
	ChatBubbleIcon,
	DockToRightIcon,
	GroupIcon,
	KeyboardArrowDownIcon,
	MenuIcon,
	MoreHorizIcon,
	navigate,
	TerminalIcon,
	useCommand,
	useLinkHref,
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
import type { Live, Space, Tab } from "./own.ts";
import { useFolderPages } from "./pages.ts";
import { PaneView, useViews } from "./pane-view.tsx";
import { agentFrom, firstIn, type Places, placesOf, worstOf } from "./places.ts";
import { Rail } from "./rail.tsx";
import { STATE_ICONS, StateMark } from "./state-mark.tsx";
import { teamTabOf } from "./team.ts";
import { useTerminalKeys } from "./terminal-keys.ts";

/**
 * How long an address without a live terminal waits: one that was just started comes a moment later, and a machine that
 * was away for a moment is seen again only when the server reads the machines anew, each 2.5 s.
 */
const UNKNOWN_MS = 10_000;

/** The sheet of the phone's drawer. */
const DRAWER = "rail";

/** The tab of each shown view, and the shown tab of the space. */
const SHOWN_TABS = "[data-pane-tab][data-active], [data-hc-tab][data-active]";

/** The window with at least one terminal. `old`: why what it shows is not the state now. */
export function Desk({
	held,
	live,
	old,
	route,
}: {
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
	const address = usedIn(places, live, route.value, before, recent);
	const { space, tab } = places.get(address)!;
	const [zoomed, setZoomed] = usePageSlot(Zoomed, tab.id);
	const { sentOf, change, refusal } = useArranging(held, old !== undefined);
	// A terminal that came or ended since the change went out shows at once: then the layout of now counts.
	const sent = sentOf(tab);
	const inSent = addressesOf(sent.tab);
	const now = inSent.includes(address) && inSent.every((one) => places.has(one)) ? sent : { tab, changes: NONE };
	const grid = useMemo(
		() => gridOf(now.tab, now.changes, { address, recent, zoomed }),
		[now.tab, now.changes, address, recent, zoomed],
	);
	const { tree } = grid;
	const views = panesOf(tree);
	const { hasChat, viewOf, setView } = useViews();
	useEffect(() => {
		if (zoomed !== null) setZoomed(zoomedGroup(tree) === undefined ? null : address);
	}, [zoomed, tree, address, setZoomed]);

	/** Goes to a terminal without a change of the keyboard: `push` is a step of the history. */
	const show = (to: string, how: "push" | "replace") => {
		if (!places.has(to) || to === route.value) return;
		if (how === "push") route.go(to);
		else route.replace(to);
	};
	/** Where the person went and has not arrived yet. */
	const goal = useRef<string>(undefined);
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
		onStarted: (to) => route.go(to),
		shows: (to) => places.has(to),
		onShell: (to) => use(to),
		// As in Herdr: the new view shows, and with it the others.
		onSplit: (beside) => {
			if (addressesOf(tab).includes(beside)) setZoomed(null);
		},
	});
	const { keyboard, asking } = dialogs;
	const { released } = keyboard;
	useEffect(() => {
		setKeyboardHeld((now) => (asking ? "dialog" : !released ? "no" : now === "dialog" ? now : "released"));
	}, [asking, released, setKeyboardHeld]);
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
		if (route.value !== address) route.replace(address);
		keyboard.take(address);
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
	const toNeedsYou = () => use(agentFrom(places, address, 1, "needs-you"));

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

	// The terminal in use changes by the person's move (the start of the page, Back, a link) or by the page, when the one
	// that the address names is not there. Only a move takes the keyboard along. A terminal that comes later than the move
	// gets it only when no pane has it then and no key was pressed for none: the person may be typing. A closed view shows
	// while it is in use, but not when all of a tab are closed: then no terminal shows that could have the keyboard. A
	// start of the window by a change of a plugin is no move while no terminal had it (`KeyboardHeld`).
	const { value: asked, replace } = route;
	const latest = useRef({ keyboard, keyboardHeld, views, narrow });
	useEffect(() => {
		latest.current = { keyboard, keyboardHeld, views, narrow };
	});
	// Before any other effect: a new terminal that shows first in this very render must find the move, not undo it.
	const { wentTo } = keyboard;
	useLayoutEffect(() => wentTo(asked), [asked, wentTo]);
	const last = useRef<{ readonly asked: string | undefined; readonly address: string }>(undefined);
	useEffect(() => {
		const before = last.current;
		last.current = { asked, address };
		const moved = before === undefined || before.asked !== asked;
		// Mounted anew while no terminal had the keyboard: whether a key was pressed since is not known, so none waits.
		if (moved)
			goal.current = before === undefined && latest.current.keyboardHeld !== "no" ? undefined : (asked ?? address);
		const arrived = goal.current === address;
		if (arrived) goal.current = undefined;
		if (before?.address === address) return;
		const { keyboard, keyboardHeld, views, narrow } = latest.current;
		if (!arrived || (views.length === 0 && !narrow) || (before === undefined && keyboardHeld !== "no"))
			keyboard.release();
		else if (moved) keyboard.take(address);
		else keyboard.offer(address);
	}, [asked, address]);

	// The address follows what is shown, once its own terminal has had the time to come.
	useEffect(() => {
		if (asked === address || old !== undefined) return;
		const timer = setTimeout(() => replace(address), asked === undefined ? 0 : UNKNOWN_MS);
		return () => clearTimeout(timer);
	}, [asked, address, old, replace]);

	const toggleRail = () => {
		if (narrow) {
			if (sheet.isOpen(DRAWER)) sheet.close();
			else sheet.open(DRAWER);
		} else setRail(rail === "hidden" ? "shown" : "hidden");
	};
	const step = (by: 1 | -1) => {
		const { tabs } = space;
		toTab(tabs[(tabs.indexOf(tab) + by + tabs.length) % tabs.length]);
	};
	useCommand(NextAgent, () => use(agentFrom(places, address, 1)));
	useCommand(PreviousAgent, () => use(agentFrom(places, address, -1)));
	useCommand(NextNeedsYou, old === undefined ? toNeedsYou : undefined);
	useCommand(GoToTab, (nth) => toTab(space.tabs[nth - 1]));
	useCommand(StepTab, (to) => step(to === "next" ? 1 : -1));
	useCommand(GoToSpace, (nth) => toSpace(live.spaces[nth - 1]));
	useCommand(SwitchChat, hasChat ? () => switchView(address) : undefined);
	useCommand(ToggleRail, toggleRail);
	useTerminalKeys(places.get(address), old, dialogs, {
		go: (direction) => {
			if (!narrow) use(neighbourIn(boxesOf(tree), address, direction, recent), "replace");
		},
		swap: (direction) => {
			// A small screen shows one view and changes no layout.
			if (narrow) return undefined;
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
			if (!narrow) setZoomed(zoomedGroup(tree) === undefined && groupsOf(tree).length > 1 ? address : null);
			return undefined;
		},
	});
	const linkHref = useLinkHref();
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
	useCommand(OpenActions, inUse.length === 0 ? undefined : () => popup.onOpenChange(true));
	const menu = {
		current: old === undefined,
		onAsk: dialogs.onAsk,
		finalFocus: keyboard.afterMenu,
	};

	const fromRail = (move: () => void) => () => {
		// The drawer's sheet is an entry of the history: it goes first, then the move is a step from the page.
		if (sheet.isOpen(DRAWER)) sheet.close();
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
			live={live}
			onNeedsYou={fromRail(toNeedsYou)}
			onSpace={(to) => fromRail(() => toSpace(to))()}
			onUse={(to) => fromRail(() => use(to))()}
			places={places}
		/>
	);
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
		}),
	);
	const close = (gone: readonly PaneId[]) => {
		change(tab, { kind: "close", views: [...gone] });
		if (old !== undefined) return;
		const next = nextAfter(tree, gone, address);
		if (next === undefined) keyboard.release();
		else if (next !== address) use(next, "replace");
	};
	/** The view that comes to the front of its stack here: the terminal in use stays the newest one. */
	const toFront = (pane: PaneId) =>
		setRecent((now) => [address, pane, ...now.filter((one) => one !== address && one !== pane)].slice(0, REMEMBERED));
	const onEdit = (edit: PaneEdit) => {
		if (edit.kind === "zoom") setZoomed(edit.pane);
		else if (edit.kind !== "resize" && edit.kind !== "keep" && edit.pane !== address) toFront(edit.pane);
		const next = changeOf(tree, edit);
		if (next !== undefined) change(tab, next);
	};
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
							<span className={styles.title}>{places.get(address)!.terminal.title}</span>
							{switcher(address)}
						</>
					) : (
						<TabStrip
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
					<ButtonLink
						aria-label={t("teamOf", space.name || t("loose"))}
						data-hc-to-team=""
						density={narrow ? "default" : "compact"}
						hierarchy="tertiary"
						href={linkHref(team)}
						iconStart={<GroupIcon />}
						title={t("teamOf", space.name || t("loose"))}
					>
						{narrow ? null : t("team")}
					</ButtonLink>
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
			</main>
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

/** The tabs of the space, as Herdr names them. */
function TabStrip({
	space,
	tab,
	places,
	onTab,
	withMenu,
}: {
	readonly space: Space;
	readonly tab: Tab;
	readonly places: Places;
	readonly onTab: (tab: Tab) => void;
	/** `shown`, the tab `one` of the line, with its menu. */
	readonly withMenu: (one: Tab, shown: ReactElement) => ReactElement;
}) {
	const { t } = useMessages(messages);
	return (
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
						<Tabs.Tab data-hc-tab={one.id} key={one.id} value={one.id}>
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
