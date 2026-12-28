// What servr's page asks of the plugin instead of its window and its server.

import type { Cell } from "servr:configuratr/matrix.ts";
import { samePlain } from "../../same-plain.ts";
import type { BackSaveResult, ExtraData, InventoryData, Source } from "./types.ts";

/** Page-level toast content for a backup restore outcome (also shown when its panel closed before the reply). */
export function restoreNotice(
	fileLabel: string,
	answer: BackSaveResult,
): { readonly kind: "saved" | "partial" | "unchanged"; readonly note: string; readonly reload?: boolean } {
	if (!answer.ok) {
		return {
			kind: "partial",
			note: answer.unknown ? `${fileLabel}: ${answer.message}` : `${fileLabel}: Refused: ${answer.message}`,
			reload: answer.unknown,
		};
	}
	if (answer.problem !== null) {
		const backup = answer.backup ? ` Backup copy: ${answer.backup}.` : "";
		return {
			kind: "partial",
			note: `${fileLabel}: Not all of it was saved: ${answer.problem}${backup}`,
			reload: true,
		};
	}
	return {
		kind: answer.changed ? "saved" : "unchanged",
		note: answer.changed
			? `Saved.${answer.backup ? ` Backup copy: ${answer.backup}.` : ""} A new session of the harness gets the change.`
			: "Nothing changed.",
	};
}

/** Whether a cell's underlying value or editability changed between two snapshots. */
export function cellChanged(a: Cell | null, b: Cell | null): boolean {
	if (a === b) return false;
	if (a === null || b === null) return true;
	return !samePlain(a.value, b.value) || !samePlain(a.access, b.access);
}

/** Svelte context key holding this mount's state (isolates concurrent panes). */
export const MOUNT = Symbol("mount");

/** Per-mount runtime state held beside each frame (multiple panes may exist concurrently). */
export type MountState = {
	readonly source: Source;
	readonly initialSection: string | null;
	readonly marked: unknown;
	update?: (data: InventoryData, extra: ExtraData, goodRead?: boolean) => void;
	reveal?: (id: string) => void;
};

export function registerMount(
	state: MountState,
	frame: HTMLElement,
	update: (data: InventoryData, extra: ExtraData, goodRead?: boolean) => void,
	reveal: (id: string) => void,
	onKeyDown: (event: KeyboardEvent) => void,
): () => void {
	state.update = update;
	state.reveal = reveal;
	const root = frame.getRootNode();
	root.addEventListener("keydown", onKeyDown as EventListener);
	return () => {
		root.removeEventListener("keydown", onKeyDown as EventListener);
		if (state.update === update) state.update = undefined;
		if (state.reveal === reveal) state.reveal = undefined;
	};
}

/** Looks up an element by id inside the shadow root of `node`. */
export function byId(node: Node | undefined, id: string): HTMLElement | null {
	const root = node?.getRootNode();
	if (root instanceof ShadowRoot || root instanceof Document) return root.getElementById(id);
	return null;
}

/** True when keyboard focus is on an element outside this shadow root (e.g. a chat input or terminal beside the pane). */
export function isFocusedOutside(node: Node): boolean {
	const root = node.getRootNode();
	const active = document.activeElement;
	if (active === null || active === document.body) return false;
	return root instanceof ShadowRoot ? active !== root.host : !root.contains(active);
}

/** True when focus is inside `node` or dropped to `document.body` (never while focus is outside this shadow root). */
export function isFocusedInOrBody(node: Node): boolean {
	if (isFocusedOutside(node)) return false;
	const root = node.getRootNode();
	const active = root instanceof ShadowRoot ? root.activeElement : document.activeElement;
	return active === null || active === document.body || node.contains(active);
}

/** Moves focus into `target` (adding `tabindex="-1"` when needed) without jumping the scroll position. */
export function focusTarget(target: HTMLElement | null): void {
	if (target === null) return;
	if (!target.hasAttribute("tabindex") && target.tabIndex < 0) target.tabIndex = -1;
	target.focus({ preventScroll: true });
}

/** Opens a modal sheet dialog inside `.frame` instead of the viewport top layer, saving and restoring focus. */
export function openDialog(dialog: HTMLDialogElement): void {
	const root = dialog.getRootNode();
	const previous = root instanceof ShadowRoot ? root.activeElement : null;
	dialog.classList.add("cfm-modal");
	if (!dialog.open) dialog.show();
	if (!dialog.hasAttribute("tabindex")) dialog.tabIndex = -1;
	if (!isFocusedOutside(dialog)) {
		const target = dialog.querySelector<HTMLElement>("button:not(:disabled), [href], input:not(:disabled)");
		(target ?? dialog).focus({ preventScroll: true });
	}
	dialog.addEventListener(
		"close",
		() => {
			dialog.classList.remove("cfm-modal");
			if (!isFocusedOutside(dialog) && previous instanceof HTMLElement && previous.isConnected) {
				previous.focus({ preventScroll: true });
			}
		},
		{ once: true },
	);
}
