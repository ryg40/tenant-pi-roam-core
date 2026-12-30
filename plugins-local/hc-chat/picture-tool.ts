// The place beside the picture of a message that another plugin can fill, such as with a button for an editor. It has its
// own copy of this contract. Without such a plugin the message box shows nothing of it.

import { plugin } from "@earendil-works/pi-roam/v1/web";
import { hcChatPlugin } from "./plugin.ts";

export const PictureTool = plugin(hcChatPlugin.name).component<{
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
