// Makes a ticket: one request with its draft, its epic and all its fields, then one that puts it into its sprint.

import type { Created } from "./contract.server.ts";
import { Failure } from "./failure.ts";
import { filled, longText, ticketValue } from "./field-value.ts";
import { hrefOf } from "./find.ts";
import { type GatedWrites, PRE_READ_MS } from "./gate.ts";
import { numberId } from "./ids.ts";
import type { JiraCore } from "./jira-core.ts";
import type { JiraField, Trouble } from "./own.ts";
import type { ProjectRead } from "./project-read.ts";
import { textAt } from "./request.ts";
import type { Order } from "./source.ts";

/** Makes tickets over a shared `JiraCore`. */
export class JiraMake {
	readonly #core: JiraCore;
	readonly #writes: GatedWrites;
	readonly #projects: ProjectRead;

	constructor(core: JiraCore, writes: GatedWrites, projects: ProjectRead) {
		this.#core = core;
		this.#writes = writes;
		this.#projects = projects;
	}

	/** `account` is `null` for a draft that nobody looks for later. Throws when a read before the ticket fails. */
	async make(order: Omit<Order, "account"> & { readonly account: string | null }): Promise<Created> {
		const { project, draft, account, title, description, epic, sprint, fields } = order;
		const { isCloud } = this.#core;
		const types = await this.#projects.types(project, AbortSignal.timeout(PRE_READ_MS));
		const type = types.find((one) => one.type.id === order.type);
		if (type === undefined) return refused("gone");
		// A field that the form does not have could be a project or a parent, which would lead around the gate.
		const strange = fields.find(({ id, value }) => value !== null && !type.fields.some((field) => field.id === id));
		if (strange !== undefined) return refused("refused", strange.id);
		const isEmpty = description.trim() === "";
		if (!isEmpty && type.description === "none") return refused("refused", DESCRIPTION.name);
		const { values, tickets, needs } = filled(type.fields, fields, isCloud);
		const missing = [
			...(isEmpty && type.description === "required" ? [DESCRIPTION] : []),
			...(epic === null && type.epic?.required ? [type.epic] : []),
			...needs,
		];
		if (missing.length > 0) return { kind: "needs", fields: missing };
		// Without its epic it would be another ticket than the person asked for. Cloud need not list the parent as a field.
		if (epic !== null && type.epic === null && !isCloud) return refused("refused", "no epic field");
		const epicId = isCloud ? "parent" : (type.epic?.id ?? "");
		const body = {
			fields: {
				...values,
				project: { id: project },
				issuetype: { id: order.type },
				summary: title,
				...(isEmpty ? {} : { description: longText(description, isCloud) }),
				...(epic === null ? {} : { [epicId]: ticketValue(epicId, epic) }),
			},
			properties: [{ key: draft.property, value: { draft: draft.id } }],
		};
		const sent = await this.#writes.write("rest", "issue", "POST", body, {
			projects: [project],
			tickets: [...(epic === null ? [] : [epic]), ...tickets],
			sprints: sprint === null ? [] : [sprint],
			account,
		});
		if (sent.kind === "unknown") return sent;
		if (sent.kind === "refused") {
			if (sent.trouble.why === "refused") this.#projects.forgetTypes(project);
			return sent;
		}
		const key = textAt(sent.answer.value, "key");
		if (key === "") return { kind: "unknown" };
		// The ticket exists from here on: what fails now must not read as a ticket that was not made.
		return {
			kind: "done",
			key,
			href: hrefOf(this.#core, key),
			sprint: sprint === null ? null : await this.#intoSprint(key, sprint),
		};
	}

	/** Puts a new ticket into a sprint; the answer is why not. */
	async #intoSprint(key: string, sprint: string): Promise<Trouble | null> {
		try {
			const body = { issues: [key] };
			// The ticket, not its project: a rule of Jira can have moved it right after it was made.
			const touched = { tickets: [key], sprints: [sprint] };
			const path = `sprint/${numberId(sprint)}/issue`;
			const sent = await this.#writes.write("agile", path, "POST", body, touched);
			if (sent.kind === "ok") return null;
			return sent.kind === "refused" ? sent.trouble : new Failure("lost").trouble;
		} catch (error) {
			if (!(error instanceof Failure)) throw error;
			return error.trouble;
		}
	}
}

/** The description as a field that needs a value: the forms have their own place for it. */
const DESCRIPTION: JiraField = {
	id: "description",
	name: "Description",
	kind: "text",
	required: true,
	choices: null,
};

const refused = (why: "gone" | "refused", detail = "") =>
	({ kind: "refused", trouble: new Failure(why, detail).trouble }) as const;
