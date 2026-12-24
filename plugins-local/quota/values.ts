// The checks of single values: the files are written by other programs.
//
// Parts from a fork of Herdr (Apache-2.0, see plugins-local/hc-chat/engine/LICENSE), changed for Pi Roam.

import { isObject, type Json } from "./files.ts";

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

/** How often the files are read. Each lifetime of a reading has this time on top. */
export const REFRESH_MS = 45_000;

/** A clock of a writer may be ahead by this much. */
const SKEW_MS = 5 * MINUTE;
/** A reset further from now than this is not one of a quota window. */
const RESET_RANGE_MS = 400 * DAY;

/** A number that is one. */
export function finite(value: unknown): number | undefined {
	return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

/** A number from `least` to `most`. */
export function between(value: unknown, least: number, most: number): number | undefined {
	const number = finite(value);
	return number !== undefined && number >= least && number <= most ? number : undefined;
}

/** What is left, as a percent. */
export function percent(value: unknown): { readonly kind: "percent"; readonly percent: number } | undefined {
	const number = between(value, 0, 100);
	return number === undefined ? undefined : { kind: "percent", percent: number };
}

/** The time of a reading, not in the future. */
export function readingTime(value: unknown, now: number): number | undefined {
	return between(value, 1e12, now + SKEW_MS);
}

/** The time of a reading that is not older than a day: an older one is no reading. */
export function freshTime(value: unknown, now: number): number | undefined {
	return between(value, Math.max(1e12, now - DAY), now + SKEW_MS);
}

/** A reset that can be one of a quota window. */
export function resetTime(ms: number | undefined, now: number): number | undefined {
	return ms !== undefined && Math.abs(ms - now) <= RESET_RANGE_MS ? ms : undefined;
}

const ZONED = /^(\d{4}-\d{2}-\d{2})T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;

/** The time of an ISO text with a real calendar day and a zone. `Date.parse` alone takes February 31 as March 3. */
export function zonedTime(value: unknown): number | undefined {
	const day = typeof value === "string" ? ZONED.exec(value)?.[1] : undefined;
	if (typeof value !== "string" || day === undefined) return undefined;
	const midnight = Date.parse(`${day}T00:00:00Z`);
	if (Number.isNaN(midnight) || !new Date(midnight).toISOString().startsWith(day)) return undefined;
	const time = Date.parse(value);
	return Number.isNaN(time) ? undefined : time;
}

/** The lifetime that a snapshot gives itself, at most 2 hours and at least `floor`. */
export function snapshotLifetime(staleAfter: unknown, floor: number): number {
	const own = finite(staleAfter);
	return Math.max(Math.min(own !== undefined && own >= 0 ? own : MINUTE, 2 * HOUR), floor) + REFRESH_MS;
}

/** The objects among the first `most` entries of a list. */
export function list(value: unknown, most: number): readonly Json[] {
	return Array.isArray(value) ? value.slice(0, most).filter(isObject) : [];
}
