// When a new agent takes over, keep the open chat while the person is using it.

import type { useHost } from "@earendil-works/pi-roam/v1/web";
import { chatStore } from "./chat-store.ts";
import { isBlank, isPictureInWork } from "./draft.ts";
import { hasKeptAnswers, hasUnsettledAnswer } from "./picks.ts";

type PageHost = ReturnType<typeof useHost>;

/** Whether `address` (`""` for the inbox) stays on screen under `found`. */
export function staysOn(
	address: string,
	found: readonly string[],
	host: PageHost,
	person: string,
	root: HTMLElement | null,
): boolean {
	if (address !== "" && found.includes(address)) return true;
	return (address !== "" || root !== null) && isHeld(address, host, person, root);
}

/** One rule for inbox (`address === ""`) and thread: focus in this page, open answer, or work on the thread. */
export function isHeld(address: string, host: PageHost, person: string, root: HTMLElement | null): boolean {
	if (isFieldFocused(root) || hasUnsettledAnswer(host, address)) return true;
	if (address === "") return false;
	return (
		hasKeptAnswers(host, person, address) ||
		isPictureInWork(host, address) ||
		!isBlank(chatStore(host, person, address).read())
	);
}

function isFieldFocused(root: HTMLElement | null): boolean {
	const active = document.activeElement;
	if (!root?.contains(active)) return false;
	return (
		active instanceof HTMLInputElement ||
		active instanceof HTMLTextAreaElement ||
		active instanceof HTMLSelectElement ||
		(active instanceof HTMLElement && active.isContentEditable)
	);
}
