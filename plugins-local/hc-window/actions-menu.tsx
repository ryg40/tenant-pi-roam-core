// The menus of a view, of a tab and of a machine: a button, the right click or long press on a tab, and the right click
// in a terminal (`pane-menu.tsx`). Their model is the menu of Herdr. An entry asks `tenant.hc-start` for a dialog, a new
// shell or the mark "seen", goes to a page about the folder of the terminal, or is what the terminal does itself.

import { IconButton } from "@earendil-works/elanor-react";
import {
	AddIcon,
	CallSplitIcon,
	CloseIcon,
	ContextMenu,
	EditIcon,
	EditSquareIcon,
	FolderIcon,
	Menu,
	MoveUpIcon,
	navigate,
	type PopupRootProps,
	SmartToyIcon,
	SubdirectoryArrowRightIcon,
	TaskAltIcon,
	TerminalIcon,
	useMessages,
	VisibilityIcon,
} from "@earendil-works/pi-roam/v1/web";
import { type ComponentType, Fragment, memo, type ReactElement, type ReactNode, useMemo } from "react";
import { messages, type Words } from "./messages.ts";
import type { Space, Tab } from "./own.ts";
import type { FolderPage } from "./pages.ts";
import type { Place } from "./places.ts";
import type { Ask } from "./start-dialog.ts";

/** One entry: what it asks `tenant.hc-start` for, the page that it goes to, or what the terminal does itself. */
type Entry =
	| ({ readonly label: string; readonly Icon: ComponentType } & (
			| { readonly kind: "ask"; readonly ask: Ask }
			| ({ readonly kind: "page" } & FolderPage)
	  ))
	| { readonly kind: "run"; readonly label: string; readonly hook: string; readonly run: () => void };

/** The entries for one view, one tab or one machine. */
export type ActionGroup = { readonly title: string; readonly entries: readonly Entry[] };

/** What each menu needs beside its entries. */
export type MenuProps = {
	/** Whether what shows is the state now: else nothing can be chosen. */
	readonly current: boolean;
	readonly onAsk: (ask: Ask) => void;
	/** Where the focus goes when the menu closes; `true`: back to the button, `false`: nowhere, a dialog takes it. */
	readonly finalFocus: () => HTMLElement | boolean;
};

const FOLDER_PAGE_ICONS: Readonly<Record<FolderPage["page"], ComponentType>> = {
	files: FolderIcon,
	todos: TaskAltIcon,
	notes: EditSquareIcon,
};

/**
 * What can be done with a terminal and its view; nothing when it has no entry. `asks`: whether `tenant.hc-start` is
 * there. `pages`: the pages about its folder.
 */
export function viewActions(
	{ terminal, space }: Place,
	asks: boolean,
	pages: readonly FolderPage[],
	t: Words,
): ActionGroup | undefined {
	const { address, group, title, turn } = terminal;
	const links = pages.map(
		(page): Entry => ({
			kind: "page",
			...page,
			label: t(page.page),
			Icon: FOLDER_PAGE_ICONS[page.page],
		}),
	);
	if (!asks) return links.length === 0 ? undefined : { title, entries: links };
	return {
		title,
		entries: [
			...(group === "done" ? [entry({ kind: "seen", address, turn }, t("markSeen"), VisibilityIcon)] : []),
			// A terminal without a place in Herdr has no pane to split.
			...(space.kind === "loose"
				? []
				: [
						entry({ kind: "split", address, side: "right" }, t("splitRight"), CallSplitIcon),
						entry({ kind: "split", address, side: "down" }, t("splitDown"), SubdirectoryArrowRightIcon),
					]),
			entry({ kind: "terminal", address }, t("moveOrRename"), MoveUpIcon),
			...links,
			entry({ kind: "close", address }, t("closeTerminal"), CloseIcon),
		],
	};
}

/** What can be done with a tab; nothing for one that Herdr does not have. */
export function tabActions(space: Space, tab: Tab, t: Words): ActionGroup | undefined {
	if (space.kind === "loose") return undefined;
	return {
		title: t("tab", tab.name),
		entries: [
			entry({ kind: "rename-tab", tab: tab.id, name: tab.name }, t("renameTab"), EditIcon),
			entry({ kind: "new-tab", space: space.id }, t("newTab", space.name), AddIcon),
			entry({ kind: "close-tab", tab: tab.id, name: tab.name }, t("closeTab"), CloseIcon),
		],
	};
}

