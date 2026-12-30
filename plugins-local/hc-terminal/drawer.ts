// The terminal drawer and the two optional components that it calls. The copies are the parts that it uses
// of hc-start/dialog.tsx and hc-chat/box-contract.ts.

import { bool, num } from "@earendil-works/pi-roam/v1";
import { plugin } from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";
import { hcTerminalPlugin } from "./plugin.ts";

const here = plugin(hcTerminalPlugin.name);

/** The project's space id and live terminals on the same computer, from the page of the chat. */
export type DrawerProps = {
	readonly space: string;
	readonly agent?: { readonly address: string; readonly created: number };
	readonly shells: readonly { readonly address: string; readonly created: number; readonly name: string }[];
};

/** The terminal below a project chat. */
export const Drawer = here.component<DrawerProps>("drawer");

/** One choice per project, also when the agent changes. */
export const DrawerOpen = here.pageSlot<boolean>("drawer-open", {
	initial: false,
	stored: { version: 1, schema: bool() },
});

/** Leave room for the chat and keep the tab bar reachable. */
export const HEIGHT = { min: 15, max: 80 };

/** The share of the page taken by the terminal, in percent, for this browser. */
export const DrawerHeight = here.pageSlot<number>("drawer-height", {
	initial: 35,
	stored: { version: 1, schema: num(HEIGHT) },
});

/** The shell-only part of the dialog: calls startShell once with a fresh order id and no form. */
export const StartShell = plugin("tenant.hc-start").component<{
	readonly ask: { readonly kind: "shell"; readonly address: string; readonly created: number; readonly side: "tab" };
	readonly onStarted: (address: string) => void;
	readonly onRefused: (why: string) => void;
	readonly onEnded: (addresses: readonly string[]) => void;
	readonly onClose: () => void;
}>("dialog");

/** The chat's own draft, never a send. */
export const ToBox = plugin("tenant.hc-chat").component<{
	/** The chat that the text is for; an older `tenant.hc-chat` takes the one used last. */
	readonly address?: string;
	readonly children: (
		box:
			| {
					readonly chat: string | undefined;
					readonly put: (
						text: string,
						onSaid: (said: { readonly isIn: boolean; readonly words: string }) => void,
					) => void;
			  }
			| undefined,
	) => ReactNode;
}>("to-box");
