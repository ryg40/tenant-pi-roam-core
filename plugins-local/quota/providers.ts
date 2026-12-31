// The accounts of the model providers of Pi: Codex, Copilot, Google and OpenRouter.
//
// Parts from a fork of Herdr (Apache-2.0, see plugins-local/hc-chat/engine/LICENSE), changed for Pi Roam.

import { createHash } from "node:crypto";
import {
	checkFolder,
	isFolder,
	type Json,
	json,
	meters,
	NONE,
	type Reading,
	readJson,
	readShared,
	SLOTS,
} from "./files.ts";
import type { Row } from "./own.ts";
import { type Account, errorRow, isKnown, type Raw, rowOf, type Source, sourceOf } from "./rows.ts";
import {
	between,
	DAY,
	finite,
	freshTime,
	list,
	MINUTE,
	percent,
	REFRESH_MS,
	readingTime,
	resetTime,
	snapshotLifetime,
	zonedTime,
} from "./values.ts";

/** The names of the readings that this file reads. */
export const PROVIDER_READINGS = /^(?:codex-usage|copilot-usage|openrouter-usage|google-ultra-[0-9a-f]{24})\.json$/;

/** The accounts of Codex. */
export const codex: Source = async (home) => {
	const [file, hidden] = await Promise.all([readShared(home, "codex-usage.json"), hiddenCodexOf(home)]);
	return (now) => codexRows(file, hidden, now);
};

/** The account of GitHub Copilot. */
export const copilot = sourceOf("Copilot", (home) => readShared(home, "copilot-usage.json"), copilotAccount);

/** The Google account of the Pi profile. */
export const google = sourceOf("Google", readGoogle, googleAccount);

/** The key of OpenRouter. */
export const openrouter = sourceOf(
	"OpenRouter",
	(home) => readShared(home, "openrouter-usage.json"),
	openrouterAccount,
);

/** The ids of the Codex accounts that the owner hides. */
async function hiddenCodexOf(home: string): Promise<ReadonlySet<string>> {
	const shows = await meters(home);
	const hidden = new Set<string>();
	for (const slot of SLOTS) {
		if (await shows("codex", slot)) continue;
		hidden.add(`openai-codex-${slot}`);
		if (slot === "1") hidden.add("openai-codex");
	}
	return hidden;
}

/** Two polls of the writer (300 s) and 33 s. */
const CODEX_FLOOR_MS = 633_000;
const CODEX_PLANS = new Set(["free", "go", "plus", "pro", "pro_lite", "team", "business", "enterprise", "edu"]);
const CODEX_WINDOW = /^(?:[1-9]\d{0,2}[mhd]|week|weekly|daily)$/;
const CODEX_NAMES = new Map([
	["weekly", "week"],
	["daily", "24h"],
]);

function codexRows(file: Reading, hidden: ReadonlySet<string>, now: number): readonly Row[] {
	if (file.kind === "none") return [];
	if (file.kind === "refused") return [errorRow("Codex")];
	const snapshot = json(file.value.snapshot);
	const checkedAt = readingTime(snapshot.checkedAt, now);
	if (checkedAt === undefined) return [];
	const lifetime = snapshotLifetime(snapshot.staleAfter, CODEX_FLOOR_MS);
	const goodAt = json(file.value.goodAt);
	const rows = new Map<number, Row>();
	for (const account of list(snapshot.accounts, 8)) {
		const id = typeof account.provider === "string" ? account.provider : "";
		const number = codexNumber(id);
		if (number === undefined || hidden.has(id) || account.login === false || rows.has(number)) continue;
		const good = Object.hasOwn(goodAt, id) ? readingTime(goodAt[id], now) : undefined;
		const shown = codexAccount(account, good, { checkedAt, lifetime }, now);
		if (shown !== undefined) rows.set(number, rowOf(`Codex${number}`, shown, now));
	}
	return [...rows].sort(([a], [b]) => a - b).map(([, row]) => row);
}

/** `openai-codex` is the first account, `openai-codex-<n>` the one with that number. */
function codexNumber(id: string): number | undefined {
	if (id === "openai-codex") return 1;
	const number = Number(/^openai-codex-([1-9]\d{0,2})$/.exec(id)?.[1]);
	return number < 900 ? number : undefined;
}

/**
 * One Codex account. After a failed login its writer keeps the percents of the last good reading; they count only with
 * the time of that reading (`good`), which is then the age of the row.
 */
function codexAccount(
	account: Json,
	good: number | undefined,
	{ checkedAt, lifetime }: Pick<Account, "checkedAt" | "lifetime">,
	now: number,
): Account | undefined {
	const failed = account.state === "error";
	const cached = !failed && account.state !== "ok";
	const windows = list(account.windows, 8).flatMap((window): readonly Raw[] => {
		const name = typeof window.label === "string" ? window.label.toLowerCase() : "";
		const label = CODEX_WINDOW.test(name) ? (CODEX_NAMES.get(name) ?? name) : "window";
		// The rail shows no 5-hour window, of any provider: no state and no age of it either.
		if (label === "5h") return [];
		const left =
			window.unavailable === true || (cached && good === undefined) ? undefined : percent(window.remainingPercent);
		return [{ label, left, resetsAt: left && resetTime(zonedTime(window.resetsAt), now) }];
	});
	if (!failed && windows.length === 0) return undefined;
	const showsCached = cached && good !== undefined && windows.some((window) => isKnown(window, now));
	const at = showsCached ? Math.min(good, checkedAt) : checkedAt;
	if (now - at > DAY) return undefined;
	const plan = typeof account.plan === "string" && CODEX_PLANS.has(account.plan) ? account.plan : null;
	return { failed, windows: failed ? [] : windows, plan, checkedAt: at, lifetime };
}

