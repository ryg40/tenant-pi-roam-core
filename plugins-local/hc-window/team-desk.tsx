// The team of one space: a tab for each role, and in it every agent of the role at one time. The coordinators stand
// below each other, the others are tiled; on a phone each tab is a list with one open agent.
//
// The tiles move when an agent starts or ends, so here the keyboard is stricter than in the window: no terminal has it
// until the person chooses one, also after a change of the tab or of a plugin. It goes with the tile that has it, never
// with a place on the page. A press that comes just after something moved was meant for what was there before
// (`settled.ts`).

import { Button, ButtonLink, EmptyState, Notice, Tabs } from "@earendil-works/elanor-react";
import {
	KeyboardArrowDownIcon,
	Menu,
	navigate,
	useCommand,
	useLinkHref,
	useMessages,
	useNarrowViewport,
	usePageSlot,
	ViewColumn2Icon,
	type ViewRoute,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { viewActions } from "./actions-menu.tsx";
import { withCommandrFirst } from "./commandr.ts";
import {
	GoToSpace,
	GoToTab,
	NextAgent,
	NextNeedsYou,
	PreviousAgent,
	StepTab,
	SwitchChat,
	SwitchPage,
} from "./commands.ts";
import desk from "./desk.module.css";
import { useKeyboardAndDialogs } from "./dialogs.tsx";
import { type Old, OldNotice } from "./empty-page.tsx";
import { addressesOf } from "./grid.ts";
import { REMEMBERED, Recent, spaceSegments, type TeamPlace, windowPath } from "./hold.ts";
import { messages } from "./messages.ts";
import { neighbourIn } from "./neighbours.ts";
import type { Live, Space } from "./own.ts";
import { useFolderPages, useHandoffPath } from "./pages.ts";
import { PaneMenu } from "./pane-menu.tsx";
import { useViews } from "./pane-view.tsx";
import { type Places, placesOf, worstOf } from "./places.ts";
import { useSettled } from "./settled.ts";
import { StateMark } from "./state-mark.tsx";
import styles from "./team.module.css";
import {
	activeCoordinator,
	boxesInStack,
	boxesOfTiles,
	gridOfTiles,
	handoversOf,
	type Member,
	membersOf,
	TEAM_TABS,
	type Team,
	type TeamTab,
	teamOf,
	teamTabOf,
} from "./team.ts";
import { Tile } from "./team-tile.tsx";
import { useTerminalKeys } from "./terminal-keys.ts";

/** How a tab shows its members. */
type Form = "stack" | "grid" | "list";

/**
 * What the person opened and closed in the tab `of`, until they do so in another tab. `one`: the large tile of a grid, or
 * the open member of a list (`null`: closed by the person). `open`: the members of a stack, by `keyOf`.
 */
type Arranged = {
	readonly of: string;
	readonly one: string | null | undefined;
	readonly open: Readonly<Record<string, boolean>>;
};

/** The team with at least one terminal in hc. `old`: why what it shows is not the state now. */
export function TeamDesk({
	live: rawLive,
	old,
	route,
}: {
	readonly live: Live;
	readonly old: Old | undefined;
	readonly route: ViewRoute<TeamPlace | undefined>;
}) {
	const { t } = useMessages(messages);
	const linkHref = useLinkHref();
	const narrow = useNarrowViewport();
	const root = useRef<HTMLDivElement>(null);
	const [recent, setRecent] = usePageSlot(Recent);
	const live = useMemo(() => withCommandrFirst(rawLive), [rawLive]);
	const places = useMemo(() => placesOf(live), [live]);
	const { value: asked, replace } = route;
	const last = recent.find((address) => places.has(address));
	const space =
		asked === undefined
			? ((last === undefined ? undefined : places.get(last)?.space) ?? live.spaces[0]!)
			: live.spaces.find(({ id }) => inAddress(id) === inAddress(asked.space));
	const tab = asked?.tab ?? "coordinator";
	// The address names what shows, from the start on: a space that goes away does not turn into another one.
	const start = asked === undefined ? space?.id : undefined;
	useEffect(() => {
		if (start !== undefined) replace({ space: start, tab });
	}, [start, tab, replace]);

	const team = useMemo(() => (space === undefined ? undefined : teamOf(space, live.terminals)), [space, live]);
	const members = useMemo(
		() => (space === undefined || team === undefined ? [] : membersOf(team, tab, space, live)),
		[team, tab, space, live],
	);
	const active = team === undefined ? undefined : activeCoordinator(team);
	const formOf = (one: TeamTab): Form => (narrow ? "list" : one === "coordinator" ? "stack" : "grid");
	const form = formOf(tab);
	const placeKey = (id: string | undefined, one: TeamTab) => `${formOf(one)} ${one} ${id}`;
	const here = placeKey(space?.id, tab);
	const [kept, setKept] = useState<Arranged>({ of: here, one: undefined, open: {} });
	const arranged = kept.of === here ? kept : { of: here, one: undefined, open: {} };
	const arrange = (change: Partial<Arranged>) =>
		setKept((now) => ({ ...(now.of === here ? now : arranged), ...change }));
	const isOpen = opensIn(form, members, arranged, active);
	const large = form === "grid" && members.some(({ address }) => address === arranged.one) ? arranged.one : undefined;
	const tiles = members.filter((one) => large === undefined || one.address === large);

	/** The terminal that the person chose (bound to its start); its tile has the keyboard. */
	const [used, setUsed] = useState<{ readonly address: string; readonly created: number }>();
	const { hasChat, viewOf, setView } = useViews();
	/** Keeps the tile of a member open: the default changes when another agent starts, and the person is in this one. */
	const keepOpen = (member: Member) => {
		if (form === "stack") arrange({ open: { ...arranged.open, [keyOf(member)]: true } });
		else if (form === "list") arrange({ one: member.address });
	};
	const dialogs = useKeyboardAndDialogs(root, true, {
		onUsed: (to) => {
			const place = places.get(to);
			if (place === undefined) return;
			setUsed({ address: to, created: place.terminal.created });
			const member = members.find(({ address }) => address === to);
			if (member?.kind === "live" && member.address !== used?.address) keepOpen(member);
		},
		onStray: nothing,
		onClosed: nothing,
		// It has no role, so it shows under "Other". The person stays here.
		onStarted: nothing,
		shows: (to) => places.has(to),
		onShell: (to) => use(to),
		onSplit: nothing,
	});
	const { keyboard } = dialogs;
	const { release, released } = keyboard;
	useEffect(() => {
		if (used === undefined) return;
		const { address } = used;
		setRecent((now) =>
			now[0] === address ? now : [address, ...now.filter((one) => one !== address)].slice(0, REMEMBERED),
		);
	}, [used, setRecent]);
	// The keyboard goes away with its tile: its terminal ended, was replaced by a new start, has another role, or was closed here.
	const held =
		used !== undefined &&
		tiles.some(
			(one) => one.kind === "live" && one.address === used.address && one.created === used.created && isOpen(one),
		)
			? used.address
			: undefined;
	useLayoutEffect(() => {
		if (used === undefined || held !== undefined) return;
		setUsed(undefined);
		release();
	}, [used, held, release]);

	/** Goes to a terminal of any space and gives it the keyboard. */
	const use = (to: string | undefined) => {
		if (to === undefined || !places.has(to)) return;
		const created = places.get(to)!.terminal.created;
		const its = teamPlaceOf(places, to);
		if (its.space !== space?.id || its.tab !== tab) route.go(its);
		const of = placeKey(its.space, its.tab);
		setKept((now) => {
			const before = now.of === of ? now : { of, one: undefined, open: {} };
			switch (formOf(its.tab)) {
				case "stack":
					return { ...before, open: { ...before.open, [`live ${to}`]: true } };
				case "list":
					return { ...before, one: to };
				case "grid":
					// Another tile may be the large one, and then this one does not show.
					return before.one === undefined ? before : { ...before, one: to };
			}
		});
		setUsed({ address: to, created });
		keyboard.take(to, created);
	};
	const toTab = (to: TeamTab) => {
		if (space !== undefined && to !== tab) route.go({ space: space.id, tab: to });
	};
	const toSpace = (to: Space | undefined) => {
		if (to !== undefined && to.id !== space?.id) route.go({ space: to.id, tab });
	};
	const tabs = TEAM_TABS.filter((one) => one !== "other" || one === tab || (team?.other.length ?? 0) > 0);
	const order = team === undefined ? [] : tabs.flatMap((one) => team[one]);
	const needing = order.filter(({ group }) => group === "needs-you");
	const toNeedsYou = () => use(after(needing, order, used?.address));
	const step = (by: 1 | -1) => {
		const agents = members.filter((one) => one.kind === "live");
		const at = agents.findIndex(({ address }) => address === used?.address);
		const next = at < 0 ? (by === 1 ? 0 : agents.length - 1) : (at + by + agents.length) % agents.length;
		use(agents[next]?.address);
	};
	const switchView = (one: string) => {
		setView(one, viewOf(one) === "chat" ? "terminal" : "chat");
		use(one);
	};
	// Also when it ended: the window waits for it and gives no other terminal the keyboard. Without an address the window
	// would open another one, and the person may be typing on.
	const toWindow = windowPath(used?.address ?? recent[0]);
	useCommand(NextAgent, () => step(1));
	useCommand(PreviousAgent, () => step(-1));
	useCommand(NextNeedsYou, old === undefined ? toNeedsYou : undefined);
	useCommand(GoToTab, (nth) => {
		const to = tabs[nth - 1];
		if (to !== undefined) toTab(to);
	});
	useCommand(StepTab, (to) =>
		toTab(tabs[(tabs.indexOf(tab) + (to === "next" ? 1 : -1) + tabs.length) % tabs.length]!),
	);
	useCommand(GoToSpace, (nth) => toSpace(live.spaces[nth - 1]));
	useCommand(SwitchChat, hasChat && held !== undefined ? () => switchView(held) : undefined);
	useCommand(SwitchPage, () => navigate(toWindow));
	useTerminalKeys(held === undefined ? undefined : places.get(held), old?.why, dialogs, {
		go: (direction) => {
			if (held === undefined) return;
			const shown = members.filter((one) => one.kind === "live" && isOpen(one)).map(({ address }) => address);
			const boxes = form === "grid" ? boxesOfTiles(shown) : boxesInStack(shown);
			use(neighbourIn(boxes, held, direction, recent));
		},
		swap: () => (form === "list" ? undefined : t("swapTeam")),
		zoom: () => {
			if (form === "stack") return members.filter(isOpen).length > 1 ? t("zoomStack") : undefined;
			if (form === "grid" && members.length > 1) arrange({ one: large === undefined ? held : undefined });
			return undefined;
		},
	});

	const guard = useSettled(
		root,
		{ address: asked === undefined ? "" : `${inAddress(asked.space)}/${asked.tab}`, arranged: kept, live },
		release,
	);
	const folderPages = useFolderPages();
	const handoffPath = useHandoffPath();
	const { columns, rows } = gridOfTiles(tiles.length);
	// The tiles of the last row share its width: the grid has a column for each part that they have in common.
	const rest = tiles.length % columns || columns;
	const spanOf = (at: number) => (at < tiles.length - rest ? rest : columns);
	return (
		<div
			className={desk.window}
			data-hc-old={old === undefined ? undefined : ""}
			data-hc-team={tab}
			ref={root}
			tabIndex={-1}
		>
			<main className={desk.main} data-tenant-pi-dark="" {...guard}>
				<header className={`${desk.head} ${styles.head}`} data-tenant-page="">
					<ButtonLink
						data-hc-to-window=""
						density={narrow ? "default" : "compact"}
						hierarchy="tertiary"
						href={linkHref(toWindow)}
						iconStart={<ViewColumn2Icon />}
						title={t("toWindowWhat")}
					>
						{t("toWindow")}
					</ButtonLink>
					<SpaceMenu
						finalFocus={keyboard.afterMenu}
						live={live}
						onSpace={toSpace}
						places={places}
						space={space}
						tall={narrow}
					/>
					{old === undefined && needing.length > 0 ? (
						<Button
							data-hc-needs={needing.length}
							density={narrow ? "default" : "compact"}
							hierarchy="secondary"
							onClick={toNeedsYou}
						>
							{t("needYou", needing.length)}
						</Button>
					) : null}
					{team === undefined ? null : (
						<TabStrip onTab={toTab} places={places} tab={tab} tabs={tabs} team={team} />
					)}
				</header>
				{old === undefined ? null : <OldNotice old={old} />}
				{dialogs.failed === undefined ? null : (
					<Notice.Root data-hc-dialog-failed="" role="alert" semantic="negative">
						<Notice.Title>{dialogs.failed}</Notice.Title>
					</Notice.Root>
				)}
				<div className={desk.views}>
					{released && members.some((one) => one.kind === "live") ? (
						<div className={desk.noKeyboard} data-tenant-page="">
							<Notice.Root data-hc-no-keyboard="" role="status" semantic="information">
								<Notice.Title>{t("noKeyboard")}</Notice.Title>
							</Notice.Root>
						</div>
					) : null}
					{space === undefined ? (
						<Nobody title={t("spaceGone")} what={t("spaceGoneWhat")} />
					) : members.length === 0 ? (
						<Nobody title={t("nobody", tab)} what={t("nobodyWhat")} />
					) : (
						<div
							className={styles.tiles}
							data-hc-form={form}
							style={
								form === "grid"
									? {
											gridTemplateColumns: `repeat(${columns * rest}, minmax(0, 1fr))`,
											gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
										}
									: undefined
							}
						>
							{tiles.map((member, at) => {
								const { address } = member;
								const place = member.kind === "live" ? places.get(address)! : undefined;
								return (
									<Tile
										actions={place && viewActions(place, dialogs.canAsk, folderPages(place.terminal), t)}
										active={address === active}
										current={old === undefined}
										finalFocus={keyboard.afterMenu}
										form={form}
										handoff={
											address === active && place?.terminal.group != null && space.kind === "space"
												? handoffPath?.(space.id)
												: undefined
										}
										handovers={tab === "coordinator" ? handoversOf(member, members) : undefined}
										inUse={address === held && !released}
										key={address}
										large={address === large}
										member={member}
										onAsk={dialogs.onAsk}
										onLarge={() => {
											arrange({ one: address === large ? undefined : address });
											use(address);
										}}
										onOpen={(open) => {
											if (form === "list") arrange({ one: open ? address : null });
											else arrange({ open: { ...arranged.open, [keyOf(member)]: open } });
											if (open && member.kind === "live") {
												setUsed({ address, created: member.created });
												keyboard.take(address, member.created);
											}
										}}
										onSwitch={hasChat ? () => switchView(address) : undefined}
										onView={(to, view) => {
											setView(to, view);
											use(to);
										}}
										open={isOpen(member)}
										span={form === "grid" ? spanOf(at) : undefined}
										view={viewOf(address)}
									/>
								);
							})}
						</div>
					)}
				</div>
			</main>
			{dialogs.shown}
			<PaneMenu
				actionsOf={(address) => {
					const place = places.get(address);
					return place && viewActions(place, dialogs.canAsk, folderPages(place.terminal), t);
				}}
				current={old === undefined}
				finalFocus={keyboard.afterMenu}
				onAsk={dialogs.onAsk}
				root={root}
			/>
		</div>
	);
}

const nothing = () => {};

/** The id of a space as the address writes it. */
const inAddress = (id: string) => spaceSegments(id).join("/");

/** The key of a member's fold: a coordinator that ends folds again. */
const keyOf = ({ kind, address }: Member) => `${kind} ${address}`;

/** The tab of the team that has the terminal at `address`, which is in `places`. */
function teamPlaceOf(places: Places, address: string): TeamPlace {
	const { space, terminal } = places.get(address)!;
	return { space: space.id, tab: teamTabOf(terminal.role) };
}

/** Which members show their terminal. A stack opens the active coordinator by itself, a list its first member. */
function opensIn(
	form: Form,
	members: readonly Member[],
	{ one, open }: Arranged,
	active: string | undefined,
): (member: Member) => boolean {
	switch (form) {
		case "grid":
			return () => true;
		case "stack":
			return (member) => open[keyOf(member)] ?? member.address === active;
		case "list": {
			const first = members.some(({ address }) => address === active)
				? active
				: members.find(({ kind }) => kind === "live")?.address;
			const shown = one === null || members.some(({ address }) => address === one) ? one : first;
			return ({ address }) => address === shown;
		}
	}
}

/** The one of `some` that comes next after the terminal `from` in `order`, round. */
function after(
	some: readonly { readonly address: string }[],
	order: readonly { readonly address: string }[],
	from: string | undefined,
): string | undefined {
	const at = order.findIndex(({ address }) => address === from);
	const later = new Set(order.slice(at + 1).map(({ address }) => address));
	return (some.find(({ address }) => later.has(address)) ?? some[0])?.address;
}

/** The space, and the menu to choose another one. */
function SpaceMenu({
	live,
	space,
	places,
	tall,
	finalFocus,
	onSpace,
}: {
	readonly live: Live;
	readonly space: Space | undefined;
	readonly places: Places;
	readonly tall: boolean;
	readonly finalFocus: () => HTMLElement | boolean;
	readonly onSpace: (space: Space) => void;
}) {
	const { t } = useMessages(messages);
	const nameOfSpace = ({ kind, name, machine }: Space) =>
		kind === "loose" ? t("loose") : live.machines.some((one) => one.name === machine) ? `${name} · ${machine}` : name;
	const name = space === undefined ? "–" : nameOfSpace(space);
	return (
		<Menu.Root>
			<Menu.Trigger
				render={
					<Button
						aria-label={t("chooseSpace", name)}
						className={styles.space}
						data-hc-team-space={space?.id ?? ""}
						density={tall ? "default" : "compact"}
						hierarchy="secondary"
						iconEnd={<KeyboardArrowDownIcon />}
					/>
				}
			>
				<span className={styles.name}>{name}</span>
			</Menu.Trigger>
			<Menu.Portal>
				<Menu.Positioner align="start" sideOffset={4}>
					<Menu.Popup data-hc-team-spaces="" finalFocus={finalFocus}>
						{live.spaces.map((one) => (
							<Menu.Item
								closeOnClick
								data-hc-to-space={one.id}
								icon={<StateMark group={worstOf(places, one.tabs.flatMap(addressesOf))} />}
								key={one.id}
								onClick={() => onSpace(one)}
							>
								{nameOfSpace(one)}
							</Menu.Item>
						))}
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	);
}

/** The tabs with the number of their agents, and the most urgent state among them. */
function TabStrip({
	tabs,
	tab,
	team,
	places,
	onTab,
}: {
	readonly tabs: readonly TeamTab[];
	readonly tab: TeamTab;
	readonly team: Team;
	readonly places: Places;
	readonly onTab: (tab: TeamTab) => void;
}) {
	const { t } = useMessages(messages);
	const strip = useRef<HTMLDivElement>(null);
	// biome-ignore lint/correctness/useExhaustiveDependencies: the element that it looks for depends on the tab.
	useEffect(() => {
		strip.current?.querySelector("[data-active]")?.scrollIntoView({ block: "nearest", inline: "nearest" });
	}, [tab]);
	return (
		<Tabs.Root
			className={`${desk.tabs} ${styles.tabs}`}
			onValueChange={(id) => {
				const to = tabs.find((one) => one === id);
				if (to !== undefined) onTab(to);
			}}
			ref={strip}
			value={tab}
		>
			<Tabs.List aria-label={t("team")} data-tenant-tabs="">
				{tabs.map((one) => {
					const worst = worstOf(
						places,
						team[one].map(({ address }) => address),
					);
					return (
						<Tabs.Tab data-hc-team-tab={one} key={one} title={worst === null ? undefined : t(worst)} value={one}>
							<span className={desk.tabLabel}>
								<StateMark group={worst} />
								{t(one)}
								<span className={styles.count} data-tenant-count="">
									{team[one].length}
								</span>
							</span>
						</Tabs.Tab>
					);
				})}
				<Tabs.Indicator className={desk.indicator} />
			</Tabs.List>
		</Tabs.Root>
	);
}

function Nobody({ title, what }: { readonly title: string; readonly what: string }) {
	return (
		<EmptyState.Root className={desk.empty} data-hc-nobody="" data-tenant-empty="">
			<EmptyState.Body>
				<EmptyState.Copy>
					<EmptyState.Title level={2}>{title}</EmptyState.Title>
					<EmptyState.Description>{what}</EmptyState.Description>
				</EmptyState.Copy>
			</EmptyState.Body>
		</EmptyState.Root>
	);
}
