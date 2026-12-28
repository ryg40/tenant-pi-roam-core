// The menus of a view and of a tab: a button, and the right click or long press on a tab. Their model is the menu of
// Herdr. An entry opens a dialog of `tenant.hc-start`, asks it to mark a terminal as seen, or goes to a page about the
// folder of the terminal.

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
	SubdirectoryArrowRightIcon,
	TaskAltIcon,
	useMessages,
	VisibilityIcon,
} from "@earendil-works/pi-roam/v1/web";
import { type ComponentType, Fragment, memo, type ReactElement, type ReactNode } from "react";
import { messages, type Words } from "./messages.ts";
import type { Space, Tab } from "./own.ts";
import type { FolderPage } from "./pages.ts";
import type { Place } from "./places.ts";
import type { Ask } from "./start-dialog.ts";

/** One entry: what it asks `tenant.hc-start` for, or the page that it goes to. */
type Entry = { readonly label: string; readonly Icon: ComponentType } & (
	| { readonly kind: "ask"; readonly ask: Ask }
	| ({ readonly kind: "page" } & FolderPage)
);

/** The entries for one view or one tab. */
export type ActionGroup = { readonly title: string; readonly entries: readonly Entry[] };

/** What each menu needs beside its entries. */
type MenuProps = {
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
						disabled={!current}
						icon={<one.Icon />}
						key={one.label}
						onClick={() => (one.kind === "page" ? navigate(one.path) : onAsk(one.ask))}
					>
						{one.label}
					</Menu.Item>
				))}
			</Menu.Group>
		</Fragment>
	));
}

/** The name of an entry on its element. */
function hookOf(one: Entry): string {
	if (one.kind === "page") return one.page;
	return one.ask.kind === "split" ? `split-${one.ask.side}` : one.ask.kind;
}
