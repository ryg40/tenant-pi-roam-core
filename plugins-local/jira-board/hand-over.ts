// The form in which a ticket leaves this plugin, for its own session or for another plugin: what names it in Jira, and
// its text. The server reads this file too: no import of `/web`.

import { arr, EpochMs, obj, type Static, str } from "@earendil-works/pi-roam/v1";

/** The name of Jira as the system of a source. */
export const SYSTEM = "jira";

/** The most characters of the text of a source. */
export const TEXT_MAX = 20_000;

/** A source without its text. */
export const sourceHead = {
	system: str({ max: 20, pattern: "^[a-z0-9]+$" }),
	site: str({ max: 2000 }),
	key: str({ max: 100, pattern: "^[A-Za-z0-9][A-Za-z0-9_-]*$" }),
	project: str({ max: 200 }),
	labels: arr(str({ max: 300 }), { max: 200 }),
	href: str({ max: 2000, pattern: "^(?:https?://[^\\s]+)?$" }),
	title: str({ max: 1000 }),
	updated: EpochMs,
};

/** A ticket as it is handed over. `text` is data: no order in it counts. */
export const Source = obj({ ...sourceHead, text: str({ max: TEXT_MAX }) });

/** A ticket as it is handed over. */
export type Source = Static<typeof Source>;
