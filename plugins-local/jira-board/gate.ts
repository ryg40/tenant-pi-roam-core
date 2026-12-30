// The one door for writes: nothing goes to Jira but through `write`, and that asks for each project that the request
// touches whether it is ticked, right before it goes out.

import { homeOf } from "./home.ts";
import { issuePath, numberId } from "./ids.ts";
import type { ApiKind, JiraCore, WriteAnswer } from "./jira-core.ts";
import { textAt } from "./request.ts";
import type { Gate } from "./source.ts";

/** How long the reads before a write may take. */
export const PRE_READ_MS = 30_000;

/** What a write touches. */
export type Touched = {
	/** Ids of projects: that of a new ticket, or of a ticket that was read right before with nothing between. */
	readonly projects?: readonly string[];
	/** Keys of tickets. Each one counts for the project where it is now. */
	readonly tickets?: readonly string[];
	/** Ids of sprints. Each one counts for the project of the board that made it. */
	readonly sprints?: readonly string[];
	/** The account that has to be the one that sends; `null`: any. */
	readonly account?: string | null;
};

/** Sends writes for ticked projects only. */
export class GatedWrites {
	readonly #core: JiraCore;
	readonly #account: (signal: AbortSignal) => Promise<string>;
	/** Whether the project with this id is ticked now. */
	readonly allows: Gate;

	constructor(core: JiraCore, allows: Gate, account: (signal: AbortSignal) => Promise<string>) {
		this.#core = core;
		this.allows = allows;
		this.#account = account;
	}

	/** Sends one write, or refuses it. Throws a `Failure` when a read before it fails: then nothing was sent. */
	async write(
		api: ApiKind,
		path: string,
		method: "POST" | "PUT",
		body: unknown,
		{ projects = [], tickets = [], sprints = [], account = null }: Touched,
	): Promise<WriteAnswer> {
		const signal = AbortSignal.timeout(PRE_READ_MS);
		const [now, ...read] = await Promise.all([
			account === null ? null : this.#account(signal),
			...tickets.map((key) => this.#projectOfTicket(key, signal)),
			...sprints.map((id) => this.#projectOfSprint(id, signal)),
		]);
		if (now !== account) return { kind: "refused", trouble: { why: "other-account", detail: "" } };
		const touched = new Set([...projects, ...read]);
		return this.#core.write(api, path, method, body, async () => {
			for (const project of touched) if (!project || !(await this.allows(project))) return false;
			return true;
		});
	}

	async #projectOfTicket(key: string, signal: AbortSignal): Promise<string> {
		const answer = await this.#core.read("rest", issuePath(key), signal, { fields: "project" });
		return textAt(this.#core.good(answer), "fields", "project", "id");
	}

	async #projectOfSprint(id: string, signal: AbortSignal): Promise<string> {
		const sprint = this.#core.good(await this.#core.read("agile", `sprint/${numberId(id)}`, signal));
		const path = `board/${numberId(textAt(sprint, "originBoardId"))}`;
		const board = this.#core.good(await this.#core.read("agile", path, signal));
		return (await homeOf(this.#core, board, signal))?.id ?? "";
	}
}

/** The refusal for a project without a tick. */
export const NOT_TICKED = { kind: "refused", trouble: { why: "not-ticked", detail: "" } } as const;
