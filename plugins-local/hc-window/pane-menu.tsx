// The menu of a right click in a terminal, as in Herdr also over a program that uses the mouse: Copy and Paste of the
// terminal, and below them the entries of the menu of its view. The page of `tenant.hc-terminal` asks for it.

import { useMessages, usePopup } from "@earendil-works/pi-roam/v1/web";
import { type RefObject, useEffect, useState } from "react";
import { type ActionGroup, type MenuProps, PointMenu } from "./actions-menu.tsx";
import { messages } from "./messages.ts";

/** The event and its `detail` as in `terminal-menu.tsx` of `tenant.hc-terminal`: change both together. */
const MENU_EVENT = "hc-terminal-menu";
type MenuRequest = {
	readonly x: number;
	readonly y: number;
	readonly copy: (() => void) | undefined;
	readonly paste: () => void;
};

/** The menu for the terminals in `root`. `actionsOf`: the entries of the view of one of them. */
export function PaneMenu({
	root,
	actionsOf,
	...menu
}: MenuProps & {
	readonly root: RefObject<HTMLElement | null>;
	readonly actionsOf: (address: string) => ActionGroup | undefined;
}) {
	const { t } = useMessages(messages);
	const popup = usePopup();
	const { onOpenChange } = popup;
	const [asked, setAsked] = useState<{ readonly address: string; readonly request: MenuRequest }>();
	useEffect(() => {
		const element = root.current;
		const open = (event: Event) => {
			const address = event.target instanceof Element ? event.target.closest("[data-hc-pane]") : null;
			if (address === null) return;
			event.preventDefault();
			setAsked({
				address: address.getAttribute("data-hc-pane")!,
				request: (event as CustomEvent<MenuRequest>).detail,
			});
			onOpenChange(true);
		};
		element?.addEventListener(MENU_EVENT, open);
		return () => element?.removeEventListener(MENU_EVENT, open);
	}, [root, onOpenChange]);
	if (asked === undefined) return null;
	const { copy, paste, x, y } = asked.request;
	const actions = actionsOf(asked.address);
	const groups: readonly ActionGroup[] = [
		{
			title: t("clipboard"),
			entries: [
				...(copy === undefined ? [] : [{ kind: "run" as const, hook: "copy", label: t("copy"), run: copy }]),
				{ kind: "run", hook: "paste", label: t("paste"), run: paste },
			],
		},
		...(actions === undefined ? [] : [actions]),
	];
	return <PointMenu {...menu} groups={groups} popup={popup} x={x} y={y} />;
}
