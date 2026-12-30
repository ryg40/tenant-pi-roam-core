// A failure of Jira as the refusal of a call, in the words that the page shows.

import { invalid } from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import type { Trouble } from "./own.ts";

/** What a call throws for a failure. */
export const refusal = ({ why, detail }: Trouble) =>
	invalid("args", `jira-board: ${why}`, { message: messages.message("trouble", why, detail) });
