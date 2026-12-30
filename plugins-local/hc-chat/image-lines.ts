// The pictures of a message, as the chat pane of Herdr writes them: the message ends with one line `[image: <path>]`
// for each. The bridge gives and takes these lines as text.

import type { Draft } from "./chat-store.ts";

/** The name that Herdr's chat pane, and this plugin, give to a kept picture. */
const NAME = String.raw`img-[0-9]{1,16}-[0-9A-Za-z]{6}(?:-[A-Za-z0-9._-]{1,40})?\.(?:png|jpg|webp|gif)`;

/** Whether `text` is such a name. */
export function isImageName(text: string): boolean {
	return imageName.test(text);
}

/** The absolute path of a kept picture. */
export const IMAGE_PATH = String.raw`^/(?:[^\]\r\n]*/)?${NAME}$`;

const imageName = new RegExp(`^${NAME}$`);

/** How many pictures one message shows, as in Herdr's chat pane. */
const IMAGES_SHOWN = 3;

const imageLine = new RegExp(String.raw`^\[image: (/(?:[^\]\r\n]*/)?${NAME})\]$`);

/** A message as the owner reads it: its text without the last lines that name pictures, and their paths. Lines above the limit stay text. */
export function splitImages(message: string): { readonly text: string; readonly images: readonly string[] } {
	const lines = message.trimEnd().split("\n");
	const images: string[] = [];
	while (images.length < IMAGES_SHOWN) {
		const path = pathOf(lines.at(-1));
		if (path === undefined) break;
		images.unshift(path);
		lines.pop();
	}
	return images.length === 0 ? { text: message, images } : { text: lines.join("\n").trimEnd(), images };
}

/** The message as it goes out: its text, the note of its picture, and the picture, each after a blank line as in Herdr's chat pane. */
export function withImage({ text, image, note = "" }: Pick<Draft, "text" | "image" | "note">): string {
	if (image === undefined) return text;
	return [text, note, `[image: ${image}]`].filter((part) => part.trim() !== "").join("\n\n");
}

function pathOf(line: string | undefined): string | undefined {
	return imageLine.exec(line ?? "")?.[1];
}
