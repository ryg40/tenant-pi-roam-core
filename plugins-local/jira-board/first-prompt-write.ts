// The one write of a first prompt: into its own part of the description, or as a comment. The ticket is read right
// before, so that all that others wrote stays, and so that nothing goes into a ticket that moved to another project.

import { type FirstPromptWrite, placedInAdf, placedInWiki } from "./first-prompt-part.ts";
import { type GatedWrites, PRE_READ_MS } from "./gate.ts";
import { issuePath } from "./ids.ts";
import type { JiraCore } from "./jira-core.ts";
import { adfOfMarkdown, wikiOfMarkdown } from "./markdown.ts";
import type { PutOutcome } from "./own-first-prompt.ts";
import { at, textAt } from "./request.ts";
import { writeComment } from "./service-desk.ts";

/** The most characters that Jira takes for a description. */
const DESCRIPTION_MAX = 32_767;

/** Writes `text` at the ticket `key`, one time. `key` is the one that Jira gave when the text was written. */
export async function writeFirstPrompt(
	core: JiraCore,
	writes: GatedWrites,
	key: string,
	{ text, to }: FirstPromptWrite,
): Promise<PutOutcome> {
	const path = issuePath(key);
	const answer = await core.read("rest", path, AbortSignal.timeout(PRE_READ_MS), { fields: "description,project" });
	const issue = core.good(answer);
	// Jira answers to the key of before too. The text is from the repository of the project where the ticket was.
	if (textAt(issue, "key") !== key) return { kind: "changed" };
	const fields = at(issue, "fields");
	if (to.kind === "comment") {
		const words = { adf: adfOfMarkdown(text), wiki: wikiOfMarkdown(text) };
		const outcome = await writeComment(core, writes, {
			key,
			project: at(fields, "project"),
			...words,
			audience: "team",
		});
		return outcome.kind === "moved" ? { kind: "changed" } : outcome;
	}
	const now = at(fields, "description");
	const next = core.isCloud
		? placedInAdf(now, text, to.was)
		: placedInWiki(textAt(fields, "description"), text, to.was);
	if (next.kind === "there") return { kind: "done" };
	if (next.kind !== "placed") return { kind: next.kind };
	if (next.length > DESCRIPTION_MAX) return { kind: "full" };
	const touched = { projects: [textAt(fields, "project", "id")] };
	return ended(await writes.write("rest", path, "PUT", { fields: { description: next.description } }, touched));
}

const ended = (sent: Awaited<ReturnType<GatedWrites["write"]>>): PutOutcome =>
	sent.kind === "ok" ? { kind: "done" } : sent;
