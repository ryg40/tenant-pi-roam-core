// The way of a text to the clipboard, and what the page says about it.

import { useEffect, useRef, useState } from "react";

/** How long a button says that it copied. */
const COPIED_MS = 2_000;

/** What a copy, or a text for the chat, is of: one entry, or these selected ones together with this request. */
export type TextOf =
	| { readonly kind: "entry"; readonly name: string }
	| { readonly kind: "together"; readonly names: readonly string[]; readonly request: string };

/** The last copy. */
export type Copied =
	| { readonly kind: "done"; readonly of: TextOf }
	/** The browser gives a clipboard only on https and on this computer itself. */
	| { readonly kind: "refused"; readonly of: TextOf; readonly text: string };

/** Whether `of` is the entry with this name. */
export function isEntry(of: TextOf | undefined, name: string): boolean {
	return of?.kind === "entry" && of.name === name;
}

/**
 * Copies a text, and tells for a moment that it did. A refusal stays until the next copy or the third part, which ends it.
 * It takes the focus, so one that comes after a newer copy or the third part says nothing: the person did something else.
 */
export function useCopy(): readonly [Copied | undefined, (of: TextOf, text: string) => void, () => void] {
	const [copied, setCopied] = useState<Copied>();
	/** Another number for each copy and each end: a copy whose number is an older one is past. */
	const newest = useRef(0);
	useEffect(() => {
		if (copied?.kind !== "done") return;
		const timer = setTimeout(() => setCopied(undefined), COPIED_MS);
		return () => clearTimeout(timer);
	}, [copied]);
	const copy = async (of: TextOf, text: string) => {
		newest.current += 1;
		const mine = newest.current;
		// Not there on a page without TLS.
		const { clipboard } = navigator as Partial<Navigator>;
		const isDone = await (clipboard?.writeText(text) ?? Promise.reject(new Error("no clipboard"))).then(
			() => true,
			() => false,
		);
		if (isDone) return setCopied({ kind: "done", of });
		if (newest.current !== mine) return;
		setCopied({ kind: "refused", of, text });
	};
	const endRefusal = () => {
		newest.current += 1;
		setCopied((now) => (now?.kind === "refused" ? undefined : now));
	};
	return [copied, copy, endRefusal];
}
