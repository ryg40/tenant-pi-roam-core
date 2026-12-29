// Which pane the keyboard belongs to. A terminal page inside a pane takes no focus and no stray key by itself
// (`tenant.hc-terminal`, its README), so the keyboard moves only by the person: by a press in a pane, by Tab, by files
// that they drop on a terminal, or by a move on the page (`take`). When its terminal goes away, no pane has it
// (`release`), and typed text goes nowhere until the person chooses again. A Tab just after that is no choice: it
// completes a word in a shell, and the person did not see yet that the terminal is gone.
//
// A two-step key such as `Ctrl+B X` needs the pane for a moment (`sequence.ts`): the first step gives the pane itself the
// focus, and after the second one the terminal has it again. When the second key completes nothing, the program gets both.
// The wait is for this pane: it ends when the keyboard goes anywhere else.
//
// While a dialog is asked for or open (`held`), the keyboard is held back: no terminal gets the focus or a key, also
// when the dialog has not come yet, or when it lost the focus because its button is disabled. It is held back too while a
// new shell starts beside a pane (`expect`). The text of that time waits for the shell (`early-text.ts`). In the same way
// it waits for a terminal that has the keyboard and attaches for the first time in its pane. Nothing waits for one that
// lost its link later: when a part of the input may be missing the terminal says so (`CUT_OFF`), and no pane has the
// keyboard until the person chooses again.
//
// A terminal takes the focus back by itself only when it had the focus last. What has the focus outside of the terminals
// (`Outside`) can go at any time: a button that folds its own rail, a row whose agent ended, a tab, a part of another
// plugin. The focus is then on nothing, and the next key would go to a terminal that the person did not choose. So that
// key releases the keyboard. A dialog or a menu counts for what had the focus before it opened: after one that was opened
// from a terminal, the person types on there.
//
// A dialog, a menu or a field can also go without the person: its plugin changes, its machine goes, an answer comes late.
// They may be typing on, and the rest of the text with its Enter must reach no terminal, also when the dialog gives the
// focus back. So it counts as closed by the person only just after a key or press that can close it (`Act`). Else all keys
// go nowhere (`interrupt`) until a press in a terminal, or until no key came for `QUIET_MS`: then it is as before the dialog.
//
// While the last thing that the person used is in the panel beside the panes (`beside-panel.tsx`), or in a block of another
// plugin in the left rail (`rail-parts.tsx`), no terminal gets the focus by itself (`apart`). The person can be typing
// there, and what has the focus can go at any time: a field that the page draws anew, a sheet that closes, a frame, the
// whole panel. A key that finds the focus nowhere then releases the keyboard. Only the person ends this: with a press or a
// Tab that leaves the part, files dropped on a terminal, or a move to one. A press on the divider or on a scroll bar moves
// no focus, so what counts is where the focus is after it. `apart` says "in no terminal", and not "in the page": what a
// page does by itself needs `usesPage`.
//
// A repeat of a held key does only what its own first press did. When a modifier comes or goes meanwhile, it is another
// key: `Alt+Shift+L` would go on as `Alt+L`, and `Alt+L` as an "l" for whatever has the focus then.

