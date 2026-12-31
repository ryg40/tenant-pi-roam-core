// What both pages of this plugin share: why servr or Walkr gave no answer, and the address of servr.

import { bool, nullable, obj, oneOf, Server, type Static, str } from "@earendil-works/pi-roam/v1";
import { servrPlugin } from "./plugin.ts";

/** Why there is no answer; each has its words in `messages.ts`. */
export const Why = oneOf(
	"config",
	"no-program",
	"timeout",
	"connection",
	"failed",
	"unreadable",
	"too-large",
	"no-servr",
	"old-servr",
	"no-data",
	"bad-data",
	"no-walkr",
	"walkr-closed",
	"refused",
	"gone",
	"busy",
);

/** Why there is no answer. */
export type Why = Static<typeof Why>;

/** A failed read or write: why, and the words of servr or Walkr or `""`. */
export const Failure = obj({ why: Why, detail: str() });

/** A failed read or write. */
export type Failure = Static<typeof Failure>;

/** The public address of servr's own server, for owners only; `null`: servr has none. */
export const ServrAddress = servrPlugin.remote("servr-address", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { origin: nullable(str()) },
});

/** Whether the plugin has something to show here, for owners only: without it, its page has no entry. */
export const PageEntry = servrPlugin.remote("page-entry", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { shows: bool() },
});
