// Which pane the keyboard belongs to. A terminal page inside a pane takes no focus and no stray key by itself
// (`tenant.hc-terminal`, its README), so the keyboard moves only by the person: by a press in a pane, by Tab, or by a
// move on the page (`take`). When its terminal goes away, no pane has it (`release`), and typed text goes nowhere until
// the person chooses again. A Tab just after that is no choice: it completes a word in a shell, and the person did not
// see yet that the terminal is gone.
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
// A repeat of a held key does only what its own first press did. When a modifier comes or goes meanwhile, it is another
// key: `Alt+Shift+L` would go on as `Alt+L`, and `Alt+L` as an "l" for whatever has the focus then.

import { useCommandTakes, useKeyMatch } from "@earendil-works/pi-roam/v1/web";
import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import { TERMINAL_COMMANDS } from "./commands.ts";
import { EARLY_MS, EarlyText, MODIFIERS } from "./early-text.ts";
import { useStartsSequence } from "./sequence.ts";

/** The attribute that names a pane's terminal, on the element around the pane's content. */
const PANE = "data-hc-pane";

/** The field of a terminal page that takes its keys. */
const FIELD = "[data-hc-terminal] textarea";

/** The keyboard of the panes. */
export type Keyboard = {
	/** Gives the keyboard to the pane of a terminal, also before it is there. */
	readonly take: (address: string) => void;
	/** Gives the keyboard to the pane of a terminal that came late, unless the person types somewhere: then `release`. */
	readonly offer: (address: string) => void;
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
	/** Where a menu that closes gives the focus: to the pane that has the keyboard, else (`true`) back to its button. */
	readonly afterMenu: () => HTMLElement | boolean;
};

/** How long no key was pressed before a Tab is a choice again, after a `release`. */
const QUIET_MS = 1000;

/** The field for a message to an agent, in its chat (`tenant.hc-chat`), while it takes text. */
const MESSAGE = "[data-hc-message]:not([readonly], [disabled])";

/** How a terminal's page stands (`tenant.hc-terminal`, `Standing`): "connecting" at first, and it takes keys when "live". */
const STATE = "data-hc-terminal-state";

/** The states of a terminal without its link: a key goes nowhere. */
const LOST = ["connecting", "page-lost", "link-lost"].map((state) => `[${STATE}="${state}"]`).join();

/** The event of a terminal whose input may be missing (`tenant.hc-terminal`, `terminal-session.ts`). */
const CUT_OFF = "hc-terminal-cut-off";

/** A field that takes text, of any part of the page. */
const TEXT = "input, textarea, [contenteditable]:not([contenteditable='false'])";

/** Who has the keyboard: the pane of a terminal, or none. */
type Holder =
	/** `isPast`: a key or a press came since. A message without its start must not stand in the field of a chat. */
	| { readonly kind: "pane"; readonly address: string; readonly isPast: boolean }
	/** `lastKey`: when the last key was pressed or the keyboard was released, on the clock of the events. */
	| { readonly kind: "none"; readonly lastKey: number };