import { useCommandTakes, useKeyMatch } from "@earendil-works/pi-roam/v1/web";
import {
	type DOMAttributes,
	type PointerEvent as ReactPointerEvent,
	type RefObject,
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { TERMINAL_COMMANDS } from "./commands.ts";
import { EARLY_MS, EarlyText, MODIFIERS } from "./early-text.ts";
import { PRESSING_ATTR } from "./press.ts";
import { isRowDragging } from "./row-drag.ts";
import { useStartsSequence } from "./sequence.ts";

/** The attribute that names a pane's terminal, on the element around the pane's content. */
const PANE = "data-hc-pane";

/** The attribute that names when hc started a pane's terminal (`created_ms`), when known. */
const CREATED = "data-hc-created";

/** The attribute of the panel beside the panes. */
const BESIDE = "data-hc-beside";

/** The field of a terminal page that takes its keys. */
const FIELD = "[data-hc-terminal] textarea";

/** The field that records a new hotkey (`hotkeys.tsx`). */
const RECORDING = "[data-hc-hotkey-add][data-recording]";

/** The element of a terminal's page whose shadow root holds the rows. */
const SCREEN = "[data-hc-terminal-screen]";

/** The keyboard of the panes. */
export type Keyboard = {
	/** Gives the keyboard to the pane of a terminal, also before it is there. */
	readonly take: (address: string, created?: number) => void;
	/** Gives the keyboard to the pane of a terminal that came late, unless the person types somewhere: then `release`. */
	readonly offer: (address: string, created?: number) => void;
	/** Takes the keyboard from every pane. */
	readonly release: () => void;
	/** The same when one of these terminals has it: they ended, also when the page still shows them. */
	readonly releaseFrom: (addresses: readonly string[]) => void;
	/** The person went to a terminal, which may come later: they wait for no other one that starts. */
	readonly wentTo: (address: string | undefined) => void;
	/** Whether no pane has the keyboard since a `release`. */
	readonly released: boolean;
	/** Holds the keyboard back at once; the caller renders in the same step, and the first render without `held` ends it. */
	readonly hold: () => void;
	/** Holds the keyboard back for a terminal that starts, and keeps the text that the person types for it. */
	readonly expect: () => EarlyText;
	/** Whether a terminal that starts is waited for. */
	readonly expecting: boolean;
	/** Types the first step of the two-step key that the person just completed into the terminal that has the keyboard. */
	readonly typeFirst: () => void;
	/** Whether the last thing that the person used is in the panel or in a block of the left rail; asked at a key. */
	readonly usesPanel: () => boolean;
	/** The same, as of the last render. */
	readonly isApart: boolean;
	/** Whether it is in the panel, and not in the rail or in a dialog of the window; as of the last render. */
	readonly usesPage: boolean;
	/**
	 * For the panel, its divider and each of these blocks. React hands them the events of what they open over the page (a
	 * sheet, a menu) too.
	 */
	readonly inPanel: Pick<DOMAttributes<HTMLElement>, "onPointerDownCapture" | "onFocusCapture">;
	/**
	 * Whether something outside of the terminals had the focus last, also when it is gone, or a dialog or menu has it; as of
	 * the last render.
	 */
	readonly isOutside: boolean;
	/**
	 * Whether the person went to that part with the keys; asked at a moment. An Enter may follow, so no terminal gets the keyboard
	 * by a side effect.
	 */
	readonly isByKeys: () => boolean;
	/** Gives the focus to a part outside of the terminals, in place of one that goes away. */
	readonly land: (at: HTMLElement | null) => void;
	/**
	 * Where a menu that closes gives the focus: to the pane that has the keyboard, else, and when the person went to the
	 * menu with the keys, (`true`) back to its button.
	 */
	readonly afterMenu: () => HTMLElement | boolean;
};

/**
 * How long no key was pressed before a Tab is a choice again after a `release`, and before a terminal gets keys again
 * after a dialog that went by itself. The pauses inside a word or a command are shorter, and who looks up sees in that
 * time that the dialog is gone. It is also how long after a key or press a dialog still closes because of it.
 */
const QUIET_MS = 1000;

/** The field for a message to an agent, in its chat (`tenant.hc-chat`), while it takes text. */
const MESSAGE = "[data-hc-message]:not([readonly], [disabled])";

/** How a terminal's page stands (`tenant.hc-terminal`, `Standing`): "connecting" at first, and it takes keys when "live". */
const STATE = "data-hc-terminal-state";

/** A terminal that takes input: it is live, and none of its input may be missing. */
const TAKING = `[${STATE}="live"]:not([data-hc-terminal-cut-off])`;

/** The states of a terminal without its link: a key goes nowhere. */
const LOST = ["connecting", "page-lost", "link-lost"].map((state) => `[${STATE}="${state}"]`).join();

/** The event of a terminal whose input may be missing (`tenant.hc-terminal`, `terminal-session.ts`). */
const CUT_OFF = "hc-terminal-cut-off";

/** A field that takes text, of any part of the page. What a frame does with the keys is not known here. */
const TEXT = "input, textarea, [contenteditable]:not([contenteditable='false']), iframe";

/** What takes the focus only for as long as it is open. */
const POPUP = "[role=dialog], [role=alertdialog], [role=menu], [role=listbox]";

/** A popup that closed, while it still fades out or waits hidden. */
const CLOSED = "[hidden], [data-closed]";

/** The stops at the ends of a popup, which hand the focus on at once. */
const GUARD = "[data-base-ui-focus-guard]";

/** What had the focus last outside of the terminals. `byKeys`: no press came since the person went there. */
type Outside = { readonly at: HTMLElement; readonly byKeys: boolean };

/** Who has the keyboard: the pane of a terminal (bound to its start), or none. */
type Holder =
	/** `isPast`: a key or a press came since. A message without its start must not stand in the field of a chat. */
	| { readonly kind: "pane"; readonly address: string; readonly created: number | undefined; readonly isPast: boolean }
	/** `lastKey`: when the last key was pressed or the keyboard was released, on the clock of the events. */
	| { readonly kind: "none"; readonly lastKey: number }
	/** What the person used went by itself, and each key goes nowhere. `before`, `outside`: how it was, and is after that. */
	| {
			readonly kind: "quiet";
			readonly lastKey: number;
			readonly before: Holder;
			readonly outside: Outside | undefined;
	  };

/** The last key or press of the person, as far as a dialog, a menu or a field goes. */
type Act =
	/** It can close a dialog or a menu. */
	| { readonly kind: "closes"; readonly at: number }
	/** It was in a field that takes text, and not that of a terminal. `address`: of the pane around the field. */
	| { readonly kind: "writes"; readonly field: Element; readonly address: string | undefined }
	| { readonly kind: "other" };

/** What the person does with the keyboard. */
export type KeyboardUse = {
	/**
	 * The person used a terminal's pane by a press, Tab, a drop of files or a typed key; called for each, also in the pane
	 * that has it.
	 */
	readonly onUsed: (address: string) => void;
	/** The person pressed a key while no pane has the keyboard. */
	readonly onStray: () => void;
	/** The wait for a new terminal ended without it, and its text is dropped. */
	readonly onDropped: (text: EarlyText) => void;
};

/**
 * Keeps the keyboard with the person's pane in `root`, except while it is `held` back (see the file's head). No pane has
 * it at the start; `startsReleased`: as after a `release`.
 */
export function useKeyboard(
	root: RefObject<HTMLElement | null>,
	held: boolean,
	startsReleased: boolean,
	{ onUsed, onStray, onDropped }: KeyboardUse,
): Keyboard {
	const holding = useRef(false);
	const holder = useRef<Holder>({ kind: "none", lastKey: Number.NEGATIVE_INFINITY });
	const [released, setReleased] = useState(startsReleased);
	/** The first step of a two-step key, while the pane that has the keyboard has the focus for the second one. */
	const first = useRef<KeyboardEvent>(undefined);
	/** The last press of each key that is down, by its code, and whether a command took it. */
	const pressed = useRef(new Map<string, { readonly event: KeyboardEvent; readonly taken: boolean }>());
	/** The terminals on the page that attached before, or could not. */
	const attached = useRef(new WeakSet<Element>());
	/** Whether the last thing that the person used is in the panel or in a block of the left rail (see the file's head). */
	const apart = useRef(false);
	/** What got the focus last there. */
	const panelFocus = useRef<Element>(undefined);
	/** The part with `inPanel` that the last press was in. */
	const pressedPanel = useRef<Element>(undefined);
	/** `undefined`: a terminal had the focus last, or the person chose one. */
	const outside = useRef<Outside>(undefined);
	/** The dialog or menu that had the focus last. */
	const popup = useRef<Element>(undefined);
	const [isInPopup, setIsInPopup] = useState(false);
	const setPopup = useCallback((now: Element | undefined) => {
		popup.current = now;
		setIsInPopup(now !== undefined);
	}, []);
	const act = useRef<Act>({ kind: "other" });
	const [isOutside, setIsOutside] = useState(false);
	const setOutside = useCallback((now: Outside | undefined) => {
		outside.current = now;
		setIsOutside(now !== undefined);
	}, []);
	/** Whether the focus, when it is on nothing now, was in no terminal before. */
	const wasOutside = useCallback(
		() => outside.current !== undefined || (popup.current !== undefined && isShown(popup.current)),
		[],
	);
	const isByKeys = useCallback(() => outside.current?.byKeys === true, []);
	/** A terminal has the focus, or gets it by the person. */
	const comeBack = useCallback(() => {
		setOutside(undefined);
		setPopup(undefined);
	}, [setOutside, setPopup]);
	const [isApart, setIsApart] = useState(false);
	const setApart = useCallback((now: boolean) => {
		apart.current = now;
		setIsApart(now);
	}, []);
	/** Whether what was used last outside of the terminals is in the panel. */
	const [isInPage, setIsInPage] = useState(false);
	const give = useCallback(
		(next: Holder) => {
			holder.current = next;
			first.current = undefined;
			setReleased(next.kind !== "pane");
			if (next.kind !== "pane") return;
			pressedPanel.current = undefined;
			setApart(false);
			comeBack();
		},
		[setApart, comeBack],
	);
	const setPast = useCallback((isPast: boolean) => {
		if (holder.current.kind === "pane") holder.current = { ...holder.current, isPast };
	}, []);
	const takes = useCommandTakes();
	const starts = useStartsSequence();
	// biome-ignore lint/correctness/useHookAtTopLevel: the commands are a fixed list, the same hooks every render.
	const own = TERMINAL_COMMANDS.map((command) => useKeyMatch(command));
	const latest = useRef({ takes, starts, own, onUsed, onStray, onDropped });
	useEffect(() => {
		latest.current = { takes, starts, own, onUsed, onStray, onDropped };
	});
	/** Whether a key goes to a terminal's field from here: it is no new press. */
	const passing = useRef(false);
	/** Whether a primary mouse/pen press inside a pane is under way (focusing its field mid-drag collapses selection). */
	const pressingPane = useRef(false);
	/** Whether a focus request was deferred while a press inside a pane was under way. */
	const deferredFocus = useRef(false);
	/** What the person types for a terminal that starts. */
	const early = useRef<EarlyText>(undefined);
	const [expecting, setExpecting] = useState(false);
	const drop = useCallback(() => {
		const text = early.current;
		if (text === undefined) return;
		early.current = undefined;
		setExpecting(false);
		text.drop();
		latest.current.onDropped(text);
	}, []);
	// With the page goes the text.
	useEffect(() => drop, [drop]);
	const release = useCallback(() => {
		drop();
		give({ kind: "none", lastKey: performance.now() });
		// The pane that had it can still be there with the focus, and its field takes the keys by itself.
		if (root.current !== null) blurIn(root.current);
	}, [root, give, drop]);
	// A replacement at the same address has a new start: release before focus effects or paint can hand keys to it.
	useLayoutEffect(() => {
		const element = root.current;
		if (element === null) return;
		const held = heldPane(holder.current);
		if (held === undefined) return;
		const pane = paneIn(element, held.address);
		if (pane !== null && createdAt(pane) !== held.created) release();
	});
	/** Hands a press on to the field of a terminal; `false`: the terminal took it. */
	const pass = useCallback((field: HTMLElement, event: KeyboardEvent) => {
		passing.current = true;
		if (document.activeElement !== field) field.focus({ preventScroll: true });
		const left = field.dispatchEvent(new KeyboardEvent("keydown", event));
		passing.current = false;
		return left;
	}, []);
	const target = useCallback(() => {
		return root.current === null || isTouch() ? null : targetIn(root.current, holder.current);
	}, [root]);
	const focus = useCallback(() => {
		// Not between the two steps of a key: the pane has the focus for the second one.
		if (holding.current || apart.current || early.current !== undefined || first.current !== undefined) return;
		if (wasOutside()) return;
		if (pressingPane.current) {
			deferredFocus.current = true;
			return;
		}
		if (root.current !== null && hasSelectionIn(root.current, holder.current)) return;
		const dest = target();
		if (dest !== null && document.activeElement !== dest) dest.focus({ preventScroll: true });
	}, [root, target, wasOutside]);
	/** Ends the wait of `interrupt`: the keyboard is where it was. */
	const endQuiet = useCallback(
		({ before, outside: at }: Extract<Holder, { readonly kind: "quiet" }>) => {
			if (before.kind === "pane" && root.current !== null) {
				const pane = paneIn(root.current, before.address);
				if (pane !== null && createdAt(pane) !== before.created) return release();
			}
			holder.current = before;
			setReleased(before.kind !== "pane");
			// The page gave the focus to a new dialog or field meanwhile: it stays there.
			if (popup.current !== undefined || typesElsewhere()) return;
			setOutside(at);
			focus();
		},
		[root, release, setOutside, focus],
	);
	/** What the person used went, and not by them: the rest of what they type there is for nobody (see the file's head). */
	const interrupt = useCallback(() => {
		act.current = { kind: "other" };
		const now = holder.current;
		const { before, outside: at } = now.kind === "quiet" ? now : { before: now, outside: outside.current };
		release();
		holder.current = { kind: "quiet", lastKey: performance.now(), before, outside: at };
		const look = () => {
			const quiet = holder.current;
			if (quiet.kind !== "quiet" || root.current === null) return;
			const left = quiet.lastKey + QUIET_MS - performance.now();
			if (left > 0) return setTimeout(look, left);
			endQuiet(quiet);
		};
		setTimeout(look, QUIET_MS);
	}, [root, release, endQuiet]);
	/** Looks whether the dialog or menu that had the focus last is gone, and whether the person closed it. */
	const seePopup = useCallback(() => {
		if (popup.current === undefined || isShown(popup.current)) return;
		setPopup(undefined);
		const { current: last } = act;
		const isByPerson = last.kind === "closes" && performance.now() - last.at < QUIET_MS;
		// One that opened another one, or that lay over it: the keys are for that one.
		const isOverOther = [...document.querySelectorAll(POPUP)].some(isShown);
		if (!holding.current && !isByPerson && !isOverOther) interrupt();
	}, [setPopup, interrupt]);
	useEffect(() => {
		if (!isInPopup) return;
		seePopup();
		const observer = new MutationObserver(seePopup);
		observer.observe(document.body, { subtree: true, childList: true, attributeFilter: ["hidden", "data-closed"] });
		return () => observer.disconnect();
	}, [isInPopup, seePopup]);
	const expect = useCallback(() => {
		drop();
		const text = new EarlyText();
		early.current = text;
		first.current = undefined;
		setExpecting(true);
		if (root.current !== null) blurIn(root.current);
		setTimeout(() => {
			if (!text.waiting) return;
			text.lose();
			release();
		}, EARLY_MS);
		return text;
	}, [root, drop, release]);
	/** Types a text into the terminal at `address` when that one attaches for the first time and is live with the same start. */
	const handOver = useCallback(
		(text: EarlyText, address: string, created: number | undefined) => {
			const look = () => {
				if (!text.waiting) return;
				const pane = root.current === null ? null : paneIn(root.current, address);
				const sameStart = pane === null || createdAt(pane) === created;
				const field = sameStart ? pane?.querySelector<HTMLTextAreaElement>(FIELD) : null;
				const isLive = sameStart && pane?.querySelector(TAKING) != null;
				if (text.late || !sameStart || (!isLive && !attachesFirst(pane, attached.current))) {
					text.lose();
					return release();
				}
				if (!isLive || !field) return requestAnimationFrame(look);
				early.current = undefined;
				setExpecting(false);
				passing.current = true;
				field.focus({ preventScroll: true });
				text.typeInto(field);
				passing.current = false;
			};
			requestAnimationFrame(look);
		},
		[root, release],
	);
	useEffect(() => {
		const element = root.current;
		if (element === null) return;
		/** Whether a Tab moves the focus now. */
		let tabbing = false;
		/** Whether the last thing that the person did was a press. */
		let pressing = false;
		const choose = (address: string, created: number | undefined) => {
			give({ kind: "pane", address, created, isPast: false });
			latest.current.onUsed(address);
		};
		/** Keeps a press for the terminal that starts. Another one than text ends the wait, and goes on. */
		const keep = (event: KeyboardEvent, text: EarlyText): boolean => {
			const { takes, starts, own } = latest.current;
			const isCommand = takes(event);
			if (!typesElsewhere() && text.take(event, isCommand)) {
				event.preventDefault();
				event.stopPropagation();
				return true;
			}
			// Another command does what the person wants. One for the terminal in use does nothing now, nor does Ctrl+C.
			if (!isCommand || starts(event) || own.some((matches) => matches(event))) text.lose();
			release();
			return false;
		};
		/** Whether what comes to `at` is for the terminal at `address`, while that one attaches for the first time. */
		const isEarly = (at: Element | null, address: string | undefined, created?: number): boolean => {
			if (address === undefined || holding.current || early.current !== undefined || isTouch()) return false;
			const pane = paneIn(element, address);
			if (pane !== null && created !== undefined && createdAt(pane) !== created) return false;
			if (!isNothing(at) && at !== pane && at !== pane?.querySelector(FIELD)) return false;
			return attachesFirst(pane, attached.current);
		};
		/** A paste or a drop is no text that can wait, and the text around it must not come without it. */
		const onInsert = (event: ClipboardEvent | DragEvent) => {
			const target = event.target instanceof Element ? event.target : document.body;
			const pane = target.closest(`[${PANE}]`);
			const under = isFileDrop(event) ? addressAt(target) : undefined;
			const to = early.current === undefined ? (under ?? heldBy(holder.current)) : early.current.address;
			const start =
				under !== undefined
					? createdAt(target)
					: holder.current.kind === "pane"
						? holder.current.created
						: undefined;
			const text = early.current ?? (isEarly(pane ?? target, to, start) ? expect() : undefined);
			if (text === undefined) return;
			text.lose();
			release();
			// One for another part of the page is not for a terminal, and a drop on another terminal is for that one.
			if (!element.contains(target) || target.closest(`[${BESIDE}]`) !== null) return;
			if (event.type === "drop" && pane !== null && addressAt(pane) !== to) return;
			event.preventDefault();
			event.stopPropagation();
			// The part under it can still show that it takes the files (`settled.ts`).
			if (event.type === "drop") target.dispatchEvent(new window.MouseEvent("dragleave", { bubbles: true }));
		};
		/**
		 * Files come from outside without a press, and choose their terminal as a press does, before it takes the focus. On
		 * one that takes no input they go nowhere, and so does the text after them. `onInsert` and the guard of the team
		 * (`settled.ts`) come before this: what they refuse does not get here.
		 */
		const onDrop = (event: DragEvent) => {
			const address = addressAt(event.target);
			const terminal = event.target instanceof Element ? event.target.closest(`[${STATE}]`) : null;
			if (address === undefined || terminal === null || !isFileDrop(event)) return;
			if (terminal.matches(TAKING)) choose(address, createdAt(event.target));
			else release();
		};
		const onPress = (event: PointerEvent) => {
			const address = addressAt(event.target);
			first.current = undefined;
			if (address !== undefined) {
				if (event.pointerType !== "touch" && event.button === 0) {
					pressingPane.current = true;
					deferredFocus.current = false;
				}
				choose(address, createdAt(event.target));
			}
		};
		/** A press anywhere, before the one in a pane. */
		const onAnyPress = ({ target }: PointerEvent) => {
			setPast(true);
			pressing = true;
			const field = target instanceof Element ? target.closest(TEXT) : null;
			act.current = field === null || field.matches(FIELD) ? closesNow() : writesIn(field);
			// They saw what happened and do something else: from here on they choose a terminal themselves.
			if (holder.current.kind === "quiet") holder.current = { kind: "none", lastKey: holder.current.lastKey };
			if (outside.current !== undefined) outside.current = { ...outside.current, byKeys: false };
			if (early.current !== undefined) release();
			// `inPanel` hears of it after this.
			pressedPanel.current = undefined;
			if (apart.current || hasPanel(element)) setTimeout(afterPress);
		};
		/** A press can close a dialog at its end too, also when it was long. */
		const onRelease = () => {
			if (act.current.kind === "closes") act.current = closesNow();
			if (!pressingPane.current) return;
			pressingPane.current = false;
			const shouldFocus = deferredFocus.current;
			deferredFocus.current = false;
			if (shouldFocus && window.getSelection()?.isCollapsed !== false) focus();
		};
		const onCancelPress = () => {
			pressingPane.current = false;
			deferredFocus.current = false;
		};
		/** The browser moved the focus, or left it where it was. */
		const afterPress = () => {
			const focused = document.activeElement;
			const isInPanel = focused === panelFocus.current || focused?.closest(`[${BESIDE}]`) != null;
			if (addressAt(focused) !== undefined || (pressedPanel.current === undefined && !isInPanel)) setApart(false);
			// The focus is on nothing, or on the main area around the panes. Else `onAnyFocus` and `inPanel` heard of it.
			if (focused?.contains(element) !== false) setIsInPage(isPage(pressedPanel.current));
		};
		/** Any part of the page gets the focus. A Tab leaves the panel, unless `inPanel` hears of it after this. */
		const onAnyFocus = ({ target: at }: FocusEvent) => {
			// Before a terminal takes the focus that the dialog gives back.
			seePopup();
			if (tabbing) setApart(false);
			if (!(at instanceof Element)) return;
			if (at.closest(`[${PRESSING_ATTR}]`) !== null) {
				// A press-to-switch button took focus during its primary mouse press; keep keys with the chosen terminal.
				const dest = target();
				if (dest !== null && document.activeElement !== dest) dest.focus({ preventScroll: true });
				else if (at instanceof HTMLElement && document.activeElement === at) at.blur();
				return;
			}
			// A pane is for `onFocus`. What is around the panes gets the focus from the page, when it has no better place.
			const isOfPanes =
				addressAt(at) !== undefined || at.contains(element) || at.querySelector(`[${PANE}]`) !== null;
			// Before `inPanel` hears of it. A dialog of the window counts too.
			if (!isOfPanes) setIsInPage(false);
			// The dialog that holds the keyboard back gives it to a terminal at its end.
			if (holding.current || !(at instanceof HTMLElement) || at.matches(GUARD)) return;
			if (isOfPanes) return;
			setPopup(at.closest(POPUP) ?? undefined);
			if (popup.current === undefined && outside.current?.at !== at) setOutside({ at, byKeys: !pressing });
		};
		const onFocus = (event: FocusEvent) => {
			const address = addressAt(event.target);
			if (address === undefined) return;
			const created = createdAt(event.target);
			if (holding.current || apart.current || early.current !== undefined) return blurIn(element);
			if (holder.current.kind === "pane" && holder.current.address === address && holder.current.created === created)
				return comeBack();
			if (tabbing) choose(address, created);
			// A menu that closes gives the focus back to where it was, also when its command moved the keyboard.
			else (targetIn(element, holder.current) ?? element).focus({ preventScroll: true });
		};
		const onKey = (event: KeyboardEvent) => {
			if (passing.current || MODIFIERS.has(event.key)) return;
			if (event.key === "Escape" && isRowDragging()) return;
			pressing = false;
			const { own, takes, starts } = latest.current;
			const isTaken = takes(event);
			act.current = actOf(event, isTaken);
			if (holder.current.kind === "quiet") {
				if (popup.current === undefined && !typesElsewhere()) {
					holder.current = { ...holder.current, lastKey: performance.now() };
					latest.current.onStray();
					event.preventDefault();
					event.stopPropagation();
					return;
				}
				endQuiet(holder.current);
			}
			// No command takes it while a text is composed or a dialog is there. The browser would close its window with it.
			// A plain character that the person bound is text for whatever has the focus.
			const isShortcut = event.ctrlKey || event.altKey || event.metaKey;
			if (isShortcut && own.some((matches) => matches(event)) && !isTaken) event.preventDefault();
			const taken = isTaken || starts(event);
			const press = pressed.current.get(event.code);
			// A press in a recording is forgotten, so that its repeats do nothing after the recording, until the key is let go.
			if (event.target instanceof Element && event.target.matches(RECORDING)) pressed.current.delete(event.code);
			else if (!event.repeat) pressed.current.set(event.code, { event, taken });
			else if (taken !== press?.taken || !isSameKey(event, press.event)) {
				event.preventDefault();
				event.stopPropagation();
				return;
			}
			if (document.activeElement?.matches(MESSAGE) !== true) setPast(true);
			// The focus is on nothing, or on the main area around the panes.
			const isLeft = apart.current || (!holding.current && wasOutside());
			if (isLeft && holder.current.kind === "pane" && document.activeElement?.contains(element) !== false) release();
			if (holder.current.kind === "pane") {
				const shown = paneIn(element, holder.current.address);
				if (shown !== null && createdAt(shown) !== holder.current.created) release();
			}
			const mayWait = !taken && !event.repeat && !event.metaKey && !isCopy(event);
			if (
				mayWait &&
				holder.current.kind === "pane" &&
				isEarly(document.activeElement, holder.current.address, holder.current.created)
			) {
				const { address, created } = holder.current;
				latest.current.onUsed(address);
				const isSecond = first.current !== undefined;
				const text = expect();
				text.address = address;
				// The first step of a two-step key is no text.
				if (isSecond) {
					text.lose();
					release();
				} else handOver(text, address, created);
			}
			if (early.current !== undefined && keep(event, early.current)) return;
			if (event.isComposing || holding.current) return;
			const focused = document.activeElement;
			const nothing = isNothing(focused);
			if (holder.current.kind !== "pane") {
				latest.current.onStray();
				// On nothing, on the main area around the panes, or in the window.
				const isHere = focused?.contains(element) !== false || element.contains(focused);
				const tab = event.key === "Tab" && !typesElsewhere() && isHere;
				// After the use of another part of the page no Tab is meant for a shell that is gone.
				const isQuiet = isLeft || event.timeStamp - holder.current.lastKey >= QUIET_MS;
				const moves = tab && !event.repeat && isQuiet;
				// While the person moves by Tab, the next one may follow at once.
				holder.current = { kind: "none", lastKey: moves ? Number.NEGATIVE_INFINITY : event.timeStamp };
				if (tab && !moves) event.preventDefault();
				return;
			}
			const { address, created } = holder.current;
			const pane = paneFor(element, address, created);
			const field = pane?.querySelector<HTMLElement>(FIELD);
			const onPane =
				pane !== null &&
				(focused === pane || (focused?.matches("[data-pane-body]") === true && focused.contains(pane)));
			const atPane = nothing || onPane || focused === field;
			// A press beside the terminal leaves the focus on the pane or on nothing (below).
			if (
				(field || attachesFirst(pane, attached.current)) &&
				atPane &&
				first.current === undefined &&
				starts(event) &&
				// Without a link the first step goes nowhere, as each other key: the terminal must hear of it.
				(attachesFirst(pane, attached.current) || pane?.querySelector(LOST) == null)
			) {
				latest.current.onUsed(address);
				pane?.focus({ preventScroll: true });
				first.current = event;
				return;
			}
			if (field && first.current !== undefined) {
				if (event.repeat || latest.current.takes(event)) return;
				const step = first.current;
				first.current = undefined;
				pass(field, step);
				// The first step went nowhere, and the second one must not come without it.
				if (heldBy(holder.current) === undefined) return event.preventDefault();
			}
			if (!nothing && !onPane) {
				if (pane?.contains(focused) && !latest.current.takes(event)) latest.current.onUsed(address);
				return;
			}
			// A press beside the terminal leaves the focus on the pane or on nothing. The terminal copies what is selected
			// there; every other key goes on in the terminal's field, and this listener sees it there.
			if (!field || event.metaKey || isCopy(event)) return;
			if (document.activeElement !== field) field.focus({ preventScroll: true });
			if (latest.current.takes(event)) return;
			if (!pass(field, event)) event.preventDefault();
		};
		/** After the command of a two-step key, or the Escape that ended it. */
		const onDone = (event: KeyboardEvent) => {
			if (first.current === undefined || first.current === event || passing.current) return;
			if (event.repeat || MODIFIERS.has(event.key)) return;
			first.current = undefined;
			focus();
		};
		/** The pane or the browser window loses the focus: nothing waits for a second step any more. */
		const onBlur = () => {
			first.current = undefined;
		};
		const onUp = (event: KeyboardEvent) => pressed.current.delete(event.code);
		const onLeave = () => {
			onBlur();
			onCancelPress();
			pressed.current.clear();
			if (early.current !== undefined) release();
			// A frame that takes the focus tells the page only this, and the page knows it a moment later. The panel
			// takes the focus in that same moment from a frame that the person did not choose (`useFocusByPress`), before or after
			// this one, as the listeners were added. So what counts is one moment after that.
			const look = () => {
				const focused = document.activeElement;
				if (focused?.matches("iframe") !== true || addressAt(focused) !== undefined || !hasPanel(element)) return;
				panelFocus.current = focused;
				setApart(true);
			};
			setTimeout(() => setTimeout(look));
		};
		/** After every other listener: a Tab that a terminal took moves nothing. */
		const onTab = (event: KeyboardEvent) => {
			if (event.key !== "Tab" || event.defaultPrevented) return;
			tabbing = true;
			setTimeout(() => {
				tabbing = false;
			});
		};
		const onCutOff = (event: Event) => {
			const address = addressAt(event.target);
			if (address !== undefined && address === heldBy(holder.current)) release();
		};
		// The first change of a state is the end of "connecting". A terminal can connect again later in the same place.
		const observer = new MutationObserver((changes) => {
			for (const { target } of changes) attached.current.add(target as Element);
		});
		observer.observe(element, { subtree: true, attributeFilter: [STATE] });
		element.addEventListener("pointerdown", onPress, true);
		element.addEventListener("drop", onDrop, true);
		element.addEventListener("focusin", onFocus);
		element.addEventListener("focusout", onBlur);
		element.addEventListener(CUT_OFF, onCutOff);
		window.addEventListener("pointerdown", onAnyPress, true);
		window.addEventListener("pointerup", onRelease, true);
		window.addEventListener("pointercancel", onCancelPress, true);
		window.addEventListener("focusin", onAnyFocus, true);
		window.addEventListener("paste", onInsert, true);
		window.addEventListener("drop", onInsert, true);
		window.addEventListener("keydown", onKey, true);
		window.addEventListener("keydown", onTab);
		window.addEventListener("keydown", onDone);
		window.addEventListener("keyup", onUp, true);
		window.addEventListener("blur", onLeave);
		return () => {
			observer.disconnect();
			element.removeEventListener("pointerdown", onPress, true);
			element.removeEventListener("drop", onDrop, true);
			element.removeEventListener("focusin", onFocus);
			element.removeEventListener("focusout", onBlur);
			element.removeEventListener(CUT_OFF, onCutOff);
			window.removeEventListener("pointerdown", onAnyPress, true);
			window.removeEventListener("pointerup", onRelease, true);
			window.removeEventListener("pointercancel", onCancelPress, true);
			window.removeEventListener("focusin", onAnyFocus, true);
			window.removeEventListener("paste", onInsert, true);
			window.removeEventListener("drop", onInsert, true);
			window.removeEventListener("keydown", onKey, true);
			window.removeEventListener("keydown", onTab);
			window.removeEventListener("keydown", onDone);
			window.removeEventListener("keyup", onUp, true);
			window.removeEventListener("blur", onLeave);
		};
	}, [
		root,
		give,
		setPast,
		setApart,
		setOutside,
		setPopup,
		seePopup,
		endQuiet,
		comeBack,
		wasOutside,
		pass,
		target,
		focus,
		release,
		expect,
		handOver,
	]);
	const hold = useCallback(() => {
		holding.current = true;
		first.current = undefined;
		drop();
		if (root.current !== null) blurIn(root.current);
	}, [root, drop]);
	// After each render, not each change of `held`: a `hold` whose dialog went before it was drawn ends too.
	useEffect(() => {
		if (held) return hold();
		if (!holding.current) return;
		holding.current = false;
		setPast(false);
		const before = outside.current;
		if (wroteInGone(act.current)) {
			if (before?.byKeys !== true) comeBack();
			return interrupt();
		}
		// After the dialog gave the focus back. `hold` took it from the terminal, so the dialog can give it to any button
		// that had it at some time, and that is no choice of the person: what counts is `before`. The person goes back to
		// a button that they reached with the keys.
		requestAnimationFrame(() => {
			if (outside.current !== undefined) setOutside(before);
			if (outside.current?.byKeys !== true) comeBack();
			else if (isNothing(document.activeElement)) outside.current.at.focus();
			focus();
		});
	});
	const afterMenu = useCallback(() => {
		// "Mark as seen" holds nothing back, but its refusal may show before the menu is gone.
		if (holding.current || early.current !== undefined || document.activeElement?.closest("[role=dialog]"))
			return false;
		setPast(false);
		return isByKeys() ? true : (target() ?? true);
	}, [setPast, target, isByKeys]);
	useEffect(() => {
		// The plugin of the chat went, and with it the message field: a terminal has its place.
		const { current: last } = act;
		if (
			last.kind === "writes" &&
			last.address !== undefined &&
			wroteInGone(last) &&
			root.current !== null &&
			holder.current.kind === "pane" &&
			last.address === holder.current.address &&
			paneFor(root.current, holder.current.address, holder.current.created)?.dataset.hcView === "terminal"
		)
			interrupt();
		// A split beside a pane draws the pane anew, and the focus in it is gone.
		if (document.activeElement === document.body) focus();
	});
	const wentTo = useCallback(
		(address: string | undefined) => {
			if (early.current !== undefined && early.current.address !== address) release();
		},
		[release],
	);
	const take = useCallback(
		(address: string, created?: number) => {
			const start = normalizeCreated(created);
			wentTo(address);
			give({ kind: "pane", address, created: start, isPast: false });
			// At once: until then the pane that had the keyboard would get the next key. One that does not show yet takes no
			// focus, and then no pane has it.
			focus();
			if (
				root.current !== null &&
				(addressAt(document.activeElement) !== address || createdAt(document.activeElement) !== start)
			)
				blurIn(root.current);
			// After the render that shows the pane. A field that comes later gets the focus from its pane.
			requestAnimationFrame(focus);
			if (early.current !== undefined) return handOver(early.current, address, start);
			// The message field of a chat that is drawn anew comes when the chat was read.
			const given = holder.current;
			const until = performance.now() + EARLY_MS;
			const look = () => {
				if (holder.current !== given || root.current === null || performance.now() > until) return;
				if (typesElsewhere()) return;
				const pane = paneFor(root.current, address, start);
				if (pane !== null && pane.dataset.hcView !== "chat") return;
				if (pane === null || pane.querySelector(MESSAGE) === null) return requestAnimationFrame(look);
				focus();
			};
			requestAnimationFrame(look);
		},
		[root, give, focus, handOver, wentTo],
	);
	const releaseFrom = useCallback(
		(addresses: readonly string[]) => {
			const held = heldPane(holder.current)?.address;
			if (held !== undefined && addresses.includes(held)) release();
		},
		[release],
	);
	const offer = useCallback(
		(address: string, created?: number) => {
			if (holder.current.kind === "none" && !apart.current && !typesElsewhere()) take(address, created);
			else release();
		},
		[take, release],
	);
	const typeFirst = useCallback(() => {
		if (holder.current.kind !== "pane" || root.current === null || apart.current || typesElsewhere()) return;
		const pane = paneFor(root.current, holder.current.address, holder.current.created);
		if (attachesFirst(pane, attached.current)) {
			// No text: what the person types after it must not come without it.
			expect().lose();
			return release();
		}
		const field = targetIn(root.current, holder.current);
		if (first.current !== undefined && field?.matches(FIELD)) pass(field, first.current);
	}, [root, pass, expect, release]);
	const land = useCallback(
		(at: HTMLElement | null) => {
			setApart(false);
			at?.focus();
		},
		[setApart],
	);
	const usesPanel = useCallback(() => apart.current, []);
	const inPanel = useMemo(
		() => ({
			onPointerDownCapture: ({
				target: pressedTarget,
				currentTarget,
				pointerType,
				button,
				ctrlKey,
				metaKey,
				shiftKey,
				altKey,
			}: ReactPointerEvent<HTMLElement>) => {
				if (
					pointerType === "mouse" &&
					button === 0 &&
					!ctrlKey &&
					!metaKey &&
					!shiftKey &&
					!altKey &&
					pressedTarget instanceof Element &&
					pressedTarget.closest("[data-hc-agents-rail-row]") !== null
				)
					return;
				pressedPanel.current = currentTarget;
				setApart(true);
			},
			onFocusCapture: ({
				target: focusedTarget,
				currentTarget,
			}: {
				readonly target: Element;
				readonly currentTarget: Element;
			}) => {
				if (focusedTarget.closest(`[${PRESSING_ATTR}]`) !== null) return;
				panelFocus.current = focusedTarget;
				setIsInPage(isPage(currentTarget));
				setApart(true);
			},
		}),
		[setApart],
	);
	return {
		take,
		offer,
		release,
		releaseFrom,
		wentTo,
		released,
		hold,
		expect,
		expecting,
		typeFirst,
		usesPanel,
		isApart,
		usesPage: isApart && isInPage,
		inPanel,
		isOutside: isOutside || isInPopup,
		isByKeys,
		land,
		afterMenu,
	};
}

/** Whether a field that takes text outside of the panes has the focus. */
function typesElsewhere(): boolean {
	const focused = document.activeElement;
	return focused?.matches(TEXT) === true && addressAt(focused) === undefined;
}

/** Whether a dialog or menu is there, and not about to go. */
function isShown(popup: Element): boolean {
	return popup.isConnected && popup.closest(CLOSED) === null;
}

/** What a key can do to what has the focus. `isTaken`: a command takes it. */
function actOf(event: KeyboardEvent, isTaken: boolean): Act {
	const focused = document.activeElement;
	const field = focused?.matches(TEXT) === true && !focused.matches(FIELD) ? focused : undefined;
	const { key } = event;
	if (isTaken || key === "Escape" || key === "Enter" || (key === " " && field === undefined)) return closesNow();
	return field === undefined ? { kind: "other" } : writesIn(field);
}

const closesNow = (): Act => ({ kind: "closes", at: performance.now() });

const writesIn = (field: Element): Act => ({ kind: "writes", field, address: addressAt(field) });

/** Whether the person wrote last in a field that is gone. */
function wroteInGone(act: Act): boolean {
	return act.kind === "writes" && !act.field.isConnected;
}

/** Whether a part with `inPanel` is the panel, and not its divider or a block of the rail. */
function isPage(part: Element | undefined): boolean {
	return part?.matches(`[${BESIDE}]`) === true;
}

function hasPanel(root: Element): boolean {
	return root.querySelector(`[${BESIDE}]`) !== null;
}

/** Whether a repeat is of this press: the same key with the same modifiers. */
function isSameKey(event: KeyboardEvent, press: KeyboardEvent): boolean {
	return (
		press.code === event.code &&
		press.altKey === event.altKey &&
		press.ctrlKey === event.ctrlKey &&
		press.metaKey === event.metaKey &&
		press.shiftKey === event.shiftKey &&
		press.getModifierState("AltGraph") === event.getModifierState("AltGraph")
	);
}

/** Whether a pane shows a terminal that never attached there. One that is not drawn yet may be such a pane. */
function attachesFirst(pane: HTMLElement | null, attached: WeakSet<Element>): boolean {
	if (pane === null) return true;
	if (pane.dataset.hcView !== "terminal") return false;
	const terminal = pane.querySelector(`[${STATE}]`);
	return terminal === null || (terminal.getAttribute(STATE) === "connecting" && !attached.has(terminal));
}

/** Whether files are dropped: a text or a part of the page that is dragged chooses no terminal. */
function isFileDrop(event: ClipboardEvent | DragEvent): boolean {
	return event.type === "drop" && (event as DragEvent).dataTransfer?.types.includes("Files") === true;
}

function isNothing(focused: Element | null): boolean {
	return focused === null || focused === document.body;
}

/** On a touch screen the focus would bring its keyboard up. */
function isTouch(): boolean {
	return matchMedia("(pointer: coarse)").matches;
}

/** The terminal whose pane has the keyboard. */
function heldBy(holder: Holder): string | undefined {
	return holder.kind === "pane" ? holder.address : undefined;
}

/** The pane holder of `holder`, also while waiting out a quiet pause after a popup vanished. */
function heldPane(holder: Holder): Extract<Holder, { readonly kind: "pane" }> | undefined {
	if (holder.kind === "pane") return holder;
	return holder.kind === "quiet" && holder.before.kind === "pane" ? holder.before : undefined;
}

/** Normalizes a terminal start time (`created_ms`): positive finite numbers stay, 0 or missing becomes `undefined`. */
function normalizeCreated(value: number | undefined): number | undefined {
	return value !== undefined && Number.isFinite(value) && value > 0 ? value : undefined;
}

function createdAt(target: EventTarget | null): number | undefined {
	const raw = target instanceof Element ? target.closest(`[${PANE}]`)?.getAttribute(CREATED) : null;
	if (raw === null || raw === undefined) return undefined;
	return normalizeCreated(Number(raw));
}

/** The keys that copy a selection. */
function isCopy(event: KeyboardEvent): boolean {
	return event.ctrlKey && (event.key === "Insert" || (event.shiftKey && event.code === "KeyC"));
}

/** Whether the browser holds a non-collapsed text selection inside `holder`'s pane. */
function hasSelectionIn(root: Element, holder: Holder): boolean {
	if (holder.kind !== "pane") return false;
	const selection = window.getSelection();
	const pane = paneFor(root, holder.address, holder.created);
	if (selection === null || pane === null) return false;
	// The rows of a terminal are in a shadow root: `isCollapsed` says true for a selection there.
	const rows = pane.querySelector(SCREEN)?.shadowRoot;
	// Chrome has this function since 137: without it only the plain selection below counts.
	const inRows = rows && selection.getComposedRanges?.({ shadowRoots: [rows] })[0];
	if (inRows?.collapsed === false && rows?.contains(inRows.startContainer)) return true;
	return !selection.isCollapsed && selection.rangeCount > 0 && selection.getRangeAt(0).intersectsNode(pane);
}

/** Takes the focus from the pane in `root` that has it. */
function blurIn(root: Element): void {
	const focused = document.activeElement;
	if (focused instanceof HTMLElement && root.contains(focused) && addressAt(focused) !== undefined) focused.blur();
}

function addressAt(target: EventTarget | null): string | undefined {
	return target instanceof Element ? (target.closest(`[${PANE}]`)?.getAttribute(PANE) ?? undefined) : undefined;
}

/** What takes the focus in the pane that has the keyboard: the field of its page or of its chat, else the pane. */
function targetIn(root: Element, holder: Holder): HTMLElement | null {
	if (holder.kind !== "pane") return null;
	const pane = paneFor(root, holder.address, holder.created);
	const message = holder.isPast ? null : pane?.querySelector<HTMLElement>(MESSAGE);
	return pane?.querySelector<HTMLElement>(FIELD) ?? message ?? pane;
}

function paneFor(root: Element, address: string, created: number | undefined): HTMLElement | null {
	const pane = paneIn(root, address);
	return pane !== null && createdAt(pane) === created ? pane : null;
}

function paneIn(root: Element, address: string): HTMLElement | null {
	return root.querySelector(`[${PANE}="${CSS.escape(address)}"]`);
}
