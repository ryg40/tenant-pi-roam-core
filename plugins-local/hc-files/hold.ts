// What the page knows of who reads it, of its connection, and of what it reads again and again.

import type { Context, EpochMs } from "@earendil-works/pi-roam/v1";
import { PageConnection, useAction, useMe, useRegistry } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useEffectEvent, useState } from "react";
import type { Not } from "./own.ts";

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
	/** The last answer, and when it was last the current one. */
	readonly read: { readonly value: T; readonly at: EpochMs } | undefined;
	/** Why the last ask gave nothing: the server's reason, or the words of a failed call. */
	readonly problem: Not | string | undefined;
};

type Same = { readonly kind: "same" };

const NOTHING: Followed<never> = { read: undefined, problem: undefined };

/** The reasons that can pass by themselves: what was read before stays, marked as old. */
const PASSING: ReadonlySet<Not["why"]> = new Set(["timeout", "failed", "no-hc", "no-git"]);

/**
 * Asks at once and then each `everyMs` after the last answer, while the page is visible. Another `key` is another thing
 * to read. `ask` gets the last answer and may say that it is still the `same`.
 */
export function useFollowed<T extends { readonly kind: string }>(
	key: string,
	everyMs: number,
	ask: (last: T | undefined, ctx: Context) => Promise<T | Same | Not>,
): Followed<T> {
	const action = useAction();
	const [state, setState] = useState<{ readonly key: string; readonly followed: Followed<T> }>();
	const askNow = useEffectEvent((last: T | undefined) => action.overlap((ctx) => ask(last, ctx)));
	useEffect(() => {
		let over = false;
		let timer: ReturnType<typeof setTimeout> | undefined;
		let asking = false;
		let followed: Followed<T> = NOTHING;
		const again = async () => {
			clearTimeout(timer);
			if (asking || over || document.hidden) return;
			asking = true;
			const result = await askNow(followed.read?.value);
			asking = false;
			if (over) return;
			followed = after(followed, result.kind === "done" ? result.value : result.error);
			setState({ key, followed });
			timer = setTimeout(again, everyMs);
		};
		void again();
		document.addEventListener("visibilitychange", again);
		return () => {
			over = true;
			clearTimeout(timer);
			document.removeEventListener("visibilitychange", again);
		};
	}, [key, everyMs]);
	return state?.key === key ? state.followed : NOTHING;
}

/** What is known after `answer`: a reason that stays takes the old answer away. */
function after<T extends { readonly kind: string }>(
	{ read }: Followed<T>,
	answer: T | Same | Not | string,
): Followed<T> {
	if (typeof answer === "string") return { read, problem: answer };
	const at = Date.now() as EpochMs;
	// The kinds of `T` are never these two, which the type of a parameter cannot say: hence the casts.
	switch (answer.kind) {
		case "not": {
			const not = answer as Not;
			return { read: PASSING.has(not.why) ? read : undefined, problem: not };
		}
		case "same":
			return { read: read && { ...read, at }, problem: undefined };
		default:
			return { read: { value: answer as T, at }, problem: undefined };
	}
}
