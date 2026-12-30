// The issues of a repository at Forgejo, Gitea or GitHub. It writes two things, each on a press: the comment with the
// ticket, and a new issue.
// https://docs.github.com/en/rest/issues/issues, https://docs.gitea.com/api/

import type { EpochMs } from "@earendil-works/pi-roam/v1";
import { keyOf, type TrackerSettings } from "./config.ts";
import { Failure } from "./failure.ts";
import { keysIn, type WholeIssue } from "./issue-text.ts";
import { ask, at, good, listAt, textAt } from "./request.ts";

/** How many issues one page has: Forgejo gives at most 50. */
const PAGE = 50;

/** The most pages that are read: 1,000 entries, with the pull requests that GitHub puts among them. */
const PAGES_MAX = 20;

/** The issues of one repository, `<host>/<owner>/<name>`. */
export class Tracker {
	readonly settings: TrackerSettings;
	readonly #path: string;

	constructor(settings: TrackerSettings, repository: string) {
		this.settings = settings;
		this.#path = repository.slice(repository.indexOf("/") + 1);
	}

	/** The open issues, or with `since` those that were closed from then on. */
	async issues(since: EpochMs | null): Promise<{ readonly issues: readonly WholeIssue[]; readonly cut: boolean }> {
		const wanted: Record<string, string> =
			since === null ? { state: "open" } : { state: "closed", since: new Date(since).toISOString() };
		const { issues, cut } = await this.#issues(wanted);
		// For a tracker `since` is the last change: an issue that was closed before and got a comment is among them.
		return { issues: issues.filter(({ closed }) => since === null || (closed !== null && closed >= since)), cut };
	}

	/** Whether the tracker says that only chosen people can read the repository. */
	async isPrivate(): Promise<boolean> {
		const row = await this.#ask("", {}, {});
		const isPrivate = at(row, "private");
		if (typeof isPrivate !== "boolean") throw new Failure("unreadable", "tracker");
		return isPrivate;
	}

	/** Makes an issue. After `lost`, `server` or `unreadable` it can be there. */
	async make(title: string, body: string): Promise<WholeIssue> {
		const [issue] = issueOf(await this.#ask("issues", {}, { method: "POST", body: { title, body } }));
		if (issue === undefined) throw new Failure("unreadable", "tracker");
		return issue;
	}

	/**
	 * The issue with `mark` in its text among all that changed since `since`. It reads the list and not the search, which
	 * can miss a new issue.
	 */
	async marked(mark: string, since: EpochMs): Promise<WholeIssue | undefined> {
		const { issues, cut } = await this.#issues({ state: "all", since: new Date(since).toISOString() });
		const found = issues.find(({ body }) => body.includes(mark));
		if (found === undefined && cut) throw new Failure("many");
		return found;
	}

	async #issues(wanted: Readonly<Record<string, string>>) {
		const issues: WholeIssue[] = [];
		const forgejo = this.settings.kind === "forgejo";
		for (let page = 1; page <= PAGES_MAX; page += 1) {
			const size: Record<string, string> = forgejo
				? { type: "issues", limit: String(PAGE) }
				: { per_page: String(PAGE) };
			const rows = await this.#list("issues", { ...wanted, ...size, page: String(page) });
			// GitHub lists pull requests as issues, and old releases of Gitea do too.
			issues.push(...rows.flatMap((row) => (at(row, "pull_request") == null ? issueOf(row) : [])));
			if (rows.length < PAGE) return { issues, cut: false };
		}
		return { issues, cut: true };
	}

	/** Issue `number`, open or not. */
	async issue(number: number): Promise<WholeIssue> {
		const row = await this.#ask(`issues/${number}`, {}, {});
		// A pull request has a number of the same row.
		if (at(row, "pull_request") != null) throw new Failure("gone", `#${number}`);
		const [issue] = issueOf(row);
		if (issue?.number !== number) throw new Failure("unreadable", "tracker");
		return issue;
	}

	/** Writes `text` below issue `number`, unless a comment has it already. */
	async comment(number: number, text: string): Promise<void> {
		for (let page = 1; page <= PAGES_MAX; page += 1) {
			const size: Record<string, string> =
				this.settings.kind === "forgejo" ? { limit: String(PAGE) } : { per_page: String(PAGE) };
			const rows = await this.#list(`issues/${number}/comments`, { ...size, page: String(page) });
			if (rows.some((row) => textAt(row, "body").trim() === text)) return;
			// Forgejo gives all comments of an issue at once, whatever page is asked.
			if (rows.length !== PAGE) break;
		}
		await this.#ask(`issues/${number}/comments`, {}, { method: "POST", body: { body: text } });
	}

	async #list(path: string, query: Readonly<Record<string, string>>) {
		const rows = listAt(await this.#ask(path, query, {}));
		if (rows === undefined) throw new Failure("unreadable", "tracker");
		return rows;
	}

	/** The value of a good answer to a question at `path` in the repository, `""` for the repository itself. */
	async #ask(
		path: string,
		query: Readonly<Record<string, string>>,
		{ method, body }: { method?: "POST"; body?: unknown },
	): Promise<unknown> {
		const { api, key, kind } = this.settings;
		const url = new URL(`${api.replace(/\/+$/, "")}/repos/${this.#path}${path === "" ? "" : `/${path}`}`);
		for (const [name, value] of Object.entries(query)) url.searchParams.set(name, value);
		const secret = key === undefined ? undefined : keyOf(key);
		// Without the key a private repository looks like one that is not there.
		if (key !== undefined && secret === undefined) throw new Failure("no-key", key.slice(1));
		const scheme = kind === "github" ? "Bearer" : "token";
		const headers: Record<string, string> = secret === undefined ? {} : { Authorization: `${scheme} ${secret}` };
		return good(await ask(url, { headers, ...(method === undefined ? {} : { method, body }) }), "tracker");
	}
}

function issueOf(row: unknown): readonly WholeIssue[] {
	const number = at(row, "number");
	const url = textAt(row, "html_url");
	const [title, body] = [textAt(row, "title"), textAt(row, "body")];
	if (typeof number !== "number" || !Number.isInteger(number) || number < 1 || !/^https?:\/\//.test(url)) return [];
	const labels = (listAt(row, "labels") ?? []).map((label) => textAt(label, "name")).filter((name) => name !== "");
	return [
		{
			number,
			...{ title, body },
			url,
			labels,
			at: timeAt(row, "created_at"),
			closed: textAt(row, "state") === "closed" ? timeAt(row, "closed_at") : null,
			keys: keysIn(`${title}\n${body}`),
		},
	];
}

/** The time at `name`, 0 for one that can't be read. */
function timeAt(row: unknown, name: string): EpochMs {
	const time = Date.parse(textAt(row, name));
	return (Number.isNaN(time) ? 0 : time) as EpochMs;
}