/** What can be started on `machine` (`null`: this computer), which the page calls `name`. */
export function machineActions(machine: string | null, name: string, t: Words): ActionGroup {
	return {
		title: t("newOn", name),
		entries: [
			entry({ kind: "new-shell", machine }, t("newShell"), TerminalIcon),
			entry({ kind: "new-agent", machine }, t("newAgent"), SmartToyIcon),
		],
	};
}

function entry(ask: Ask, label: string, Icon: ComponentType): Entry {
	return { kind: "ask", ask, label, Icon };
}

/** The button of a menu. */
export const ActionsButton = memo(function ActionsButton({
	label,
	icon,
	hook,
	density = "compact",
	popup,
	groups,
	...menu
}: MenuProps & {
	readonly label: string;
	readonly icon: ReactElement;
	readonly hook: string;
	readonly density?: "default" | "compact";
	readonly popup?: PopupRootProps<object>["popup"];
	readonly groups: readonly ActionGroup[];
}) {
	return (
		<Menu.Root popup={popup}>
			<Menu.Trigger
				render={
					<IconButton aria-label={label} data-hc-menu={hook} density={density} hierarchy="tertiary" title={label}>
						{icon}
					</IconButton>
				}
			/>
			<Menu.Portal>
				<Menu.Positioner align="end" sideOffset={4}>
					<Menu.Popup data-hc-actions="" finalFocus={menu.finalFocus}>
						<Entries {...menu} groups={groups} />
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	);
});

/** A menu at a point of the window, with the open state `popup`. */
export function PointMenu({
	x,
	y,
	popup,
	groups,
	...menu
}: MenuProps & {
	readonly x: number;
	readonly y: number;
	readonly popup: PopupRootProps<object>["popup"];
	readonly groups: readonly ActionGroup[];
}) {
	const anchor = useMemo(() => ({ getBoundingClientRect: () => DOMRect.fromRect({ x, y }) }), [x, y]);
	return (
		<Menu.Root popup={popup}>
			<Menu.Portal>
				<Menu.Positioner align="start" anchor={anchor} side="bottom">
					<Menu.Popup data-hc-actions="" finalFocus={menu.finalFocus}>
						<Entries {...menu} groups={groups} />
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	);
}

/** `children`, a tab, with its menu on a right click or a long press. */
export const TabActions = memo(function TabActions({
	group,
	children,
	...menu
}: MenuProps & { readonly group: ActionGroup; readonly children: ReactNode }) {
	return (
		<ContextMenu.Root>
			<ContextMenu.Trigger render={<span />}>{children}</ContextMenu.Trigger>
			<ContextMenu.Portal>
				<ContextMenu.Positioner>
					<ContextMenu.Popup data-hc-actions="" finalFocus={menu.finalFocus}>
						<Entries {...menu} groups={[group]} />
					</ContextMenu.Popup>
				</ContextMenu.Positioner>
			</ContextMenu.Portal>
		</ContextMenu.Root>
	);
});

/** The entries of a menu; both kinds of menu have the same parts. */
function Entries({ groups, current, onAsk }: MenuProps & { readonly groups: readonly ActionGroup[] }) {
	const { t } = useMessages(messages);
	return groups.map(({ title, entries }, index) => (
		<Fragment key={title}>
			{index === 0 ? null : <Menu.Separator />}
			<Menu.Group>
				<Menu.GroupLabel>{current ? title : `${title} · ${t("stateOld")}`}</Menu.GroupLabel>
				{entries.map((one) => (
					<Menu.Item
						data-hc-act={hookOf(one)}
						disabled={!current && one.kind !== "run"}
						icon={one.kind === "run" ? undefined : <one.Icon />}
						key={one.label}
						onClick={() => choose(one, onAsk)}
					>
						{one.label}
					</Menu.Item>
				))}
			</Menu.Group>
		</Fragment>
	));
}

function choose(one: Entry, onAsk: (ask: Ask) => void): void {
	switch (one.kind) {
		case "ask":
			onAsk(one.ask);
			break;
		case "page":
			navigate(one.path);
			break;
		case "run":
			one.run();
	}
}

/** The name of an entry on its element. */
function hookOf(one: Entry): string {
	if (one.kind === "run") return one.hook;
	if (one.kind === "page") return one.page;
	return one.ask.kind === "split" ? `split-${one.ask.side}` : one.ask.kind;
}
