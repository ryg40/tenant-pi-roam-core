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

/** The line that a tool of the kit leaves in an old session in place of a picture, with the line ends around it. */
const removedLine = /\n?^\[removed: picture ([\w/+.-]+), (\d+) bytes, sha256 [0-9a-f]{16}\]$\n?/gm;

/**
 * A message as the owner reads it: its text without the last lines that name pictures, and their paths. Lines above the
 * limit stay text, and so do the lines of removed pictures among them.
 */
export function splitImages(message: string): { readonly text: string; readonly images: readonly string[] } {
	const lines = message.trimEnd().split("\n");
	const images: string[] = [];
	const removed: string[] = [];
	while (images.length < IMAGES_SHOWN) {
		const line = lines.at(-1) ?? "";
		const path = imageLine.exec(line)?.[1];
		if (path !== undefined) images.unshift(path);
		else if (line.search(removedLine) === 0) removed.unshift(line);
		else break;
		lines.pop();
	}
	if (images.length === 0) return { text: message, images };
	return { text: [lines.join("\n").trimEnd(), ...removed].filter((part) => part !== "").join("\n"), images };
}

/** The message as it goes out: its text, the note of its picture, and the picture, each after a blank line as in Herdr's chat pane. */
export function withImage({ text, image, note = "" }: Pick<Draft, "text" | "image" | "note">): string {
	if (image === undefined) return text;
	return [text, note, `[image: ${image}]`].filter((part) => part.trim() !== "").join("\n\n");
}

/** A picture that is no longer in the session. */
export type RemovedPicture = { readonly type: string; readonly bytes: number };

/** `text` in its order: each line in place of a removed picture as that picture, and the text between them as it is. */
export function splitRemoved(text: string): readonly (string | RemovedPicture)[] {
	const parts: (string | RemovedPicture)[] = [];
	let from = 0;
	for (const { 0: line, 1: type = "", 2: bytes, index } of text.matchAll(removedLine)) {
		if (index > from) parts.push(text.slice(from, index));
		parts.push({ type, bytes: Number(bytes) });
		from = index + line.length;
	}
	if (from < text.length) parts.push(text.slice(from));
	return parts;
}
