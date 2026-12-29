// What a paste holds: the files of the browser's paste, and the clipboard as the page reads it itself, for Paste in the
// menu and the key row, and for Ctrl+V on a Mac, where the browser gives no paste.

import type { InputPlace } from "./terminal-session.ts";

/** How long a read for Paste may take: the browser may ask the person first, and what they type meanwhile waits. */
export const PASTE_READ_MS = 30_000;

/** The same for Ctrl+V: then it goes to the program. */
const KEY_READ_MS = 5_000;

/** The files of a paste. Text goes first, but not the names that a file manager adds to copied files. */
export function pastedFiles(data: DataTransfer): readonly File[] {
	if (data.files.length === 0) return [];
	const files = [...data.files];
	const lines = data
		.getData("text/plain")
		.split(/\r?\n/)
		.filter((line) => line.trim() !== "");
	return lines.every((line) => files.some(({ name }) => line === name || line.endsWith(`/${name}`))) ? files : [];
}

/** The clipboard's text, or its picture when it has no text. Rejects without the right to read, and after `limit` ms. */
export function readClipboard(limit: number): Promise<string | File> {
	const late = new Promise<never>((_, reject) => setTimeout(() => reject(new Error("not read in time")), limit));
	return Promise.race([clipboardNow(), late]);
}

async function clipboardNow(): Promise<string | File> {
	const { clipboard } = navigator;
	// Not each browser reads more than text.
	if (clipboard.read === undefined) return await clipboard.readText();
	const items = await clipboard.read();
	for (const item of items)
		if (item.types.includes("text/plain")) return await (await item.getType("text/plain")).text();
	for (const item of items) {
		const type = item.types.find((each) => each.startsWith("image/"));
		if (type !== undefined)
			return new File([await item.getType(type)], `image.${type.slice(6).split("+")[0]}`, { type });
	}
	return "";
}

/**
 * Ctrl+V as `bytes` on a Mac: a picture of the clipboard goes to `send` with the key's place in the input, anything else
 * leaves the program the key. `false`: the clipboard isn't read for it, and the key goes as each other.
 */
export function pressForPicture(
	bytes: Uint8Array,
	reserve: () => InputPlace | undefined,
	send: (files: readonly File[], place: InputPlace) => void,
): boolean {
	// Safari, and with it the app for the Mac, asks the person at each read: Cmd+V pastes the picture there.
	if (navigator.clipboard?.read === undefined || navigator.vendor.startsWith("Apple")) return false;
	const place = reserve();
	if (place === undefined) return false;
	readClipboard(KEY_READ_MS).then(
		(read) => (typeof read === "string" ? place.press(bytes) : send([read], place)),
		() => place.press(bytes),
	);
	return true;
}
