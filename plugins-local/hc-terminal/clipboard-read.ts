// A paste for which the page reads the clipboard itself: Paste in the key row, and a paste event without any data. What
// the person types meanwhile comes behind it. The browser can ask the person first, so a read can take long, or no end.

import { type RefObject, useRef, useState } from "react";
import type { TerminalSession, UnderWay } from "./terminal-session.ts";

/** How long a read may take: then nothing of it is typed any more, and the terminal is cut off. */
const READ_MS = 30_000;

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
	const paste = () => {
		const into = session.current?.reserve();
		if (into === undefined) return;
		const late = setTimeout(() => {
			told.current.add(into);
			setReading(true);
		}, TOLD_AFTER_MS);
		const limit = setTimeout(() => into.typePart(""), READ_MS);
		const done = () => {
			// It holds what was read, and the signal lives as long as the session.
			into.cancelled.removeEventListener("abort", done);
			clearTimeout(late);
			clearTimeout(limit);
			told.current.delete(into);
			setReading(told.current.size > 0);
		};
		into.cancelled.addEventListener("abort", done);
		readClipboard().then(
			(read) => {
				if (into.cancelled.aborted) return;
				done();
				onRead(read, into);
			},
			() => {
				if (into.cancelled.aborted) return;
				into.typePart("");
				onRefused();
			},
		);
	};
	return { reading, paste };
}

/** What the clipboard holds: a text, or a picture when there is no text. Rejects without the right to read. */
async function readClipboard(): Promise<string | File> {
	// Only a secure page has a clipboard to read, and not each browser reads more than text.
	if (navigator.clipboard?.read === undefined) return await navigator.clipboard.readText();
	const items = await navigator.clipboard.read();
	const text = items.find(({ types }) => types.includes("text/plain"));
	if (text !== undefined) return await (await text.getType("text/plain")).text();
	for (const item of items) {
		const type = item.types.find((each) => each.startsWith("image/"));
		if (type !== undefined)
			return new File([await item.getType(type)], `image.${type.slice(6).split("+")[0]}`, { type });
	}
	return "";
}
