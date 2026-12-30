// The small marks that cards, filters and the details share: a person, a priority, an epic.

import type { CSSProperties } from "react";
import { epicHueOf } from "./epic-hue.ts";
import { TypeIcon } from "./icons.tsx";
import styles from "./marks.module.css";
import type { Epic, Hue, Person, Priority, TicketType } from "./own.ts";

/** Up to two letters of a name: the first and the last word. */
function initialsOf(name: string): string {
	const words = name.split(/\s+/).filter((word) => /\p{L}|\p{N}/u.test(word));
	const letters = [words[0], words.length > 1 ? words.at(-1) : undefined].map((word) => [...(word ?? "")][0] ?? "");
	return letters.join("").toUpperCase() || "?";
}

/** One of eight tones, the same for a person on each page. */
function toneOf(id: string): number {
	let sum = 7;
	for (const letter of id) sum = (sum * 31 + (letter.codePointAt(0) ?? 0)) % 9973;
	return sum % 8;
}

/** A person as a disc with initials; a dashed ring for nobody. `label`: its words for a screen reader. */
export function PersonMark({
	person,
	label,
	size = "small",
}: {
	readonly person: Person | null;
	readonly label: string;
	readonly size?: "small" | "large";
}) {
	return (
		<span
			aria-label={label}
			className={styles.person}
			data-size={size}
			data-tone={person === null ? "none" : toneOf(person.id)}
			role="img"
			title={label}
		>
			{person === null ? "" : initialsOf(person.name)}
		</span>
	);
}

/** A priority as distinct shapes so color alone is never needed: `^^`, `^`, `=`, `v`, `vv`; its name without a level. */
export function PriorityMark({ priority }: { readonly priority: Priority }) {
	if (priority.level === null)
		return (
			<span className={styles.priorityName} title={priority.name}>
				{priority.name}
			</span>
		);
	const mark = () => {
		switch (priority.level) {
			case 1:
				return (
					<path
						d="M3.5 7.9 8 3.4l4.5 4.5M3.5 12.7 8 8.2l4.5 4.5"
						fill="none"
						stroke="currentColor"
						strokeLinecap="round"
						strokeLinejoin="round"
						strokeWidth="1.9"
					/>
				);
			case 2:
				return (
					<path
						d="M3 10.5 8 5.2l5 5.3"
						fill="none"
						stroke="currentColor"
						strokeLinecap="round"
						strokeLinejoin="round"
						strokeWidth="2.1"
					/>
				);
			case 4:
				return (
					<path
						d="M3 5.5 8 10.8l5-5.3"
						fill="none"
						stroke="currentColor"
						strokeLinecap="round"
						strokeLinejoin="round"
						strokeWidth="2.1"
					/>
				);
			case 5:
				return (
					<path
						d="M3.5 3.6 8 8.1l4.5-4.5M3.5 8.4 8 12.9l4.5-4.5"
						fill="none"
						stroke="currentColor"
						strokeLinecap="round"
						strokeLinejoin="round"
						strokeWidth="1.9"
					/>
				);
			default:
				return (
					<path
						d="M3 5.8h10M3 10.2h10"
						fill="none"
						stroke="currentColor"
						strokeLinecap="round"
						strokeWidth="2.1"
					/>
				);
		}
	};
	return (
		<svg
			aria-label={priority.name}
			className={styles.priority}
			data-level={priority.level}
			role="img"
			viewBox="0 0 16 16"
		>
			<title>{priority.name}</title>
			{mark()}
		</svg>
	);
}

/** The type of a ticket: its mark in its colour, with its name for a screen reader. */
export function TypeMarked({ type }: { readonly type: TicketType }) {
	return (
		<span aria-label={type.name} className={styles.type} data-type={type.mark} role="img" title={type.name}>
			<TypeIcon mark={type.mark} />
		</span>
	);
}

/** The name of an epic in its colour. */
export function EpicMark({ epic }: { readonly epic: Pick<Epic, "key" | "name" | "hue"> }) {
	return (
		<span className={styles.epic} style={hueStyle(epicHueOf(epic))} title={epic.name}>
			{epic.name}
		</span>
	);
}

/** The style that gives an element the colour of an epic, as `--jb-hue`; without an epic a quiet line. */
export const hueStyle = (hue: Hue | undefined) =>
	({ "--jb-hue": hue === undefined ? "var(--semantic-color-border-secondary)" : `var(--jb-${hue})` }) as CSSProperties;
