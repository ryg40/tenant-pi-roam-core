// The mark of the account that makes tickets: it is stored with a draft, and only the same account can say later that
// there is no ticket. It tells neither a name nor an email.

import { createHash } from "node:crypto";
import { emailOf, type RestSettings } from "./config.ts";
import { Failure } from "./failure.ts";
import type { JiraCore } from "./jira-core.ts";
import { textAt } from "./request.ts";

/**
 * The mark, in the same form as `accountOf` in the drafts of before this contract: another form would make them unsure for
 * ever. At Cloud it comes from the email and the id of the site. A key of Data Center does not say whose it is: Jira is asked.
 */
export async function accountOf(settings: RestSettings, core: JiraCore, signal: AbortSignal): Promise<string> {
	if (settings.way === "cloud") {
		const email = emailOf(settings.email);
		if (email === undefined) throw new Failure("no-key", settings.email.slice(1));
		return markOf("cloud", email, settings.cloudId ?? new URL(core.site).host);
	}
	const me = core.good(await core.read("rest", "myself", signal));
	const who = textAt(me, "key") || textAt(me, "name");
	if (who === "") throw new Failure("unreadable", "Jira");
	return markOf("data-center", who);
}

const markOf = (way: RestSettings["way"], ...who: readonly string[]) =>
	`${way} ${createHash("sha256").update(who.join("\n").toLowerCase()).digest("hex").slice(0, 16)}`;
