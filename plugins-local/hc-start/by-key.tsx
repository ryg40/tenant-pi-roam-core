// What another page asks for at once: a shell beside a terminal, in a new tab or in a new space, and the close of a
// terminal. Each is one call to the server as soon as the link is there, without the polled list, because the server
// looks at the terminal itself.

import type { Context } from "@earendil-works/pi-roam/v1";
import { type Held, useAction, useHeld, useMessages, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { OpenOrder, useOnline, useOwner } from "./hold.ts";
import { messages } from "./messages.ts";
import { freshOrderId, HcStartActions, newSpaceOrder } from "./own.ts";

const NO_STATE = [] as const;

/** Held actions of `HcStartActions`, without the polled board. */
type HeldActions = Held<typeof HcStartActions, typeof NO_STATE>;

/** Holds `HcStartActions` while an owner's page is open, so the first split or close by key has no hold trip. */
export function StartActionsHold() {
	const owner = useOwner();
	useHeld(HcStartActions, owner ? {} : undefined, NO_STATE);
	return null;
}

/** Starts the shell of `ask`, and shows nothing. */
export function ShellStart({
	ask: { address, created, side },
	onStarted,
	onRefused,
}: {
	readonly ask: { readonly address: string; readonly created: number; readonly side: "right" | "down" | "tab" };
	readonly onStarted: (address: string) => void;
	readonly onRefused: (why: string) => void;
}) {
	const { t } = useMessages(messages);
	useOneCall(
		(held, ctx) => held.plain.startShell({ id: freshOrderId(), beside: address, created, side }, ctx),
		(result) => {
			if (result.kind === "started") onStarted(result.address);
			else onRefused(t("refusal", result.why, result.detail));
		},
		onRefused,
	);
	return null;
}

/** Starts `program` (a shell without one) in the home folder of `machine`, in a new space, and shows nothing. */
export function NewShell({
	machine,
	program = "shell",
	onStarted,
	onRefused,
	onLost,
}: {
	readonly machine: string | null;
	readonly program?: string | undefined;
	readonly onStarted: (address: string) => void;
	readonly onRefused: (why: string) => void;
	/** The start has no answer: it stays in `OpenOrder`. */
	readonly onLost: () => void;
}) {
	const { t } = useMessages(messages);
	const [order] = useState(() => newSpaceOrder({ machine, folder: "~", program, model: null, level: null }));
	const [, setOpen] = usePageSlot(OpenOrder);
	const isSent = useRef(false);
	useOneCall(
		(held, ctx) => {
			isSent.current = true;
			setOpen(order);
			return held.plain.start(order, ctx);
		},
		(result) => {
			if (result.kind === "refused" && result.why === "unknown") return onLost();
			// Another form can have dropped this order meanwhile, and sent one that still waits.
			setOpen((now) => (now?.id === order.id ? null : now));
			if (result.kind === "started") onStarted(result.address);
			else onRefused(t("refusal", result.why, result.detail));
		},
		(why) => (isSent.current ? onLost() : onRefused(why)),
	);
	return null;
}

/** Ends the terminal that the page showed when a plain shell is all that runs in it. `children` shows why nothing is known. */
export function CloseByKey({
	address,
	created,
	onAsks,
	onEnded,
	onClose,
	children,
}: {
	readonly address: string;
	readonly created: number;
	/** More than a plain shell may run there: nothing ended. */
	readonly onAsks: () => void;
	/** It ended, or may have. */
	readonly onEnded: () => void;
	readonly onClose: () => void;
	readonly children: (error: string) => ReactNode;
}) {
	const { t } = useMessages(messages);
	const [error, setError] = useState<string>();
	const failed = (why: string) => {
		onEnded();
		setError(why);
	};
	useOneCall(
		(held, ctx) => held.plain.closeShell({ address, created }, ctx),
		(result) => {
			if (result.kind === "asks") return onAsks();
			if (result.kind === "refused") return failed(t("refusal", result.why, result.detail));
			onEnded();
			onClose();
		},
		failed,
	);
	return error === undefined ? null : children(error);
}

/** Makes `call` one time, when the link is there. `onFailed`: there is no link, or it ended before the answer. */
function useOneCall<T>(
	call: (held: Pick<HeldActions, "plain">, ctx: Context) => Promise<T>,
	onDone: (result: T) => void,
	onFailed: (why: string) => void,
): void {
	const { t } = useMessages(messages);
	const hold = useHeld(HcStartActions, {}, NO_STATE);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const action = useAction(held);
	const online = useOnline();
	const sent = useRef(false);
	const send = useEffectEvent(async () => {
		if (held === undefined || sent.current) return;
		sent.current = true;
		const result = await action.overlap((ctx) => call(held, ctx));
		if (result.kind === "done") onDone(result.value);
		else onFailed(result.error);
	});
	// A pre-held reference stays `ready` while reconnecting; do not fire while offline so `none` reports pageOffline.
	const ready = online && held !== undefined;
	// In the same step as the link: a page that takes this away after a key can be sure that nothing goes out later.
	useLayoutEffect(() => {
		if (ready) void send();
	}, [ready]);
	const none = !online
		? t("pageOffline")
		: hold.kind === "failed"
			? hold.error
			: hold.kind === "unavailable"
				? (hold.why ?? t("cannot"))
				: undefined;
	const fail = useEffectEvent((why: string) => {
		// After the call only its answer counts.
		if (sent.current) return;
		sent.current = true;
		onFailed(why);
	});
	useEffect(() => {
		if (none !== undefined) fail(none);
	}, [none]);
}
