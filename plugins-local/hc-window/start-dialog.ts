// The sheets, the form and the questions of `tenant.hc-start`, which write to hc, and what its start page chooses first.
// The contract is that of its `dialog.tsx` and `hold.ts`, written down again: a plugin cannot import from another one.
// Without that plugin there is no component.

import { plugin } from "@earendil-works/pi-roam/v1/web";

/**
 * What the window asks for, by the addresses and ids of hc and Herdr. `created`: the start of the terminal that the
 * window shows, so nothing happens to another one that has the address now.
 */
export type Ask =
	/** Every action of a terminal: its name, its pin, its place. */
	| { readonly kind: "terminal"; readonly address: string }
	| { readonly kind: "close"; readonly address: string }
	/** Ends a terminal at once when only a plain shell runs in it now, else with the question of `close`. */
	| { readonly kind: "close-by-key"; readonly address: string; readonly created: number }
	/** Starts a shell beside a terminal, or in a new `tab` after its own, at once and without a form. It shows nothing. */
	| {
			readonly kind: "shell";
			readonly address: string;
			readonly created: number;
			readonly side: "right" | "down" | "tab";
	  }
	/** Marks the turn that shows here as looked at, at once. */
	| { readonly kind: "seen"; readonly address: string; readonly turn: number }
	| { readonly kind: "split"; readonly address: string; readonly side: "right" | "down" }
	/** `name`: what this page calls the tab, for the title only. */
	| { readonly kind: "rename-tab"; readonly tab: string; readonly name?: string }
	| { readonly kind: "close-tab"; readonly tab: string; readonly name?: string }
	| { readonly kind: "new-tab"; readonly space: string }
	/** Starts a shell in the home folder of a machine (`null`: this one), in a new space: at once and without a form. */
	| { readonly kind: "new-shell"; readonly machine: string | null }
	/** The form for a new space with an agent. `machine`: the one that is chosen at first. */
	| { readonly kind: "new-agent"; readonly machine: string | null };

/** The sheet, form or question for `ask`. */
export const StartDialog = plugin("tenant.hc-start").component<{
	readonly ask: Ask;
	/** The person started a terminal here. */
	readonly onStarted: (address: string) => void;
	/** A `shell` or a `new-shell` did not start, or nobody knows it: why, in the person's language. */
	readonly onRefused: (why: string) => void;
	/** These terminals ended here, or may have. */
	readonly onEnded: (addresses: readonly string[]) => void;
	readonly onClose: () => void;
}>("dialog");

/** The choice of the start page: a machine (`null`: this computer), a space by its id, and a program. */
export const LastChoice = plugin("tenant.hc-start").pageSlot<{
	readonly machine: string | null;
	readonly space: string | null;
	readonly program: string;
}>("last-choice", { initial: { machine: null, space: null, program: "shell" } });

/** The word of the start page for a space that does not exist yet. */
export const NEW_SPACE = "/new";

/** The buttons for a first terminal. `opens`: whether a shell opens without a press when hc never had a terminal. */
export const FirstTerminal = plugin("tenant.hc-start").component<{ readonly opens: boolean }>("first-terminal");
