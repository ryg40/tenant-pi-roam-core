// A paste for which the page reads the clipboard itself: Paste in the key row and in the menu, a paste event without any
// data, and Ctrl+V on a Mac, where the browser gives no paste for it. What the person types meanwhile comes behind it. The
// browser can ask the person first, so a read can take long, or no end.

import { type RefObject, useRef, useState } from "react";
import type { TerminalSession, UnderWay } from "./terminal-session.ts";

/** How long a read may take: then nothing of it is typed any more, and the terminal is cut off. */
const READ_MS = 30_000;

/** The same for Ctrl+V: then the program gets the key, and what waits behind it. */
const KEY_READ_MS = 5_000;

/** A read that takes longer than this is told: a fast one shows nothing. */
const TOLD_AFTER_MS = 500;

/** Pastes into the session of that time. `reading`: a read takes so long that the page tells of it. */
export function useClipboardRead(
	session: RefObject<TerminalSession | undefined>,
	{
		onRead,
		onRefused,
	}: {
		/** Gets what the clipboard holds, and its place in the terminal. */
		readonly onRead: (read: string | File, into: UnderWay) => void;
		readonly onRefused: () => void;
	},
) {
	/** The reads that are told. */
	const told = useRef(new Set<UnderWay>());
	const [reading, setReading] = useState(false);
	/** Follows the read for `into`, `ms` long at most. The answer ends it: `false` when it was over already. */
	const follow = (into: UnderWay, ms: number, onLimit: () => void): (() => boolean) => {
		let isOver = false;
		const late = setTimeout(() => {
			told.current.add(into);
			setReading(true);
		}, TOLD_AFTER_MS);
		const limit = setTimeout(() => {
			if (done()) onLimit();
		}, ms);
		const done = () => {
			if (isOver) return false;
			isOver = true;
			// It holds what was read, and the signal lives as long as the session.
			into.cancelled.removeEventListener("abort", done);
			clearTimeout(late);
			clearTimeout(limit);
			told.current.delete(into);
			setReading(told.current.size > 0);
			return true;
		};
		into.cancelled.addEventListener("abort", done);
		return done;
	};
	const paste = () => {
		const into = session.current?.reserve();
		if (into === undefined) return;
		const done = follow(into, READ_MS, () => into.typePart(""));
		readClipboard().then(
			(read) => {
				if (done()) onRead(read, into);
			},
			() => {
				if (!done()) return;
				into.typePart("");
				onRefused();
			},
		);
	};
	/** Ctrl+V as `bytes`: gives the program a picture of the clipboard, else the key. `false`: the key goes as each other. */
	const pressCtrlV = (bytes: Uint8Array, app: string): boolean => {
		if (navigator.clipboard?.read === undefined) return false;
		// Safari, and with it the app for the Mac, asks at each read. In a shell or an editor Ctrl+V is no paste.
		if (app === "" && navigator.vendor.startsWith("Apple")) return false;
		const into = session.current?.reserve();
		if (into === undefined) return true;
		const press = () => into.press(bytes);
		const done = follow(into, KEY_READ_MS, press);
		readPicture().then(
			(picture) => {
				if (!done()) return;
				if (picture === undefined) press();
				else onRead(picture, into);
			},
			() => {
				if (done()) press();
			},
		);
		return true;
	};
	return { reading, paste, pressCtrlV };
}

/** What the clipboard holds: a text, or a picture when there is no text. Rejects without the right to read. */
async function readClipboard(): Promise<string | File> {
	// Only a secure page has a clipboard to read, and not each browser reads more than text.
	if (navigator.clipboard?.read === undefined) return await navigator.clipboard.readText();
	const items = await navigator.clipboard.read();
	const text = textOf(items);
	if (text !== undefined) return await (await text.getType("text/plain")).text();
	return (await pictureOf(items)) ?? "";
}

/** The picture that the clipboard holds without a text: the text itself is not read. */
async function readPicture(): Promise<File | undefined> {
	const items = await navigator.clipboard.read();
	return textOf(items) === undefined ? await pictureOf(items) : undefined;
}

function textOf(items: readonly ClipboardItem[]): ClipboardItem | undefined {
	return items.find(({ types }) => types.includes("text/plain"));
}

async function pictureOf(items: readonly ClipboardItem[]): Promise<File | undefined> {
	for (const item of items) {
		const type = item.types.find((each) => each.startsWith("image/"));
		if (type !== undefined)
			return new File([await item.getType(type)], `image.${type.slice(6).split("+")[0]}`, { type });
	}
	return undefined;
}
