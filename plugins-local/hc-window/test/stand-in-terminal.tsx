// A stand-in for the page of `tenant.hc-terminal` that treats the keyboard as the real one does in a pane: it takes no
// focus and no stray key by itself, keeps Ctrl with a letter, and leaves the keys of commands alone. It notes the keys
// that each terminal got while its state is "live", and the terminals on which something was dropped. After a key that went
// nowhere it takes none until it gets the focus again.

import { collectedByKey, defineFacet } from "@earendil-works/pi-roam/v1";
import {
	type AppProps,
	appView,
	CommandScope,
	plugin,
	TerminalIcon,
	useCommandTakes,
	useRegistry,
} from "@earendil-works/pi-roam/v1/web";
import { CodingRailSections } from "@earendil-works/pi-roam/v1/web/coding";
import { type HomeCodingProps, HomeParts } from "@earendil-works/pi-roam/v1/web/home";
import { useLayoutEffect, useRef } from "react";
import { windowRoute } from "../hold.ts";
import { messages } from "../messages.ts";
import type { Terminal } from "../own.ts";

/** The keys that each terminal got. A test empties it at its start. */
export const typed: Record<string, string[]> = {};

/** The terminals that start as "connecting"; the test sets the attribute to "live". A test empties it at its start. */
export const connecting = new Set<string>();

/** The terminals on which something was dropped. A test empties it at its start. */
export const dropped: string[] = [];

/** The page of a terminal, as far as the keyboard goes. */
function StandInTerminal(props: AppProps<string | undefined>) {
	return (
		<CommandScope keeps="control-keys">
			<Field {...props} />
		</CommandScope>
	);
}

function Field({ route }: AppProps<string | undefined>) {
	const address = route.value ?? "";
	const field = useRef<HTMLTextAreaElement>(null);
	const takes = useCommandTakes();
	// It is live from its first frame, so it listens before that.
	useLayoutEffect(() => {
		const input = field.current!;
		let isCutOff = false;
		const take = (event: KeyboardEvent) => {
			const { key, ctrlKey } = event;
			if (["Alt", "Control", "Shift"].includes(key) || takes(event)) return;
			if (ctrlKey) event.preventDefault();
			if (isCutOff) return;
			if (input.closest('[data-hc-terminal-state="live"]') === null) {
				isCutOff = true;
				input.blur();
				input.dispatchEvent(new Event("hc-terminal-cut-off", { bubbles: true }));
				return;
			}
			typed[address] = [...(typed[address] ?? []), ctrlKey ? `Ctrl+${key}` : key];
		};
		const choose = () => {
			isCutOff = false;
		};
		input.addEventListener("keydown", take);
		input.addEventListener("focus", choose);
		return () => {
			input.removeEventListener("keydown", take);
			input.removeEventListener("focus", choose);
		};
	}, [address, takes]);
	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: the real page takes files anywhere on it too.
		<div
			data-hc-terminal={address}
			data-hc-terminal-state={connecting.has(address) ? "connecting" : "live"}
			onDrop={(event) => {
				event.preventDefault();
				dropped.push(address);
			}}
		>
			<textarea aria-label={address} ref={field} />
		</div>
	);
}

/** Home and Coding, as far as the window adds parts to them. */
export const home = defineFacet((host) => {
	host.serve(CodingRailSections, { compose: (table) => table.flatMap(({ value }) => value) });
	host.serve(HomeParts, { compose: (table, { report }) => collectedByKey(table, (part) => part.part, report) });
});

/** The parts that tell Home where Coding leads, as plugins contributed them. */
export function CodingParts(props: HomeCodingProps) {
	const parts = [...(useRegistry(HomeParts)?.values() ?? [])];
	return parts.map(({ value }) => (value.slot === "coding" ? <value.component key={value.part} {...props} /> : null));
}

/** The plugin with that page. */
export const terminals = defineFacet((_host, self) => {
	appView(self, {
		id: plugin("tenant.hc-terminal").app("terminal"),
		title: messages.message("title"),
		icon: TerminalIcon,
		component: StandInTerminal,
		route: windowRoute,
		listed: false,
	});
});

/** A live terminal with an idle agent. */
export function terminal(address: string, change: Partial<Terminal> = {}): Terminal {
	return {
		address,
		name: "",
		group: "idle",
		failed: false,
		pinned: false,
		title: address,
		program: "sh",
		role: "",
		folder: "/work",
		parent: "",
		created: 0,
		since: null,
		turn: 0,
		...change,
	};
}
