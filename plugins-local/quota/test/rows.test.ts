// The states of a row and its windows.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { googleAccount } from "../providers.ts";
import { alarmOf, errorRow, oneRow, worstOf } from "../rows.ts";

const NOW = Date.UTC(2026, 10, 25, 18);
const MINUTE = 60_000;

/** The row of a Google reading. */
function shown(remaining: number, { age = MINUTE, resetsIn = 60 * MINUTE } = {}) {
	const value = { checkedAt: NOW - age, remaining, resetsAt: NOW + resetsIn };
	const rows = oneRow("Google", { kind: "read", value }, googleAccount, NOW);
	return {
		state: rows[0]?.state,
		level: rows[0]?.windows[0]?.level,
		left: rows[0]?.windows[0]?.left,
		worst: worstOf(rows),
	};
}

describe("the state of a window", () => {
	it("is low at 25 percent left and exhausted at 10", () => {
		assert.deepEqual(
			[26, 25, 11, 10, 0].map((percent) => shown(percent).level),
			["normal", "low", "low", "exhausted", "exhausted"],
		);
	});

	it("is not available once its reset has passed, without the old percent", () => {
		const { level, left, worst } = shown(5, { resetsIn: 0 });
		assert.deepEqual({ level, left, worst }, { level: "unavailable", left: { kind: "none" }, worst: "unavailable" });
	});
});

describe("the state of a row", () => {
	it("is stale at the end of the lifetime of its reading, and the row goes after a day", () => {
		const lifetime = 5 * MINUTE + 153_000 + 45_000;
		assert.equal(shown(80, { age: lifetime - 1 }).state, "ok");
		assert.deepEqual([shown(80, { age: lifetime }).state, shown(80, { age: lifetime }).worst], ["stale", "stale"]);
		assert.equal(shown(80, { age: 24 * 60 * MINUTE + 1 }).state, undefined);
	});
});

describe("the alarm of all rows", () => {
	it("prefers exhausted over low and keeps low beside an account error", () => {
		const low = oneRow(
			"Google",
			{ kind: "read", value: { checkedAt: NOW - MINUTE, remaining: 20, resetsAt: NOW + 60 * MINUTE } },
			googleAccount,
			NOW,
		);
		const exhausted = oneRow(
			"Google",
			{ kind: "read", value: { checkedAt: NOW - MINUTE, remaining: 5, resetsAt: NOW + 60 * MINUTE } },
			googleAccount,
			NOW,
		);
		const err = errorRow("OpenRouter");
		assert.equal(worstOf([err, ...low]), "error");
		assert.equal(alarmOf([err, ...low]), "low");
		assert.equal(alarmOf([...low, ...exhausted]), "exhausted");
		assert.equal(alarmOf([err]), null);
	});
});
