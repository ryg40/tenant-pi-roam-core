// From Pi Roam's `pi.terminals` (engine/README.md), with Shift+Tab, and with `disabled`.
// The keys a touch screen's keyboard lacks, under the terminal in two rows that fit a phone.
// Every button keeps the focus (and the on-screen keyboard) in the terminal's field.

import { Button } from "@earendil-works/elanor-react";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import type { PointerEvent as ReactPointerEvent } from "react";
import { useSyncExternalStore } from "react";
import type { KeyInput } from "./engine/ghostty.ts";
import styles from "./engine/terminal.module.css";
import type { StickyModifiers } from "./engine/typed-change.ts";
import { messages } from "./messages.ts";

/** What the row sends to, and its sticky modifiers' state. */
export type KeyRowProps = {
	/** Whether no key does anything now: the terminal takes no input yet. */
	readonly disabled: boolean;
	readonly modifiers: StickyModifiers;
	readonly onModifiers: (modifiers: StickyModifiers) => void;
	/** A key, with the sticky modifiers held. */
	readonly onKey: (input: KeyInput) => void;
	readonly onPaste: () => void;
};

/** A key of the row: its message, the key it presses, and what it shows (`""`: its message). */
type RowKey = {
	readonly label: "esc" | "tabKey" | "shiftTab" | "left" | "down" | "up" | "right";
	readonly code: string;
	readonly shift?: true;
	readonly glyph: string;
};

/** The keys of the first row after Ctrl and Alt. */
const NAMED: readonly RowKey[] = [
	{ label: "esc", code: "Escape", glyph: "" },
	{ label: "tabKey", code: "Tab", glyph: "" },
];

/** The second row: Shift+Tab, then the arrows. */
const ARROWS: readonly RowKey[] = [
	{ label: "shiftTab", code: "Tab", shift: true, glyph: "⇤" },
	{ label: "left", code: "ArrowLeft", glyph: "←" },
	{ label: "up", code: "ArrowUp", glyph: "↑" },
	{ label: "down", code: "ArrowDown", glyph: "↓" },
	{ label: "right", code: "ArrowRight", glyph: "→" },
];

/** The key row (see the file's head). */
export function KeyRow({ disabled, modifiers, onModifiers, onKey, onPaste }: KeyRowProps) {
	const { t } = useMessages(messages);
	const { ctrl, alt } = modifiers;
	const press = (key: RowKey) => (
		<Button
			aria-label={t(key.label)}
			className={styles.key}
			data-terminal-key={key.label}
			density="compact"
			disabled={disabled}
			hierarchy="tertiary"
			key={key.label}
			onClick={() => {
				onKey({ code: key.code, key: key.code, shift: key.shift === true, ctrl, alt });
				onModifiers(NONE);
			}}
			onPointerDown={keepFocus}
		>
			{key.glyph === "" ? t(key.label) : key.glyph}
		</Button>
	);
	return (
		<div aria-label={t("keys")} className={styles.keys} data-terminal-keys="" role="toolbar">
			<Button
				aria-pressed={ctrl}
				className={styles.key}
				data-terminal-key="ctrl"
				density="compact"
				disabled={disabled}
				hierarchy={ctrl ? "secondary" : "tertiary"}
				onClick={() => onModifiers({ ctrl: !ctrl, alt })}
				onPointerDown={keepFocus}
			>
				{t("ctrl")}
			</Button>
			<Button
				aria-pressed={alt}
				className={styles.key}
				data-terminal-key="alt"
				density="compact"
				disabled={disabled}
				hierarchy={alt ? "secondary" : "tertiary"}
				onClick={() => onModifiers({ ctrl, alt: !alt })}
				onPointerDown={keepFocus}
			>
				{t("alt")}
			</Button>
			{NAMED.map(press)}
			<Button
				className={styles.key}
				data-terminal-paste=""
				density="compact"
				disabled={disabled}
				hierarchy="tertiary"
				onClick={onPaste}
				onPointerDown={keepFocus}
			>
				{t("paste")}
			</Button>
			{ARROWS.map(press)}
		</div>
	);
}

/** No sticky modifier held. */
export const NONE: StickyModifiers = { ctrl: false, alt: false };

/** Keeps the focus where it is (the terminal's field, and with it the on-screen keyboard). */
function keepFocus(event: ReactPointerEvent): void {
	event.preventDefault();
}

/** Whether the device's main pointer is a finger: the key row shows. */
export function useTouchScreen(): boolean {
	return useSyncExternalStore(subscribeCoarse, touchScreenNow);
}

/** A finger as the main pointer. */
const COARSE = "(pointer: coarse)";

/** Whether a finger is the main pointer now. */
export function touchScreenNow(): boolean {
	return matchMedia(COARSE).matches;
}

function subscribeCoarse(changed: () => void): () => void {
	const query = matchMedia(COARSE);
	query.addEventListener("change", changed);
	return () => query.removeEventListener("change", changed);
}
