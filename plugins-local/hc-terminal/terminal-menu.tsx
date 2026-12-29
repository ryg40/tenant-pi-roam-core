// The menu of a right click in a terminal: Copy with a selection, and Paste. A page around the terminal that has a menu
// of its own for it (`tenant.hc-window`) takes `MENU_EVENT`, and offers the two there.

import { Menu, type PopupRootProps, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useMemo } from "react";
import { messages } from "./messages.ts";

/** The event of a right click, on the page of the terminal. When it is cancelled, the terminal opens no menu. */
export const MENU_EVENT = "hc-terminal-menu";

/** What a menu needs: the place in the window, and what it offers. */
export type MenuRequest = {
	readonly x: number;
	readonly y: number;
	/** `undefined`: nothing is selected. */
	readonly copy: (() => void) | undefined;
	/** Reads the clipboard: the browser allows it only in the click itself. */
	readonly paste: () => void;
};

/** The menu for `request`, with the open state `popup`. `finalFocus`: what gets the focus when it closes. */
export function TerminalMenu({
	request: { x, y, copy, paste },
	popup,
	finalFocus,
}: {
	readonly request: MenuRequest;
	readonly popup: PopupRootProps<object>["popup"];
	readonly finalFocus: () => HTMLElement | boolean;
}) {
	const { t } = useMessages(messages);
	const anchor = useMemo(() => ({ getBoundingClientRect: () => DOMRect.fromRect({ x, y }) }), [x, y]);
	return (
		<Menu.Root popup={popup}>
			<Menu.Portal>
				<Menu.Positioner align="start" anchor={anchor} side="bottom">
					<Menu.Popup data-hc-terminal-menu="" finalFocus={finalFocus}>
						{copy === undefined ? null : (
							<Menu.Item data-hc-act="copy" onClick={copy}>
								{t("copy")}
							</Menu.Item>
						)}
						<Menu.Item data-hc-act="paste" onClick={paste}>
							{t("paste")}
						</Menu.Item>
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	);
}
