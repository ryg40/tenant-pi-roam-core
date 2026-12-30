// The names by which Jira finds again what this plugin made there. They stand in Jira, so they never change.

import { createHash } from "node:crypto";

/** The property of a ticket with the id of its draft. */
export const PROPERTY = "tenant.issues-to-jira";

/** The id of the web link to the page at `url`: Jira takes at most 255 characters. */
export const linkIdOf = (url: string) => `${PROPERTY}:${createHash("sha256").update(url).digest("hex")}`;
