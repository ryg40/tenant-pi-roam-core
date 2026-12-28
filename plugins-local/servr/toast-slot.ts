// The page slot of `tenant.toasts` (`plugins-local/toasts/slot.ts`), declared here so this plugin sends arrival toasts
// without importing from another plugin.

import { plugin } from "@earendil-works/pi-roam/v1/web";

/** How urgent a toast is and how long it stays: `new` 12 s, `done` 6 s, `failed` until closed. */
export type ToastKind = "new" | "done" | "failed";

/** Where the toast's action leads, in this page. */
export type ToastLink = {
	readonly path: string;
	readonly label?: string;
};

/** Who sent the toast. */
export type ToastSource = {
	readonly name: string;
	readonly icon: string;
};

/** One toast sent to `tenant.toasts`. */
export type Toast = {
	readonly id: string;
	readonly source: ToastSource;
	readonly title: string;
	readonly body?: string;
	readonly kind: ToastKind;
	readonly tag?: string;
	readonly link?: ToastLink;
};

/** Page slot `tenant.toasts.items` holding active toasts shared across plugins. */
export const ToastItems = plugin("tenant.toasts").pageSlot<readonly Toast[]>("items", { initial: [] });
