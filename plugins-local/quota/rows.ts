// Turns readings into the rows of the page, after the rules of the quota rail of Herdr. Each value that leaves the
// server passed a check: labels come from fixed names, percents are numbers in 0..100, times are strict. No text of a
// file goes on, but a plan: of Codex from a fixed list, of Copilot any word of `a-z` and `_`.

import type { EpochMs } from "@earendil-works/pi-roam/v1";
import type { Json, Reading } from "./files.ts";
import type { Alarm, Left, Level, Row, Tint, Window, Worst } from "./own.ts";

/** The accounts of one service: reads its files below the home folder, and gives their rows for a moment. */
export type Source = (home: string) => Promise<(now: number) => readonly Row[]>;

/** The rows of `sources`, always in their order: the state of an account never moves it. */
export async function readRows(sources: readonly Source[], home: string): Promise<Row[]> {
	const read = await Promise.all(sources.map((source) => source(home)));
	const now = Date.now();
	return read.flatMap((rowsAt) => rowsAt(now));
}

/** The source of an account that has one reading. */
export function sourceOf(
	label: string,
	read: (home: string) => Promise<Reading>,
	accountOf: (value: Json, now: number) => Account | undefined,
): Source {
	return async (home) => {
		const reading = await read(home);
		return (now) => oneRow(label, reading, accountOf, now);
	};
}

/** `source` with its names in the color of their family. */
export function tinted(tint: Tint, source: Source): Source {
	return async (home) => {
		const rowsAt = await source(home);
		return (now) => rowsAt(now).map((row) => ({ ...row, tint }));
	};
}

/** The states from the worst to the best. An exhausted account comes before one whose state is not known. */
const WORST = ["exhausted", "error", "low", "stale", "unavailable", "normal"] as const satisfies readonly Worst[];

/** The worst state of all rows and windows; `null` without a row. */
export function worstOf(rows: readonly Row[]): Worst | null {
	const states = new Set<string>(rows.flatMap(({ state, windows }) => [state, ...windows.map(({ level }) => level)]));
	return WORST.find((state) => states.has(state)) ?? null;
}

/** The alarm state from account windows: `exhausted`, else `low`, else `null`. */
export function alarmOf(rows: readonly Row[]): Alarm | null {
	let low = false;
	for (const { windows } of rows) {
		for (const { level } of windows) {
			if (level === "exhausted") return "exhausted";
			if (level === "low") low = true;
		}
	}
	return low ? "low" : null;
}

/** A window before its state is known: `undefined` for what the reading does not say. */
export type Raw = {
	readonly label: string;
	readonly left: Exclude<Left, { kind: "none" }> | undefined;
	readonly resetsAt: number | undefined;
};

/** An account before its state is known. */
export type Account = {
	readonly failed: boolean;
	readonly windows: readonly Raw[];
	readonly plan: string | null;
	readonly checkedAt: number;
	readonly lifetime: number;
};

/** The row of an account that has one reading. */
export function oneRow(
	label: string,
	file: Reading,
	accountOf: (value: Json, now: number) => Account | undefined,
	now: number,
): readonly Row[] {
	switch (file.kind) {
		case "none":
			return [];
		case "refused":
			return [errorRow(label)];
		case "read": {
			const account = accountOf(file.value, now);
			return account === undefined ? [] : [rowOf(label, account, now)];
		}
	}
}

/** The row of an account that cannot be read. */
export function errorRow(label: string): Row {
	return { label, tint: "plain", state: "error", active: false, plan: null, windows: [] };
}

/** The row of an account with a reading. */
export function rowOf(label: string, account: Account, now: number): Row {
	const stale = now - account.checkedAt >= account.lifetime;
	return {
		label,
		tint: "plain",
		state: account.failed ? "error" : stale ? "stale" : "ok",
		active: false,
		plan: account.plan,
		windows: account.windows.map((window) => windowOf(window, now)),
	};
}

const LOW_PERCENT = 25;
const EXHAUSTED_PERCENT = 10;

function windowOf(raw: Raw, now: number): Window {
	const left = isKnown(raw, now) ? raw.left : undefined;
	return {
		label: raw.label,
		level: levelOf(left),
		left: left ?? { kind: "none" },
		resetsAt: (raw.resetsAt as EpochMs | undefined) ?? null,
	};
}

/** Whether the reading says something about the window of now: after its reset it is about the window before. */
export function isKnown({ left, resetsAt }: Raw, now: number): boolean {
	return left !== undefined && !(resetsAt !== undefined && resetsAt <= now);
}

function levelOf(left: Raw["left"]): Level {
	if (left === undefined) return "unavailable";
	if (left.kind === "unlimited" || left.percent > LOW_PERCENT) return "normal";
	return left.percent > EXHAUSTED_PERCENT ? "low" : "exhausted";
}
