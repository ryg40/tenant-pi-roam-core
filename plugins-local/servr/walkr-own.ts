// What an owner's page needs from Walkr on the server: the waiting count at the link and the owner-only `pass` bridge
// for Walkr's bundled page. Walkr's address and page token never leave the bridge and the server.

import {
	arr,
	bool,
	int,
	lit,
	method,
	nullable,
	obj,
	oneOf,
	opt,
	Server,
	type Static,
	str,
	union,
	unknown,
} from "@earendil-works/pi-roam/v1";
import { servrPlugin } from "./plugin.ts";

/** The most new waiting Walkr sessions carried for one full read. */
export const WALKR_ARRIVALS_MAX = 3;

/** Walkr's session ID shape: `YYYYMMDDTHHMMSSZ-` followed by twelve lowercase hex digits. */
export const WALKR_SESSION_PATTERN = /^[0-9]{8}T[0-9]{6}Z-[0-9a-f]{12}$/;

/** What a toast needs for one newly arrived waiting Walkr session. */
export const WalkrArrival = obj({
	id: str({ pattern: WALKR_SESSION_PATTERN.source }),
	title: str(),
	repo: str(),
});

/** One newly arrived waiting Walkr session. */
export type WalkrArrival = Static<typeof WalkrArrival>;

/**
 * Newly arrived waiting sessions from the latest full read after a prior full read (at most `WALKR_ARRIVALS_MAX`,
 * newest first). `seq` is `0` before the first full read or while the last read failed or was incomplete.
 */
export const WalkrArrivals = obj({ seq: int(), items: arr(WalkrArrival, { max: WALKR_ARRIVALS_MAX }) });

/** Newly arrived waiting sessions from one full read. */
export type WalkrArrivals = Static<typeof WalkrArrivals>;

/** Shared empty arrival value while reading, after a failed or incomplete read, or when Walkr is absent. */
export const NO_WALKR_ARRIVALS: WalkrArrivals = { seq: 0, items: [] };

/**
 * How many sessions wait for the owner and the latest newly arrived waiting sessions, for owners only: the number at
 * the title-bar link, the right-rail pill, and arrival toasts on every page.
 */
export const WalkrWaiting = servrPlugin.remote("waiting", {
	version: 2,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	/**
	 * `count` is `null` before the first read and without a Walkr. `failed`: the last read failed, so no one knows it.
	 * `arrivals`: at most `WALKR_ARRIVALS_MAX` new waiting sessions from the last full read (`seq: 0` when unbaselined).
	 */
	state: { count: nullable(int()), failed: bool(), arrivals: WalkrArrivals },
});

/** Base path of Walkr's bundled page iframe: `/x/tenant.servr/walkr/page/<digest>/`. */
export const WALKR_PAGE_PATH = servrPlugin.route("walkr/page");

/** Largest UTF-8 encoded JSON body for a `pass` POST: keeps the Chord WebSocket frame below 1 MiB. */
export const PASS_BODY_MAX = 512 * 1024;

/** One API request from Walkr's bundled page: only GET and POST on Walkr's Compare or Feedback JSON API. */
export const PassRequest = obj({
	method: oneOf("GET", "POST"),
	path: str({ pattern: "^/_walkr/(?:compare|feedback)/api/[A-Za-z0-9/_-]+$" }),
	body: opt(unknown()),
});

/** One API request from Walkr's bundled page. */
export type PassRequest = Static<typeof PassRequest>;

/** What `pass` answers: Walkr's HTTP status and parsed JSON body, a protocol mismatch, or an oversized POST body. */
export const PassAnswer = union([
	obj({ kind: lit("answer"), status: int(), body: unknown() }),
	obj({ kind: lit("protocol"), expected: int(), actual: int() }),
	obj({ kind: lit("body-too-large") }),
]);

/** What `pass` answers. */
export type PassAnswer = Static<typeof PassAnswer>;

/** Owner-only bridge for Walkr's bundled page: its build digest and `pass` for Walkr API requests. */
export const WalkrBridge = servrPlugin.remote("walkr-bridge", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { digest: str() },
	methods: { pass: method(PassRequest, PassAnswer) },
});
