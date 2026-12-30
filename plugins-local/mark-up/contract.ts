// The place in the message box of a chat that this plugin fills: a copy of `picture-tool.ts` of `tenant.hc-chat`. Pi Roam
// binds the two by their name, so a change there needs the same change here.

import { plugin } from "@earendil-works/pi-roam/v1/web";

/** What stands beside the picture of a message. */
export const PictureTool = plugin("tenant.hc-chat").component<{
	readonly picture: File;
	/**
	 * Puts `picture` in the place of the one beside the text once it is on the Pi. `note` stays with it, and goes to the
	 * agent between the text and the picture; "" is no new note.
	 */
	readonly onDone: (picture: File, note: string) => void;
	/** The person is at work in the tool: it stays with `picture` until `onClose`, whatever comes of the message. */
	readonly onOpen: () => void;
	/** The person is back from the tool, with another picture or without one. */
	readonly onClose: () => void;
}>("picture-tool");
