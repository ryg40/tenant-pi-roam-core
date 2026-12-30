// Finds tickets: by key, by words, by the ids of their web links, and by the draft that they were made from.

import type { EpochMs } from "@earendil-works/pi-roam/v1";
import type { FoundTicket, MadeTicket } from "./contract.server.ts";
import { Failure } from "./failure.ts";
import { issuePath, numberId } from "./ids.ts";
import { statusOf, ticketTypeOf } from "./jira-board-parse.ts";
import { type JiraCore, rowsOf } from "./jira-core.ts";
import { wordsJql } from "./jql.ts";
import { quoted, searchPage } from "./pages.ts";
import { at, textAt } from "./request.ts";
import type { LostDraft, SeenTicket } from "./source.ts";

const FIELDS = ["summary", "status", "issuetype", "priority", "project"];

/** The most keys that Cloud takes in one read of tickets. */
const KEYS_MAX = 100;

/** The most tickets that a search by words gives. */
const FOUND_MAX = 20;

/** The rows of a page and the most pages of the other searches: 1,000 tickets. */
const PAGE = 50;
const PAGES_MAX = 20;

/** A search can miss a new ticket for minutes: before this time after the last try, "there is none" proves nothing. */
const LATE_MS = 10 * 60_000;

/** A key alone, or the address of a ticket. */
const TYPED_KEY = /(?:^|\/browse\/|selectedIssue=)([A-Za-z][A-Za-z0-9_]*-[1-9][0-9]*)(?:$|[?#/&])/;

/** Finds tickets over a shared `JiraCore`, in all projects: each answer has the id of the project for the gate. */
export class JiraFind {
	readonly #core: JiraCore;
	readonly #account: (signal: AbortSignal) => Promise<string>;

	constructor(core: JiraCore, account: (signal: AbortSignal) => Promise<string>) {
		this.#core = core;
		this.#account = account;
	}

	/** The tickets by their keys, one place for each key; `undefined`: Jira does not show it. Never by a search. */
	async tickets(keys: readonly string[], signal: AbortSignal): Promise<readonly (SeenTicket | undefined)[]> {
		if (!this.#core.isCloud) return Promise.all(keys.map((key) => this.#ticket(key, signal)));
		const found = new Map<string, SeenTicket>();
		for (let from = 0; from < keys.length; from += KEYS_MAX) {
			const body = { issueIdsOrKeys: keys.slice(from, from + KEYS_MAX), fields: FIELDS };
			const value = this.#core.good(await this.#core.read("rest", "issue/bulkfetch", signal, {}, body));
			for (const row of rowsOf(value, "issues")) {
				const seen = this.#seenOf(row);
				found.set(seen.ticket.key, seen);
			}
		}
		// A ticket that moved comes under its new key, and the answer does not say for which one: each missing key is asked alone.
		return Promise.all(keys.map((key) => found.get(key) ?? this.#ticket(key, signal)));
	}

	/** At most 20 tickets of `projects`, the newest change first. A key or the address of a ticket finds that one. */
	async search(
		{
			text,
			match,
			projects,
		}: { readonly text: string; readonly match: "all" | "any"; readonly projects: readonly string[] },
		signal: AbortSignal,
	): Promise<readonly SeenTicket[]> {
		if (projects.length === 0) return [];
		const key = TYPED_KEY.exec(text.trim())?.[1]?.toUpperCase();
		if (key !== undefined) {
			const seen = await this.#ticket(key, signal);
			if (seen !== undefined && projects.includes(seen.project)) return [seen];
			// The words of an address say nothing. A text like "UTF-8" only looks like a key.
			if (key !== text.trim().toUpperCase()) return [];
		}
		const words = wordsJql(match === "all" ? "text" : "summary", text, match);
		if (words === undefined) return [];
		const jql = `project in (${projects.map(numberId).join(", ")}) AND ${words} ORDER BY updated DESC`;
		const { rows } = await searchPage(this.#core, { jql, fields: FIELDS, max: FOUND_MAX }, signal);
		return rows.map((row) => this.#seenOf(row));
	}

	/** Which of the web links (at most 100) is at which ticket. */
	async linked(
		links: readonly string[],
		signal: AbortSignal,
	): Promise<readonly { readonly link: string; readonly seen: SeenTicket }[]> {
		if (links.length === 0) return [];
		const by = this.#core.isCloud ? "workItemsWithRemoteLinksByGlobalId" : "issuesWithRemoteLinksByGlobalId";
		const jql = `issue in ${by}(${links.map(quoted).join(", ")}) ORDER BY created ASC`;
		const tickets: SeenTicket[] = [];
		for (let from: string | undefined, page = 0; from !== ""; page += 1) {
			if (page === PAGES_MAX) throw new Failure("unreadable", "Jira");
			const search = { jql, fields: FIELDS, max: PAGE, ...(from === undefined ? {} : { from }) };
			const { rows, next } = await searchPage(this.#core, search, signal);
			tickets.push(...rows.map((row) => this.#seenOf(row)));
			from = next;
		}
		const wanted = new Set(links);
		const pairs = await Promise.all(
			tickets.map(async (seen) => {
				// The search does not say which link it found.
				const answer = await this.#core.read("rest", `${issuePath(seen.ticket.key)}/remotelink`, signal);
				return rowsOf(this.#core.good(answer))
					.map((row) => textAt(row, "globalId"))
					.filter((link) => wanted.has(link))
					.map((link) => ({ link, seen }));
			}),
		);
		return pairs.flat();
	}

	/**
	 * Looks for the ticket of a draft among those that this account made since then, in any project: somebody can have moved
	 * it. A search by the property itself finds nothing: Jira indexes only the properties that an installed app declares.
	 */
	async made({ property, id, account, since, lost }: LostDraft, signal: AbortSignal): Promise<MadeTicket> {
		const began = Date.now();
		const minutes = Math.max(0, Math.ceil((began - since) / 60_000)) + 5;
		const jql = `creator = currentUser() AND created >= "-${minutes}m" ORDER BY created ASC`;
		let from: string | undefined;
		for (let page = 0; from !== ""; page += 1) {
			if (page === PAGES_MAX) return { kind: "unsure" };
			const search = { jql, fields: ["summary"], max: PAGE, properties: [property] };
			const { rows, next } = await searchPage(this.#core, from === undefined ? search : { ...search, from }, signal);
			for (const row of rows) {
				const key = textAt(row, "key");
				const value =
					at(row, "properties") === undefined
						? await this.#property(key, property, signal)
						: at(row, "properties", property);
				if (textAt(value, "draft") === id) return { kind: "found", key, href: hrefOf(this.#core, key) };
			}
			from = next;
		}
		// Tickets of another account were not looked at.
		if (account !== (await this.#account(signal))) return { kind: "unsure" };
		const until = lost + LATE_MS;
		return began < until ? { kind: "early", until: until as EpochMs } : { kind: "none" };
	}

	/** The property of one ticket, for a search that gives none, as that of Data Center. */
	async #property(key: string, property: string, signal: AbortSignal): Promise<unknown> {
		const path = `${issuePath(key)}/properties/${encodeURIComponent(property)}`;
		const answer = await this.#core.read("rest", path, signal);
		return answer.status === 404 ? undefined : at(this.#core.good(answer), "value");
	}

	async #ticket(key: string, signal: AbortSignal): Promise<SeenTicket | undefined> {
		const answer = await this.#core.read("rest", issuePath(key), signal, { fields: FIELDS.join(",") });
		return answer.status === 404 ? undefined : this.#seenOf(this.#core.good(answer));
	}

	#seenOf(row: unknown): SeenTicket {
		const key = textAt(row, "key");
		const fields = at(row, "fields");
		const ticket: FoundTicket = {
			key,
			href: hrefOf(this.#core, key),
			title: textAt(fields, "summary"),
			type: ticketTypeOf(at(fields, "issuetype")),
			status: statusOf(at(fields, "status"), new Map()),
			priority: textAt(fields, "priority", "name"),
		};
		return { project: textAt(fields, "project", "id"), ticket };
	}
}

/** The page of the ticket `key` in Jira. */
export const hrefOf = ({ site }: JiraCore, key: string) => `${site}/browse/${encodeURIComponent(key)}`;
