// Why servr or Walkr gave no answer, as both pages of this plugin tell it.

import { obj, oneOf, type Static, str } from "@earendil-works/pi-roam/v1";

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