const PROFILES = [".pi", "profiles"];
const PROFILE_NAMES = ["tenant-pi", "tenant-pi-full"];
const AUTH_LIMIT = 256 * 1024;

/** A coordinate of a public key, as a JWK has it. */
const COORDINATE = /^[A-Za-z0-9_-]{1,512}$/;

/**
 * The Google reading of the login of the Pi profile. Its name is a hash of the login's public key, so `auth.json` of
 * the profile is opened for `dpopKey.x` and `dpopKey.y`; no other field of it is used, and none leaves this function.
 */
async function readGoogle(home: string): Promise<Reading> {
	for (const name of PROFILE_NAMES) {
		const profile = [...PROFILES, name];
		const folder = await checkFolder(home, profile, isFolder);
		if (folder === "none") continue;
		if (folder === "refused") return { kind: "refused" };
		const auth = await readJson(home, profile, "auth.json", AUTH_LIMIT);
		if (auth.kind !== "read") return auth;
		const { x, y } = json(json(auth.value["google-ai-ultra"]).dpopKey);
		if (typeof x !== "string" || typeof y !== "string" || !COORDINATE.test(x) || !COORDINATE.test(y)) return NONE;
		const login = createHash("sha256")
			.update(JSON.stringify([x, y]))
			.digest("hex")
			.slice(0, 24);
		return await readShared(home, `google-ultra-${login}.json`);
	}
	return NONE;
}

/** The shortest lifetime of a reading: two polls of the footer (60 s) and 33 s. */
const FLOOR_MS = 153_000;
/** Three polls of the footer (5 minutes). */
export const FOOTER_LIFETIME_MS = 15 * MINUTE + REFRESH_MS;
const COPILOT_WINDOWS = ["premium", "chat", "compl"];

function copilotAccount(value: Json, now: number): Account | undefined {
	const snapshot = json(value.snapshot);
	const checkedAt = freshTime(snapshot.checkedAt, now);
	const failed = snapshot.state === "error";
	if (checkedAt === undefined || !Array.isArray(snapshot.windows) || (!failed && snapshot.state !== "ok"))
		return undefined;
	const given = list(snapshot.windows, 4);
	const windows = COPILOT_WINDOWS.flatMap((label): readonly Raw[] => {
		const window = given.find((one) => one.label === label);
		if (window === undefined) return [];
		const left = percent(window.remainingPercent);
		return [{ label, left, resetsAt: left && resetTime(zonedTime(window.resetsAt), now) }];
	});
	// A plan without a metered window has no limit.
	if (windows.length === 0) windows.push({ label: "unlimited", left: { kind: "unlimited" }, resetsAt: undefined });
	const plan = typeof snapshot.plan === "string" && /^[a-z_]{1,40}$/.test(snapshot.plan) ? snapshot.plan : null;
	const lifetime = snapshotLifetime(snapshot.staleAfter, FLOOR_MS);
	return { failed, windows: failed ? [] : windows, plan, checkedAt, lifetime };
}

/** The monthly allowance. A reading without a percent or a reset is of a poll that runs or failed: not available. */
export function googleAccount(value: Json, now: number): Account | undefined {
	const checkedAt = freshTime(value.checkedAt, now);
	if (checkedAt === undefined) return undefined;
	const left = percent(value.remaining);
	const resetsAt = resetTime(finite(value.resetsAt), now);
	const known = left !== undefined && resetsAt !== undefined;
	const window = { label: "month", left: known ? left : undefined, resetsAt: known ? resetsAt : undefined };
	const lifetime = 5 * MINUTE + FLOOR_MS + REFRESH_MS;
	return { failed: false, windows: [window], plan: null, checkedAt, lifetime };
}

/** The dollars that fill the meter of OpenRouter. */
const SCALE_DOLLARS = 25;
const OPENROUTER_NAMES = new Map<unknown, string>([
	["daily", "24h"],
	["weekly", "week"],
	["monthly", "month"],
]);

/** The money that the key can still spend: the balance, or the rest of its limit when that is less or the only one. */
function openrouterAccount(value: Json, now: number): Account | undefined {
	const checkedAt = freshTime(value.at, now);
	const spent = between(value.spent, 0, 1e9);
	const limit = between(value.limit, 0, 1e9);
	const balance = between(value.balance, -1e9, 1e9);
	if (checkedAt === undefined || spent === undefined || limit === 0) return undefined;
	const limitLeft = limit === undefined ? undefined : limit - spent;
	const account = (window: Raw): Account => ({
		failed: false,
		windows: [window],
		plan: null,
		checkedAt,
		lifetime: FOOTER_LIFETIME_MS,
	});
	if (balance !== undefined && (limitLeft === undefined || balance <= limitLeft))
		return account({ label: "left", left: dollars(balance), resetsAt: undefined });
	if (limitLeft === undefined) return undefined;
	const label = OPENROUTER_NAMES.get(value.interval) ?? "total";
	return account({ label, left: dollars(limitLeft), resetsAt: resetTime(finite(value.resetsAt), now) });
}

function dollars(amount: number): Raw["left"] {
	const percent = (Math.max(0, Math.min(amount, SCALE_DOLLARS)) / SCALE_DOLLARS) * 100;
	return { kind: "dollars", dollars: amount, percent };
}
