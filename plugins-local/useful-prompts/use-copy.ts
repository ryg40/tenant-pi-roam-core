// The way of a text to the clipboard, and what the page says about it.

import { useEffect, useRef, useState } from "react";

/** How long a button says that it copied. */
const COPIED_MS = 2_000;

/** The last copy: of the entry with this name. */
export type Copied = {
	readonly name: string;
	/** `refused`: the browser gives a clipboard only on https and on this computer itself. */
	readonly kind: "done" | "refused";
};

/**
 * Copies a text, and tells for a moment that it did. A refusal stays until the next copy or the third part, which ends it;
 * `onRefused` gets its text. A refusal takes the focus, so one that comes late says nothing: the person did something else
 * by then. That is a newer copy, the third part, or another value of `shown` than at the start of the copy.
 */
export function useCopy(
	onRefused: (name: string, text: string) => void,
	shown: () => unknown,
): readonly [Copied | undefined, (name: string, text: string) => void, () => void] {
	const [copied, setCopied] = useState<Copied>();
	/** Another number for each copy and each end: a copy whose number is an older one is past. */
	const newest = useRef(0);
	useEffect(() => {
		if (copied?.kind !== "done") return;
		const timer = setTimeout(() => setCopied(undefined), COPIED_MS);
		return () => clearTimeout(timer);
	}, [copied]);
	const copy = async (name: string, text: string) => {
		newest.current += 1;
		const mine = newest.current;
		const shownBefore = shown();
		// Not there on a page without TLS.
		const { clipboard } = navigator as Partial<Navigator>;
		const isDone = await (clipboard?.writeText(text) ?? Promise.reject(new Error("no clipboard"))).then(
			() => true,
			() => false,
		);
		if (!isDone && (newest.current !== mine || shown() !== shownBefore)) return;
		setCopied({ name, kind: isDone ? "done" : "refused" });
		if (!isDone) onRefused(name, text);
	};
	const endRefusal = () => {
		newest.current += 1;
		setCopied((now) => (now?.kind === "refused" ? undefined : now));
	};
	return [copied, copy, endRefusal];
}
