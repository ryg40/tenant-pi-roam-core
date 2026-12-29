// What the page knows of who reads it and of its connection, and what it reads again and again.

import type { Context } from "@earendil-works/pi-roam/v1";
import { type Held, PageConnection, useAction, useMe, useRegistry } from "@earendil-works/pi-roam/v1/web";
import { startTransition, useEffect, useEffectEvent, useState } from "react";
import type { Docs, Not } from "./own.ts";
import { useShows } from "./route.ts";

/** The documents, held for an owner. */
export type HeldDocs = Held<typeof Docs>;

/** Whether the person is an owner. The server decides who may read; this only keeps others from a refused request. */
export function useOwner(): boolean {
	const me = useMe();
	return me?.kind === "person" && me.owner;
}

/** Whether the page has its connection to Pi: without it, what the page holds is old. */
export function useOnline(): boolean {
	return useRegistry(PageConnection) === "connected";
}

/** What a page that asks again and again has. */
export type Followed<T> = {
	/** The last answer. */
	readonly read: T | undefined;
	/** Why the last ask gave nothing: the server's reason, or the words of a failed call. */
	readonly problem: Not | string | undefined;
};

type Same = { readonly kind: "same" };

const NOTHING: Followed<never> = { read: undefined, problem: undefined };

/**
 * Asks at once and then each `everyMs` after the last answer, while the page shows; without `everyMs` it asks
 * nothing. Another `key` is another thing to read. `ask` gets the last answer and may say that it is still the `same`.
 * The way of `tenant.hc-files`.
 */
export function useFollowed<T extends { readonly kind: string }>(
	key: string,
	everyMs: number | undefined,
	ask: (last: T | undefined, ctx: Context) => Promise<T | Same | Not>,
): Followed<T> {
	const action = useAction();
	const [state, setState] = useState<{ readonly key: string; readonly followed: Followed<T> }>();
	const shows = useShows();
	const followedOf = () => (state?.key === key ? state.followed : NOTHING);
	// A page that shows again goes on from its last answer.
	const kept = useEffectEvent(followedOf);
	const askNow = useEffectEvent((last: T | undefined) => action.overlap((ctx) => ask(last, ctx)));
	useEffect(() => {
		if (!shows || everyMs === undefined) return;
		let over = false;
		let timer: ReturnType<typeof setTimeout> | undefined;
		let asking = false;
		let followed = kept();
		const again = async () => {
			clearTimeout(timer);
			if (asking || over || document.hidden) return;
			asking = true;
			const result = await askNow(followed.read);
			asking = false;
			if (over) return;
			const next = after(followed, result.kind === "done" ? result.value : result.error);
			// A document can take seconds to draw: the page takes presses meanwhile, and the same answer draws nothing.
			if (next !== followed) startTransition(() => setState({ key, followed: next }));
			followed = next;
			timer = setTimeout(again, everyMs);
		};
		void again();
		document.addEventListener("visibilitychange", again);
		return () => {
			over = true;
			clearTimeout(timer);
			document.removeEventListener("visibilitychange", again);
		};
	}, [key, everyMs, shows]);
	return followedOf();
}

/** What is known after `answer`: a call or a Git that failed can pass by itself, and every other reason stays. */
function after<T extends { readonly kind: string }>(last: Followed<T>, answer: T | Same | Not | string): Followed<T> {
	if (typeof answer === "string") return { read: last.read, problem: answer };
	// The kinds of `T` are never these two, which the type of a parameter cannot say: hence the casts.
	switch (answer.kind) {
		case "not": {
			const not = answer as Not;
			return { read: not.why === "failed" ? last.read : undefined, problem: not };
		}
		case "same":
			return last.problem === undefined ? last : { read: last.read, problem: undefined };
		default:
			return { read: answer as T, problem: undefined };
	}
}
