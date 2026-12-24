// A call whose answer a component shows, with a way to ask again.

import type { Context } from "@earendil-works/pi-roam/v1";
import { type Held, useAction } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useEffectEvent, useState } from "react";
import type { Memories } from "./own.ts";

/** The members of the memories that the page reads; the panel beside a session reads none. */
export type PageReads = readonly ["catalogue", "server"];

/** The memories as the page or the panel holds them, for a call. */
export type HeldMemories = Held<typeof Memories, readonly []>;

/** The memories as the page holds them. */
export type PageMemories = Held<typeof Memories, PageReads>;

/** What was asked for: under way, the answer, or the words of the refusal. */
export type Asked<T> =
	| { readonly kind: "asking" }
	| { readonly kind: "done"; readonly value: T }
	| { readonly kind: "failed"; readonly error: string };

/** Asks `call` once as the component mounts and on `again`. Give the component a `key` of what it asks for. */
export function useAsked<T>(held: HeldMemories, call: (ctx: Context) => Promise<T>) {
	const action = useAction(held);
	const [turn, setTurn] = useState(0);
	const [answer, setAnswer] = useState<{ readonly turn: number; readonly asked: Asked<T> }>();
	const ask = useEffectEvent(() => action.overlap(call));
	useEffect(() => {
		let current = true;
		void ask().then((asked) => {
			if (current) setAnswer({ turn, asked });
		});
		return () => {
			current = false;
		};
	}, [turn]);
	const asked: Asked<T> = answer?.turn === turn ? answer.asked : { kind: "asking" };
	return { asked, again: () => setTurn(turn + 1) };
}
