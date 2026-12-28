// The one page slot through which other plugins send toasts to `tenant.toasts`.
// Every value is plain data (`SlotValue`), so a plugin reload never keeps old code.

import { plugin } from "@earendil-works/pi-roam/v1/web";
import { toastsPlugin } from "./plugin.ts";

/** How urgent a toast is and how long it stays: `new` 12 s, `done` 6 s, `failed` until closed. */
export type ToastKind = "new" | "done" | "failed";

/** Where the toast's action leads, in this page. */
export type ToastLink = {
	/** An in-page Pi Roam page address starting with `/` (built with `homePath` or `useLinks`). */
	readonly path: string;
	/** The link's label; defaults to "Open". */
	readonly label?: string;
};

/** Who sent the toast. */
export type ToastSource = {
	/** Shown in capitals on the top line, for example "Artifactr" -> "ARTIFACTR · NEW". */
	readonly name: string;
	/** Icon name (`description`, `how_to_vote`, `info`, `check`, `error`, `warning`); unknown names fall back to `info`. */
	readonly icon: string;
};

/** One toast sent by another plugin. */
export type Toast = {
	/** Non-empty id starting with the sender's name. Updating keeps it; closed ids (last 500) stay suppressed until reload. */
	readonly id: string;
	readonly source: ToastSource;
	readonly title: string;
	/** Optional second line under the title. */
	readonly body?: string;
	readonly kind: ToastKind;
	/** Optional short word after the source name (for example "Waiting" -> "WALKR · WAITING"); defaults to `kind`. */
	readonly tag?: string;
	/** Optional in-page link for the action button. */
	readonly link?: ToastLink;
};

/** Page slot `tenant.toasts.items` holding active toasts shared across plugins. */
export const ToastItems = plugin(toastsPlugin.name).pageSlot<readonly Toast[]>("items", { initial: [] });
