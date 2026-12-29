// The menu of a right click in a terminal: Copy with a selection, and Paste for a person who types into it.

import { Menu, useMessages, usePopup } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, type RefObject, useMemo, useState } from "react";
import { messages } from "./messages.ts";

/** What the menu offers; `undefined`: not now. Each runs in the click itself: a browser allows the clipboard only there. */
export type TerminalMenuActions = {
	readonly copy: (() => void) | undefined;
	readonly paste: (() => void) | undefined;
};

/** The menu, and what opens it at a point of the window. `field` gets the focus when it closes. */
export function useTerminalMenu(
	{ copy, paste }: TerminalMenuActions,
	field: RefObject<HTMLElement | null>,
): { readonly menu: ReactNode; readonly open: (at: { readonly x: number; readonly y: number }) => boolean } {
	const { t } = useMessages(messages);
	const popup = usePopup();
	const [at, setAt] = useState({ x: 0, y: 0 });
	const anchor = useMemo(() => ({ getBoundingClientRect: () => DOMRect.fromRect(at) }), [at]);
	return {
		open: (next) => {
			if (copy === undefined && paste === undefined) return false;
			setAt(next);
			popup.onOpenChange(true);
			return true;
		},
		menu: (
			<Menu.Root popup={popup}>
				<Menu.Portal>
					<Menu.Positioner align="start" anchor={anchor} side="bottom">
						<Menu.Popup data-terminal-menu="" finalFocus={() => field.current ?? true}>
							{copy === undefined ? null : (
								<Menu.Item data-terminal-act="copy" onClick={copy}>
									{t("copy")}
								</Menu.Item>
							)}
							{paste === undefined ? null : (
								<Menu.Item data-terminal-act="paste" onClick={paste}>
									{t("paste")}
								</Menu.Item>
							)}
						</Menu.Popup>
					</Menu.Positioner>
				</Menu.Portal>
			</Menu.Root>
		),
	};
}
