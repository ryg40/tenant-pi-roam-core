// The dialogs of `tenant.hc-start` over a page with terminals, and the keyboard of its panes while one is asked for or
// open. Both pages of this plugin use it: the window and the team.

import { ConfirmSheet, RowSheet, useComponent, useMessages, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import {
	type ReactNode,
	type RefObject,
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { Boundary } from "./boundary.tsx";
import type { EarlyText } from "./early-text.ts";
import { NotDone } from "./hold.ts";
import { type Keyboard, type KeyboardUse, useKeyboard } from "./keyboard.ts";
import { messages } from "./messages.ts";
import { type Ask, StartDialog } from "./start-dialog.ts";

/** What draws a dialog: the entry of `tenant.hc-start`, and the shared sheets that it uses. */
type DrawnBy = Readonly<Record<"Dialog" | "Question" | "Rows", object | undefined>>;

/** A choice in a menu or a key, until its dialog ended or its terminal started. */
type Asked = {
	readonly id: number;
	readonly ask: Ask;
	readonly drawnBy: DrawnBy;
	/** What the person types for the terminal that `ask` starts by a key. */
	readonly text: EarlyText | undefined;
};

/** The keyboard of a page's panes, and the dialogs of its menus. */
export type KeyboardAndDialogs = {
	readonly keyboard: Keyboard;
	/** Whether a dialog, or a terminal that starts by a key, holds the keyboard back. */
	readonly asking: boolean;
	/** Whether `tenant.hc-start` is there: without it nothing can be asked for. */
	readonly canAsk: boolean;
	readonly onAsk: (ask: Ask) => void;
	/** Nothing can come of a key of the person, and why: a notice says it, and no pane has the keyboard. */
	readonly onCannot: (why: string) => void;
	/** Why nothing came of a key that leaves the keyboard where it is; `undefined`: something did. */
	readonly onSaid: (why: string | undefined) => void;
	/** Why the last dialog or the last new terminal does not show, or why a key did nothing. */
	readonly failed: string | undefined;
	/** The dialogs, to draw in the page. */
	readonly shown: ReactNode;
};

/** `useKeyboard` for the panes in `root`, held back by the dialogs that `onAsk` opens. */
export function useKeyboardAndDialogs(
	root: RefObject<HTMLElement | null>,
	startsReleased: boolean,
	{
		onUsed,
		onStray,
		onClosed,
		onStarted,
		shows,
		onShell,
		onSplit,
	}: Omit<KeyboardUse, "onDropped"> & {
		/** The last dialog that held the keyboard closed by itself: no change of a plugin took it away. */
		readonly onClosed: () => void;
		/** The person started a terminal in a dialog. It comes a moment later; no pane has the keyboard until then. */
		readonly onStarted: (address: string, ask: Ask) => void;
		/** Whether the page has a terminal now. */
		readonly shows: (address: string) => boolean;
		/** The terminal of a split or a new tab by a key shows: it gets the keyboard. */
		readonly onShell: (address: string) => void;
		/** A terminal started that goes beside the view of the terminal `beside`. */
		readonly onSplit: (beside: string) => void;
	},
): KeyboardAndDialogs {
	/** What the person chose in the menus, each until its dialog ended. "Mark as seen" shows none, so more can wait. */
	const [asks, setAsks] = useState<readonly Asked[]>([]);
	const lastAsk = useRef(0);
	/** Kept while the page is away: with it goes the text for a new terminal, and the person must hear of it. */
	const [failed, setFailed] = usePageSlot(NotDone);
	/** The new terminal that was started by a key and does not show yet. */
	const [coming, setComing] = useState<{ readonly address: string; readonly text: EarlyText }>();
	const { t } = useMessages(messages);
	const Dialog = useComponent(StartDialog);
	const Question = useComponent(ConfirmSheet);
	const Rows = useComponent(RowSheet);
	const drawnBy = useMemo((): DrawnBy => ({ Dialog, Question, Rows }), [Dialog, Question, Rows]);
	const held = asks.some(({ ask }) => holdsKeyboard(ask));
	const ended = (id: number) => setAsks((now) => now.filter((one) => one.id !== id));
	const keyboard = useKeyboard(root, held, startsReleased, {
		onUsed: (to) => {
			// An open dialog covers the panes: a press in one says that none came, and none is waited for any more.
			if (held) setAsks((now) => now.filter(({ ask }) => !holdsKeyboard(ask)));
			onUsed(to);
		},
		onStray,
		onDropped: (text) => {
			// A call that found no link until now must not start a terminal later. One that went out goes on.
			setAsks((now) => now.filter((one) => one.text !== text));
			if (text.lost) setFailed(text.refusal === undefined ? t("notTyped") : t("noShell", text.refusal));
			onClosed();
		},
	});
	const { hold, expect, release, releaseFrom, expecting } = keyboard;
	const asking = held || expecting;
	// It gets the keyboard when it shows.
	useEffect(() => {
		if (coming === undefined || (coming.text.waiting && !shows(coming.address))) return;
		setComing(undefined);
		if (coming.text.waiting) onShell(coming.address);
	});
	// A plugin that draws the dialogs went or changed: they end with it, and the person may be typing on in one.
	useEffect(() => {
		if (asks.every((one) => one.drawnBy === drawnBy)) return;
		if (asking) release();
		setAsks([]);
	}, [drawnBy, asks, asking, release]);
	const drawnNow = useRef<DrawnBy>(undefined);
	useLayoutEffect(() => {
		drawnNow.current = drawnBy;
		return () => {
			drawnNow.current = undefined;
		};
	}, [drawnBy]);
	/** A dialog says that it ended. It says so too when a change of a plugin takes it: that is no end. */
	const closedItself = (gone: Asked) => {
		if (drawnNow.current !== gone.drawnBy) return;
		ended(gone.id);
		// Not while another dialog holds the keyboard, and not for "Mark as seen", which never held it.
		if (asks.every((one) => holdsKeyboard(one.ask) === (one.id === gone.id))) onClosed();
	};
	const refuse = (text: EarlyText, why: string) => {
		if (!text.waiting) return;
		text.refusal = why;
		text.lose();
		release();
	};
	const onAsk = useCallback(
		(ask: Ask) => {
			if (holdsKeyboard(ask)) hold();
			const text = ask.kind === "shell" ? expect() : undefined;
			setFailed(null);
			lastAsk.current += 1;
			const id = lastAsk.current;
			setAsks((now) => [...now, { id, ask, drawnBy, text }]);
		},
		[hold, expect, setFailed, drawnBy],
	);
	const onCannot = useCallback(
		(why: string) => {
			setFailed(why);
			release();
		},
		[setFailed, release],
	);
	const onSaid = useCallback((why: string | undefined) => setFailed(why ?? null), [setFailed]);
	return {
		keyboard,
		asking,
		canAsk: Dialog !== undefined,
		onAsk,
		onCannot,
		onSaid,
		failed: failed ?? undefined,
		shown:
			Dialog === undefined
				? null
				: asks.map((one) => (
						<Boundary
							key={one.id}
							onFailed={() => {
								ended(one.id);
								if (one.text === undefined) setFailed(t("dialogFailed"));
								else refuse(one.text, t("dialogFailed"));
							}}
							what="a dialog of tenant.hc-start"
						>
							<Dialog
								ask={one.ask}
								onClose={() => closedItself(one)}
								onEnded={releaseFrom}
								onRefused={(why) => {
									ended(one.id);
									if (one.text === undefined) setFailed(why);
									else refuse(one.text, why);
								}}
								onStarted={(to) => {
									const { ask } = one;
									if (ask.kind === "split" || (ask.kind === "shell" && ask.side !== "tab"))
										onSplit(ask.address);
									if (one.text === undefined) {
										release();
										onStarted(to, ask);
										return;
									}
									ended(one.id);
									if (!one.text.waiting) return;
									one.text.address = to;
									setComing({ address: to, text: one.text });
								}}
							/>
						</Boundary>
					)),
	};
}

/**
 * Whether the keyboard is held back until the dialog of `ask` ended: not for the one that shows no dialog, and a terminal
 * that starts by a key has the wait of `Keyboard.expect`.
 */
function holdsKeyboard(ask: Ask): boolean {
	return ask.kind !== "seen" && ask.kind !== "shell";
}
