// What an owner's page reads: a row for each account. Nothing else of a source file has a place here: no token, no mail
// address, no account ID.

import {
	arr,
	bool,
	EpochMs,
	lit,
	nullable,
	num,
	obj,
	oneOf,
	Server,
	type Static,
	str,
	union,
	whileFollowed,
} from "@earendil-works/pi-roam/v1";
import { quotaPlugin } from "./plugin.ts";

/** The state of one window. `unavailable`: no percent, or its reset has passed since the reading. */
export const Level = oneOf("normal", "low", "exhausted", "unavailable");

/** The state of one window. */
export type Level = Static<typeof Level>;

/** What is left of a window. `percent` is the length of the meter; for dollars it is their share of a fixed scale. */
export const Left = union([
	obj({ kind: lit("percent"), percent: num() }),
	obj({ kind: lit("dollars"), dollars: num(), percent: num() }),
	obj({ kind: lit("unlimited") }),
	obj({ kind: lit("none") }),
]);

/** What is left of a window. */
export type Left = Static<typeof Left>;

/** One usage window of an account. */
export const Window = obj({
	/** One of the fixed names of `rows.ts` (`7d`, `month`), never a text of a file. */
	label: str(),
	level: Level,
	left: Left,
	resetsAt: nullable(EpochMs),
});

/** One usage window of an account. */
export type Window = Static<typeof Window>;

/** The color of an account's name: one for each family of accounts, `plain` for a family without one. */
export const Tint = oneOf("green", "red", "cyan", "blue", "plain");

/** The color of an account's name. */
export type Tint = Static<typeof Tint>;

/** One account. `error`: its last collection failed or a file of it cannot be read. `stale`: its reading is old. */
export const Row = obj({
	/** `Codex1`, `Codex2`: made from fixed names, never from a label in a file. */
	label: str(),
	tint: Tint,
	state: oneOf("ok", "stale", "error"),
	/** The one of several accounts that the last switch chose. */
	active: bool(),
	plan: nullable(str()),
	windows: arr(Window),
});

/** One account. */
export type Row = Static<typeof Row>;

/** The states of the title bar's entry. */
export const Worst = oneOf("exhausted", "error", "low", "stale", "unavailable", "normal");

/** The states of the title bar's entry. */
export type Worst = Static<typeof Worst>;

/** The window states that keep the title bar link visible as an alarm. */
export const Alarm = oneOf("exhausted", "low");

/** The window states that keep the title bar link visible as an alarm. */
export type Alarm = Static<typeof Alarm>;

/** The accounts, for owners only. `rows` is `null` until the first read; `worst` is `null` without a row. */
export const Quota = quotaPlugin.remote("quota", {
	version: 2,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { rows: whileFollowed(nullable(arr(Row))), worst: nullable(Worst), alarm: nullable(Alarm) },
});

/** Whether the plugin has something to show here, for owners only: without it, its page has no entry. */
export const PageEntry = quotaPlugin.remote("page-entry", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { shows: bool() },
});
