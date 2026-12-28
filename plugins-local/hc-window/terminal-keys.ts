// The keys of Herdr that act on the terminal with the keyboard: split, close, new tab, the way to the terminal beside it,
// swap and zoom. Both pages of this plugin use them. They are always handled, also when nothing can come of them: else the
// program or the browser would get the key, and a second Ctrl+Shift+W would close the window of the browser. A notice says
// why nothing came of a key when the person cannot see it. After a split, a close or a new tab no terminal has the keyboard
// then: the person types on for a new shell, or for none. The other keys leave it where it is. While the person uses the
// panel beside the terminals, all of them do nothing.

import { useCommand, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { PaneDirection } from "@earendil-works/pi-roam/v1/web/layout";
import {
	CloseTerminal,
	GoBeside,
	NewTab,
	SplitDown,
	SplitRight,
	SwapBeside,
	TypeFirstKey,
	ZoomView,
} from "./commands.ts";
import type { KeyboardAndDialogs } from "./dialogs.tsx";
import { messages } from "./messages.ts";
import { DIRECTIONS } from "./neighbours.ts";
import type { Place } from "./places.ts";

/** What the keys do with the views of a page. An answer is why nothing came of the key, when the person cannot see it. */
export type ViewKeys = {
	/** Goes to the terminal beside the one in use, if there is one. */
	readonly go: (direction: PaneDirection) => void;
	readonly swap: (direction: PaneDirection) => string | undefined;
	readonly zoom: () => string | undefined;
};

/** Handles the keys for `inUse`, the terminal that has the keyboard. `old`: why what the page shows is not the state now. */
export function useTerminalKeys(
	inUse: Place | undefined,
	old: string | undefined,
	{ asking, canAsk, onAsk, onCannot, onSaid, keyboard }: KeyboardAndDialogs,
	{ go, swap, zoom }: ViewKeys,
): void {
	// Also while a new terminal starts: a second split starts nothing, and its key ended the wait (`early-text.ts`).
	const used = asking || keyboard.released ? undefined : inUse;
	/** Asked at each key: the focus moves without a render. */
	const place = () => (keyboard.usesPanel() ? undefined : used);
	const { t } = useMessages(messages);
	const cannot = old ?? (canAsk ? undefined : `${t("noPlugin", "tenant.hc-start")}.`);
	const start = (side: "right" | "down" | "tab") => () => {
		const at = place();
		if (at === undefined) return;
		// A terminal without a place in Herdr has no pane to split and no space for a tab.
		const why = cannot ?? (at.space.kind === "space" ? undefined : t(side === "tab" ? "noTabPlace" : "noPlace"));
		const { address, created } = at.terminal;
		if (why === undefined) onAsk({ kind: "shell", address, created, side });
		else onCannot(t("noShell", why));
	};
	useCommand(SplitRight, start("right"));
	useCommand(SplitDown, start("down"));
	useCommand(NewTab, start("tab"));
	for (const direction of DIRECTIONS) {
		// biome-ignore lint/correctness/useHookAtTopLevel: the directions are a fixed list, the same hooks every render.
		useCommand(GoBeside[direction], () => {
			if (place() === undefined) return;
			onSaid(undefined);
			go(direction);
		});
		// biome-ignore lint/correctness/useHookAtTopLevel: as above.
		useCommand(SwapBeside[direction], () => {
			if (place() !== undefined) onSaid(swap(direction));
		});
	}
	useCommand(ZoomView, () => {
		if (place() !== undefined) onSaid(zoom());
	});
	useCommand(CloseTerminal, () => {
		const at = place();
		if (at === undefined) return;
		const { address, created } = at.terminal;
		if (cannot === undefined) onAsk({ kind: "close-by-key", address, created });
		else onCannot(t("notClosed", cannot));
	});
	useCommand(TypeFirstKey, keyboard.typeFirst);
}
