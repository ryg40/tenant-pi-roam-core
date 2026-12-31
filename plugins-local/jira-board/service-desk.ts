// Who reads a comment in a service desk project (Jira Service Management): only the team, or the customer too. Each comment
// that Pi Roam writes goes out here, and nothing else decides about it.

import { Failure } from "./failure.ts";
import { type GatedWrites, PRE_READ_MS } from "./gate.ts";
import { issuePath, numberId } from "./ids.ts";
import type { JiraCore } from "./jira-core.ts";
import type { Audience, Comment, Outcome } from "./own.ts";
import { at, listAt, textAt } from "./request.ts";

/** A comment on its way to Jira. */
export type NewComment = {
	/** The ticket, and its project as the ticket has it, read right before. */
	readonly key: string;
	readonly project: unknown;
	/** The same words in both forms that Jira takes. */
	readonly adf: unknown;
	readonly wiki: string;
	/** What the person chose for this comment. Only a service desk project has a customer. */
	readonly audience: Audience;
};

/** What became of a comment. */
export type Commented = Extract<Outcome, { kind: "done" | "refused" | "moved" | "unknown" }>;

/** What the type of a project says. `unknown`: it can't be read, or it is a word that is not known here. */
export type ProjectKind = "service-desk" | "no-customers" | "unknown";

/**
 * Writes a comment, by one request at most. Only the team reads it, unless the project is known as a service desk and
 * the person chose the customer.
 */
export async function writeComment(core: JiraCore, writes: GatedWrites, comment: NewComment): Promise<Commented> {
	const { key, project, adf, wiki, audience } = comment;
	const id = textAt(project, "id");
	let kind = kindIn(project);
	if (kind === "unknown") {
		const signal = AbortSignal.timeout(PRE_READ_MS);
		kind = await kindBy(async () => core.good(await core.read("rest", `project/${numberId(id)}`, signal)));
		// That read can take long, and a ticket that moved meanwhile has other readers.
		const now = await core.read("rest", issuePath(key), AbortSignal.timeout(PRE_READ_MS), { fields: "project" });
		if (textAt(core.good(now), "fields", "project", "id") !== id) return { kind: "moved" };
	}
	const touched = { projects: [id] };
	const plain = (isInternal?: boolean) => {
		const properties =
			isInternal === undefined ? {} : { properties: [{ key: PROPERTY, value: { internal: isInternal } }] };
		const body = { body: core.isCloud ? adf : wiki, ...properties };
		return writes.write("rest", `${issuePath(key)}/comment`, "POST", body, touched);
	};
	const cloudNote = () =>
		writes.write("servicedesk", `request/${key}/comment`, "POST", { body: wiki, public: false }, touched);
	const isReply = kind === "service-desk" && audience === "customer";
	// Jira Cloud says that a comment without a mark is public, and documents only the API of the service desk for an
	// internal note. So a note that this API refuses goes no other way. Data Center has the property for both.
	const isNote = core.isCloud && kind !== "no-customers" && !isReply;
	const isMarked = !core.isCloud && kind !== "no-customers";
	const sent = await (isNote ? cloudNote() : plain(isMarked ? !isReply : undefined));
	if (sent.kind === "refused" && isNote) return { ...sent, isNote };
	if (sent.kind !== "ok") return sent;
	const said = kind === "no-customers" ? "unknown" : audienceOf(sent.answer.value);
	const reader = said !== "unknown" ? said : isReply ? "customer" : "team";
	return reader === audience ? { kind: "done" } : { kind: "done", isPublic: reader === "customer" };
}

/** What the project of a ticket is, for what a page shows: by the ticket itself, else by a read that is kept. */
export async function projectKind(core: JiraCore, project: unknown, signal: AbortSignal): Promise<ProjectKind> {
	const kind = kindIn(project);
	if (kind !== "unknown") return kind;
	return kindBy(async () => core.kept(`project/${numberId(textAt(project, "id"))}`, signal));
}

/** Who reads a comment of a service desk project, by what Jira says of it. */
export function audienceOf(comment: unknown): NonNullable<Comment["audience"]> {
	// The answer of the other API has `public`, Jira Cloud `jsdPublic`, and Data Center only the property.
	const isPublic = at(comment, "public") ?? at(comment, "jsdPublic");
	if (typeof isPublic === "boolean") return isPublic ? "customer" : "team";
	const mark = listAt(comment, "properties")?.find((one) => textAt(one, "key") === PROPERTY);
	// Atlassian's own examples have it as a boolean and as a text.
	const internal = String(at(mark, "value", "internal"));
	return internal === "true" ? "team" : internal === "false" ? "customer" : "unknown";
}

/** The property of a comment that says whether only the team reads it. */
const PROPERTY = "sd.public.comment";

/** The kind of the project that `read` gives; a failure is `unknown`. */
async function kindBy(read: () => Promise<unknown>): Promise<ProjectKind> {
	try {
		return kindIn(await read());
	} catch (error) {
		if (!(error instanceof Failure)) throw error;
		return "unknown";
	}
}

function kindIn(project: unknown): ProjectKind {
	switch (textAt(project, "projectTypeKey")) {
		case "service_desk":
			return "service-desk";
		case "software":
		case "business":
		case "product_discovery":
			return "no-customers";
		default:
			return "unknown";
	}
}
