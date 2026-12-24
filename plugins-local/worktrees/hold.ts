// What the page knows of its reader and its connection, what it asks again and again, and how it sends an order.

import type { Context, EpochMs } from "@earendil-works/pi-roam/v1";
import { type Held, PageConnection, useAction, useMe, useMessages, useRegistry } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { messages } from "./messages.ts";
import type { Refused, Worktrees } from "./own.ts";

/** The server's object as the page holds it. */
export type HeldWorktrees = Held<typeof Worktrees>;

/** Whether the person is an owner. The server decides who may act; this only keeps others from a refused request. */
export function useOwner(): boolean {
	const me = useMe();
	return me?.kind === "person" && me.owner;
}

/** Whether the page has its connection to Pi: without it, what the page shows is old. */
export function useOnline(): boolean {
	return useRegistry(PageConnection) === "connected";
}

/** What a page that asks again and again has. */
export type Followed<T> = {
	/** The last answer, and when it came. */
	readonly read: { readonly value: T; readonly at: EpochMs } | undefined;
	/** Why the last ask gave nothing; `undefined`: `read` is the current one. */
	readonly problem: string | undefined;
	/** Asks now. */
	readonly again: () => void;
};

/** Asks at once and then each `everyMs` after the last answer, while the page is visible and has its connection. */
export function useFollowed<T extends { readonly kind: string }>(
	everyMs: number,
	ask: (ctx: Context) => Promise<T | Refused>,
): Followed<T> {
	const action = useAction();
	const online = useOnline();
	const { t } = useMessages(messages);
	const [state, setState] = useState<Omit<Followed<T>, "again">>({ read: undefined, problem: undefined });
	const askNow = useEffectEvent(async () => {
		const result = await action.overlap(ask);
		if (result.kind === "failed") return setState((last) => ({ ...last, problem: result.error }));
		// The kind of `T` is never this one, which the type of a parameter cannot say: hence the casts.
		if (result.value.kind === "refused") {
			const { why, detail } = result.value as Refused;
			return setState((last) => ({ ...last, problem: t("why", why, detail) }));
		}
		setState({ read: { value: result.value as T, at: Date.now() as EpochMs }, problem: undefined });
	});
	const wake = useRef<() => void>(undefined);
	useEffect(() => {
		if (!online) return;
		let over = false;
		let timer: ReturnType<typeof setTimeout> | undefined;
		let asking = false;
		let wanted = false;
		const again = async () => {
			clearTimeout(timer);
			wanted = true;
			if (asking || over || document.hidden) return;
			asking = true;
			while (wanted && !over) {
				wanted = false;
				await askNow();
			}
			asking = false;
			if (!over) timer = setTimeout(again, everyMs);
		};
		wake.current = () => void again();
		void again();
		document.addEventListener("visibilitychange", again);
		return () => {
			over = true;
			clearTimeout(timer);
			document.removeEventListener("visibilitychange", again);
		};
	}, [everyMs, online]);
	return { ...state, again: () => wake.current?.() };
}

/** An order of the owner that is out, or that ended. */
export type Sending<Order, Answer> = {
	readonly pending: boolean;
	/** The order that got no answer: whether it happened is not known. Sent again, it never happens twice. */
	readonly open: Order | undefined;
	readonly answer: Answer | undefined;
	readonly send: (order: Order) => Promise<Answer | undefined>;
	readonly forget: () => void;
};

/** Sends orders with `call`, one at a time. */
export function useOrder<Order, Answer>(
	held: HeldWorktrees,
	call: (order: Order, ctx: Context) => Promise<Answer>,
): Sending<Order, Answer> {
	const action = useAction(held);
	const [open, setOpen] = useState<Order>();
	const [answer, setAnswer] = useState<Answer>();
	return {
		pending: action.pending,
		open: action.pending ? undefined : open,
		answer,
		send: async (order) => {
			setAnswer(undefined);
			const result = await action.run((ctx) => {
				setOpen(order);
				return call(order, ctx);
			});
			if (result.kind !== "done") return undefined;
			setOpen(undefined);
			setAnswer(result.value);
			return result.value;
		},
		forget: () => {
			setOpen(undefined);
			setAnswer(undefined);
		},
	};
}

/** 32 hexadecimal digits. `crypto.randomUUID` is missing on a page without TLS, as a phone in the own network has it. */
export function freshId(): string {
	return [...crypto.getRandomValues(new Uint8Array(16))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
