// The texts of the toasts area.

import { toastsPlugin } from "./plugin.ts";

/** The plugin's texts. */
export const messages = toastsPlugin.messages({
	en: {
		close: "Close",
		done: "Done",
		failed: "Failed",
		more: (count: number) => `${count} more`,
		new: "New",
		notifications: "Notifications",
		open: "Open",
	},
});
