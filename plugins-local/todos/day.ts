// Due dates in words. Every function takes the day of the person's browser: the server's day is not the person's.
// The rules are those of the panel "To-do" of Herdr.
//
// Parts from a fork of Herdr (Apache-2.0, see plugins-local/hc-chat/engine/LICENSE), changed for Pi Roam.

import type { Words } from "./own.ts";

const DAY_MS = 86_400_000;

const WEEKDAYS: readonly (readonly string[])[] = [
	["sun", "sunday"],
	["mon", "monday"],
	["tue", "tues", "tuesday"],
	["wed", "wednesday"],
	["thu", "thur", "thurs", "thursday"],
	["fri", "friday"],
	["sat", "saturday"],
];

/** The day of `date` where the browser is. */
export function dayOf(date: Date): string {
	const two = (part: number) => String(part).padStart(2, "0");
	return `${String(date.getFullYear()).padStart(4, "0")}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

/** `day` as a number that rises by one each day; `undefined` when there is no such day. */
export function dayNumber(day: string): number | undefined {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return undefined;
	const time = Date.parse(`${day}T00:00:00Z`);
	// Some engines take a 31 February as a day of March.
	return Number.isNaN(time) || dayAt(time / DAY_MS) !== day ? undefined : time / DAY_MS;
}

/** The day with the number `number`. */
function dayAt(number: number): string {
	return new Date(number * DAY_MS).toISOString().slice(0, 10);
}

/** The day that `word` names (`today`, `fri`, `2027-01-04`); a weekday is the next one, never today. */
function dayOfWord(word: string, today: number): string | undefined {
	switch (word) {
		case "today":
			return dayAt(today);
		case "tomorrow":
		case "tmr":
		case "tmrw":
			return dayAt(today + 1);
		case "yesterday":
			return dayAt(today - 1);
	}
	const weekday = WEEKDAYS.findIndex((names) => names.includes(word));
	// Day 0 was a Thursday.
	if (weekday >= 0) return dayAt(today + ((weekday - ((today + 4) % 7) + 7) % 7 || 7));
	return dayNumber(word) === undefined ? undefined : word;
}

/** `text` in one line with single spaces, as every stored text is. */
export function clean(text: string): string {
	return text.replace(/\s+/g, " ").trim();
}

/** What a person typed: the last `@` word that names a day is the due date, the rest is the text (maybe empty). */
export function wordsOf(typed: string, today: string): Words {
	const parts = clean(typed).split(" ");
	const now = dayNumber(today) ?? 0;
	for (let at = parts.length - 1; at >= 0; at--) {
		const part = parts[at] ?? "";
		const due = part.startsWith("@") ? dayOfWord(part.slice(1).toLowerCase(), now) : undefined;
		if (due !== undefined) return { text: parts.toSpliced(at, 1).join(" "), due };
	}
	return { text: parts.join(" "), due: "" };
}

/** `words` as a person types them. */
export function typedOf({ text, due }: Words): string {
	return due === "" ? text : `${text} @${due}`;
}
