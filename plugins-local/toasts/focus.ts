// Focus handoff, restoration, and active-toast protection for `tenant.toasts`.

import type { StackToast } from "./queue.ts";

/** Whether closing a focused toast hands focus to the next toast/prior element, or leaves focus alone (Open). */
export type FocusHandoff = "handoff" | "leave";

type FocusTracker = { focus: boolean; priorFocus: HTMLElement | null; pendingFocusId: string | null };

/** Id of the toast card containing `el` inside `region`, or `undefined`. */
export function toastIdOf(region: HTMLElement | null, el: Element | null): string | undefined {
	return el !== null && region?.contains(el) ? el.closest<HTMLLIElement>("li[data-toast]")?.dataset.toast : undefined;
}

/** Ids of toasts currently under the pointer, focused, or being swiped (never displaced by a failure). */
export function readProtectedIds(region: HTMLElement | null, swipingIds: ReadonlySet<string>): ReadonlySet<string> {
	const ids = new Set(swipingIds);
	const hover = region?.querySelector<HTMLLIElement>("li[data-toast]:hover")?.dataset.toast;
	const focused = toastIdOf(region, document.activeElement);
	if (hover !== undefined) ids.add(hover);
	if (focused !== undefined) ids.add(focused);
	return ids;
}

/** Restores focus to the element held before entering toasts, or blurs an exiting control inside `region`. */
export function restorePriorFocus(region: HTMLElement | null, tracker: FocusTracker): void {
	const prior = tracker.priorFocus;
	tracker.priorFocus = null;
	if (prior?.isConnected) prior.focus();
	if (region?.contains(document.activeElement) && document.activeElement instanceof HTMLElement)
		document.activeElement.blur();
	if (!region?.contains(document.activeElement)) tracker.focus = false;
}

/** Moves or clears focus when a focused toast leaves the active stack. */
export function applyFocusHandoff(
	region: HTMLElement | null,
	before: readonly StackToast[],
	after: readonly StackToast[],
	mode: FocusHandoff,
	tracker: FocusTracker,
): void {
	const activeEl = document.activeElement;
	const focusedId = toastIdOf(region, activeEl);
	if (focusedId === undefined) return;
	const afterIds = new Set(after.filter((e) => !e.exiting).map((e) => e.toast.id));
	if (afterIds.has(focusedId)) return;
	tracker.pendingFocusId = null;
	if (mode === "leave") {
		tracker.priorFocus = null;
		tracker.focus = false;
		if (activeEl instanceof HTMLElement) activeEl.blur();
		return;
	}
	const prev = before.filter((e) => !e.exiting).map((e) => e.toast.id);
	const at = prev.indexOf(focusedId);
	const targetId =
		[...prev.slice(at + 1), ...prev.slice(0, Math.max(0, at)).reverse()].find((id) => afterIds.has(id)) ??
		afterIds.values().next().value;
	if (targetId === undefined) {
		restorePriorFocus(region, tracker);
		return;
	}
	const control = closeButtonOf(region, targetId);
	if (control !== null) control.focus();
	else tracker.pendingFocusId = targetId;
}

/** Close button inside toast `id`, or `null` if not currently mounted. */
export function closeButtonOf(region: HTMLElement | null, id: string): HTMLButtonElement | null {
	for (const li of region?.querySelectorAll<HTMLLIElement>("li") ?? [])
		if (li.dataset.toast === id) return li.querySelector<HTMLButtonElement>("button");
	return null;
}
