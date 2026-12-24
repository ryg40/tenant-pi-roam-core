// What a key of another page asks for: a shell beside a terminal or in a new tab, and the close of a terminal. Each is
// one call to the server as soon as the link is there, without the list, because the server looks at the terminal itself.

import type { Context } from "@earendil-works/pi-roam/v1";
import { useAction, useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { freshOrderId, type HeldStart, useOnline } from "./hold.ts";
import { messages } from "./messages.ts";
import { HcStart } from "./own.ts";

/** Starts the shell of `ask`, and shows nothing. */
export function ShellStart({
	ask: { address, side },
	onStarted,
	onRefused,
}: {
	readonly ask: { readonly address: string; readonly side: "right" | "down" | "tab" };
	readonly onStarted: (address: string) => void;
	readonly onRefused: (why: string) => void;
}) {
	const { t } = useMessages(messages);
	useOneCall(
		(held, ctx) => held.plain.startShell({ id: freshOrderId(), beside: address, side }, ctx),
		(result) => {
			if (result.kind === "started") onStarted(result.address);
			else onRefused(t("refusal", result.why, result.detail));
		},
		onRefused,
	);
	return null;
}

/** Ends the terminal at `address` when a plain shell is all that runs in it. `children` shows why nothing is known. */
export function CloseByKey({
	address,
	onAsks,
	onEnded,
	onClose,
	children,
}: {
	readonly address: string;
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
		(held, ctx) => held.plain.closeShell({ address }, ctx),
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
	call: (held: Pick<HeldStart, "plain">, ctx: Context) => Promise<T>,
	onDone: (result: T) => void,
	onFailed: (why: string) => void,
): void {
	const { t } = useMessages(messages);
	const hold = useHeld(HcStart, {}, []);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const action = useAction(held);
	const sent = useRef(false);
	const send = useEffectEvent(async () => {
		if (held === undefined || sent.current) return;
		sent.current = true;
		const result = await action.overlap((ctx) => call(held, ctx));
		if (result.kind === "done") onDone(result.value);
		else onFailed(result.error);
	});
	const ready = held !== undefined;
	// In the same step as the link: a page that takes this away after a key can be sure that nothing goes out later.
	useLayoutEffect(() => {
		if (ready) void send();
	}, [ready]);
	const online = useOnline();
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