/** What the person does with the keyboard. */
export type KeyboardUse = {
	/** The person used a terminal's pane by a press, Tab or a typed key; called for each, also in the pane that has it. */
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
	const give = useCallback((next: Holder) => {
		holder.current = next;
		first.current = undefined;
		setReleased(next.kind === "none");
	}, []);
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
	/** Hands a press on to the field of a terminal; `false`: the terminal took it. */
	const pass = useCallback((field: HTMLElement, event: KeyboardEvent) => {
		passing.current = true;
		field.focus({ preventScroll: true });
		const left = field.dispatchEvent(new KeyboardEvent("keydown", event));
		passing.current = false;
		return left;
	}, []);
	const target = useCallback(() => {
		return root.current === null || isTouch() ? null : targetIn(root.current, holder.current);
	}, [root]);
	const focus = useCallback(() => {
		// Not between the two steps of a key: the pane has the focus for the second one.
		if (holding.current || early.current !== undefined || first.current !== undefined) return;
		target()?.focus({ preventScroll: true });
	}, [target]);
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
	/** Types a text into the terminal at `address` when that one attaches for the first time and is live. */
	const handOver = useCallback(
		(text: EarlyText, address: string) => {
			const look = () => {
				if (!text.waiting) return;
				const pane = root.current === null ? null : paneIn(root.current, address);
				const field = pane?.querySelector<HTMLTextAreaElement>(FIELD);
				const isLive = pane?.querySelector(`[${STATE}="live"]`) != null;
				if (text.late || (!isLive && !attachesFirst(pane, attached.current))) {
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
		const choose = (address: string) => {
			give({ kind: "pane", address, isPast: false });
			latest.current.onUsed(address);
		};
		/** Keeps a press for the terminal that starts. Another one than text ends the wait, and goes on. */
		const keep = (event: KeyboardEvent, text: EarlyText): boolean => {
			const { takes, starts, own } = latest.current;
			const isCommand = takes(event);
			if (!typesElsewhere(element) && text.take(event, isCommand)) {
				event.preventDefault();
				event.stopPropagation();
				return true;
			}
			// Another command does what the person wants. One for the terminal in use does nothing now, nor does Ctrl+C.
			if (!isCommand || starts(event) || own.some((matches) => matches(event))) text.lose();
			release();
			return false;
		};
		/** Whether what comes to `at` is for the terminal that has the keyboard, while that one attaches for the first time. */
		const isEarly = (at: Element | null): boolean => {
			if (holder.current.kind === "none" || holding.current || early.current !== undefined || isTouch())
				return false;
			const pane = paneIn(element, holder.current.address);
			if (!isNothing(at) && at !== pane && at !== pane?.querySelector(FIELD)) return false;
			return attachesFirst(pane, attached.current);
		};
		/** A paste or a drop is no text that can wait, and the text around it must not come without it. */
		const onInsert = (event: ClipboardEvent | DragEvent) => {
			const target = event.target instanceof Element ? event.target : document.body;
			const pane = target.closest(`[${PANE}]`);
			const to = early.current === undefined ? heldBy(holder.current) : early.current.address;
			const text = early.current ?? (isEarly(pane ?? target) ? expect() : undefined);
			if (text === undefined) return;
			text.lose();
			release();
			// One for another part of the page is not for a terminal, and a drop on another terminal is for that one.
			if (!element.contains(target) || (event.type === "drop" && pane !== null && addressAt(pane) !== to)) return;
			event.preventDefault();
			event.stopPropagation();
			// The part under it can still show that it takes the files (`settled.ts`).
			if (event.type === "drop") target.dispatchEvent(new window.MouseEvent("dragleave", { bubbles: true }));
		};
		const onPress = (event: PointerEvent) => {
			const address = addressAt(event.target);
			first.current = undefined;
			if (address !== undefined) choose(address);
		};
		/** A press anywhere, before the one in a pane. */
		const onAnyPress = () => {
			setPast(true);
			if (early.current !== undefined) release();
		};
		const onFocus = (event: FocusEvent) => {
			const address = addressAt(event.target);
			if (address === undefined) return;
			if (holding.current || early.current !== undefined) return blurIn(element);
			if (address === heldBy(holder.current)) return;
			if (tabbing) choose(address);
			// A menu that closes gives the focus back to where it was, also when its command moved the keyboard.
			else (targetIn(element, holder.current) ?? element).focus({ preventScroll: true });
		};
		const onKey = (event: KeyboardEvent) => {
			if (passing.current || MODIFIERS.has(event.key)) return;
			// No command takes it while a text is composed or a dialog is there. The browser would close its window with it.
			// A plain character that the person bound is text for whatever has the focus.
			const { own, takes, starts } = latest.current;
			const isShortcut = event.ctrlKey || event.altKey || event.metaKey;
			if (isShortcut && own.some((matches) => matches(event)) && !takes(event)) event.preventDefault();
			const taken = takes(event) || starts(event);
			const press = pressed.current.get(event.code);
			if (!event.repeat) pressed.current.set(event.code, { event, taken });
			else if (taken !== press?.taken || !isSameKey(event, press.event)) {
				event.preventDefault();
				event.stopPropagation();
				return;
			}
			if (document.activeElement?.matches(MESSAGE) !== true) setPast(true);
			const mayWait = !taken && !event.repeat && !event.metaKey && !isCopy(event);
			if (mayWait && isEarly(document.activeElement) && holder.current.kind === "pane") {
				const { address } = holder.current;
				latest.current.onUsed(address);
				const isSecond = first.current !== undefined;
				const text = expect();
				text.address = address;
				// The first step of a two-step key is no text.
				if (isSecond) {
					text.lose();
					release();
				} else handOver(text, address);
			}
			if (early.current !== undefined && keep(event, early.current)) return;
			if (event.isComposing || holding.current) return;
			const focused = document.activeElement;
			const nothing = isNothing(focused);
			if (holder.current.kind === "none") {
				latest.current.onStray();
				const tab = event.key === "Tab" && (nothing || element.contains(focused));
				const moves = tab && !event.repeat && event.timeStamp - holder.current.lastKey >= QUIET_MS;
				// While the person moves by Tab, the next one may follow at once.
				holder.current = { kind: "none", lastKey: moves ? Number.NEGATIVE_INFINITY : event.timeStamp };
				if (tab && !moves) event.preventDefault();
				return;
			}
			const { address } = holder.current;
			const pane = paneIn(element, address);
			const field = pane?.querySelector<HTMLElement>(FIELD);
			const atPane = nothing || focused === pane || focused === field;
			// A selection leaves the focus on the pane or on nothing (below).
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
			if (!nothing && focused !== pane) {
				if (pane?.contains(focused) && !latest.current.takes(event)) latest.current.onUsed(address);
				return;
			}
			// A selection with the mouse leaves the focus on the pane or on nothing. The terminal that has it copies it;
			// every other key goes on in the terminal's field, and this listener sees it there.
			if (!field || event.metaKey || isCopy(event)) return;
			field.focus({ preventScroll: true });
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
			pressed.current.clear();
			if (early.current !== undefined) release();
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
		element.addEventListener("focusin", onFocus);
		element.addEventListener("focusout", onBlur);
		element.addEventListener(CUT_OFF, onCutOff);
		window.addEventListener("pointerdown", onAnyPress, true);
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
			element.removeEventListener("focusin", onFocus);
			element.removeEventListener("focusout", onBlur);
			element.removeEventListener(CUT_OFF, onCutOff);
			window.removeEventListener("pointerdown", onAnyPress, true);
			window.removeEventListener("paste", onInsert, true);
			window.removeEventListener("drop", onInsert, true);
			window.removeEventListener("keydown", onKey, true);
			window.removeEventListener("keydown", onTab);
			window.removeEventListener("keydown", onDone);
			window.removeEventListener("keyup", onUp, true);
			window.removeEventListener("blur", onLeave);
		};
	}, [root, give, setPast, pass, focus, release, expect, handOver]);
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
		// After the dialog gave the focus back to where it was.
		requestAnimationFrame(focus);
	});
	const afterMenu = useCallback(() => {
		// "Mark as seen" holds nothing back, but its refusal may show before the menu is gone.
		if (holding.current || early.current !== undefined || document.activeElement?.closest("[role=dialog]"))
			return false;
		setPast(false);
		return target() ?? true;
	}, [setPast, target]);
	useEffect(() => {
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
		(address: string) => {
			wentTo(address);
			give({ kind: "pane", address, isPast: false });
			// At once: until then the pane that had the keyboard would get the next key. One that does not show yet takes no
			// focus, and then no pane has it.
			focus();
			if (root.current !== null && addressAt(document.activeElement) !== address) blurIn(root.current);
			// After the render that shows the pane. A field that comes later gets the focus from its pane.
			requestAnimationFrame(focus);
			if (early.current !== undefined) return handOver(early.current, address);
			// The message field of a chat that is drawn anew comes when the chat was read.
			const given = holder.current;
			const until = performance.now() + EARLY_MS;
			const look = () => {
				if (holder.current !== given || root.current === null || performance.now() > until) return;
				const pane = paneIn(root.current, address);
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
			const held = heldBy(holder.current);
			if (held !== undefined && addresses.includes(held)) release();
		},
		[release],
	);
	const offer = useCallback(
		(address: string) => {
			if (holder.current.kind === "none" && !typesElsewhere(root.current)) take(address);
			else release();
		},
		[root, take, release],
	);
	const typeFirst = useCallback(() => {
		const held = heldBy(holder.current);
		if (held === undefined || root.current === null) return;
		if (attachesFirst(paneIn(root.current, held), attached.current)) {
			// No text: what the person types after it must not come without it.
			expect().lose();
			return release();
		}
		const field = targetIn(root.current, holder.current);
		if (first.current !== undefined && field?.matches(FIELD)) pass(field, first.current);
	}, [root, pass, expect, release]);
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
		afterMenu,
	};
}

/** Whether a field that takes text outside of `root` has the focus. */
function typesElsewhere(root: Element | null): boolean {
	const focused = document.activeElement;
	return focused?.matches(TEXT) === true && root?.contains(focused) !== true;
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

/** The keys that copy a selection. */
function isCopy(event: KeyboardEvent): boolean {
	return event.ctrlKey && (event.key === "Insert" || (event.shiftKey && event.code === "KeyC"));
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
	if (holder.kind === "none") return null;
	const pane = paneIn(root, holder.address);
	const message = holder.isPast ? null : pane?.querySelector<HTMLElement>(MESSAGE);
	return pane?.querySelector<HTMLElement>(FIELD) ?? message ?? pane;
}

function paneIn(root: Element, address: string): HTMLElement | null {
	return root.querySelector(`[${PANE}="${CSS.escape(address)}"]`);
}
