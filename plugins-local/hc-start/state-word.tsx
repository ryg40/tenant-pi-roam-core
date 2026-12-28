// The word for the state of a terminal, with the mark that gives it a form.

import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { messages } from "./messages.ts";

/** The word. `unseen`: its last turn ended, and the owner has not looked at it yet. */
export function StateWord({ state, unseen = false }: { readonly state: string; readonly unseen?: boolean }) {
	const { t } = useMessages(messages);
	return (
		<span data-tenant-state={unseen ? "done" : (MARKS.get(state) ?? "quiet")}>
			{unseen ? t("unseen") : t("state", state)}
		</span>
	);
}

/** The states that ask for a look. In the others nothing goes on: a shell, or an agent that is idle. */
const MARKS: ReadonlyMap<string, "waiting" | "working"> = new Map([
	["blocked", "waiting"],
	["error", "waiting"],
	["working", "working"],
]);
