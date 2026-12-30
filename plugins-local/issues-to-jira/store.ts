// Where the pairs and the drafts are. This file alone decides how the state of a draft changes, so that no order of
// presses, looks, restarts and late answers makes a second ticket. It checks no caller: `server.ts` admits them.
//
// | From                  | To        | Method         | Only when                                                      |
// | --------------------- | --------- | -------------- | -------------------------------------------------------------- |
// | open                  | writing   | write          | the version is the one that the page showed                    |
// | writing               | open      | written        | the attempt is the same                                        |
// | open                  | sending   | begin          | the same version; the issue has no ticket, and no other draft  |
// |                       |           |                | of it is sending or has a lost answer. For the story of a      |
// |                       |           |                | workstream: the same for it and for each of its issues.       |
// |                       |           |                | Its own: `submit.ts`    |
// |                       |           |                | asks first: the site and the account are those of `tried`, and |
// |                       |           |                | a new look finds no ticket                                     |
// | sending, unknown      | unknown   | lost           | the attempt is the same; the wait begins anew, `tried` keeps   |
// |                       |           |                | the first lost attempt, and the version rises, which ends a    |
// |                       |           |                | submit that began before                                       |
// | sending, unknown      | open      | refused        | the attempt is the same: Jira said that it made none           |
// | unknown               | open      | absent         | the attempt and the account are the same, and the look began   |
// |                       |           |                | `SETTLE_MS` or more after the loss                             |
// | open, writing,        | done      | made           | always: a ticket that is there is a fact, whoever found it     |
// | unknown               |           |                |                                                                |
// | sending               | done      | made           | the attempt is the same; the one that is out ends by itself    |
// | sending               | unknown   | recover        | the server that sent it is gone; the wait begins then          |
// | writing               | open      | recover        | the server that asked the agent is gone                        |
// | open, unknown, done   | (removed) | drop           | the same version, by a person                                  |
//
// Every other call changes nothing. No call clears `tried`, an edit neither.
//
// A story has one ticket for several issues: their pairs and the row of the workstream go in with one write.
//
// The other way, an issue made from a ticket, has its own table `tries`. An id is there before it goes out, and stays for
// a day after its end, so that the same press can't go out twice.
//
// | From             | To        | Method      | Only when                                                              |
// | ---------------- | --------- | ----------- | ---------------------------------------------------------------------- |
// | (none)           | sending   | tryIssue    | the id is new, and no other press for the ticket is out or lost.       |
// |                  |           |             | `to-issue.ts` asks first for one under an older key of the ticket      |
// | sending          | unknown   | tryLost     | always; `recover` does the same for a server that is gone              |
// | sending, unknown | ended     | tryMade     | always: the pair goes in with the same write                           |
// | sending, unknown | ended     | tryNone     | the tracker refused it, or a look that began `SETTLE_MS` after the     |
// |                  |           |             | loss found none                                                        |

import {
	arr,
	bool,
	EpochMs,
	evolveTable,
	type FacetHost,
	int,
	json,
	method,
	nullable,
	obj,
	opt,
	type PiRoamPrincipal,
	queries,
	query,
	type Static,
	str,
	type Tx,
} from "@earendil-works/pi-roam/v1";
import { refusal } from "./failure.ts";
import { DraftsV1, stateOfV1 } from "./old-drafts.ts";
import {
	Attempt,
	DRAFTS_MAX,
	Draft,
	DraftField,
	DraftId,
	DraftState,
	DraftWork,
	isFor,
	issuesOf,
	isUnsettled,
	Link,
	Note,
	SETTLE_MS,
	Story,
	Try,
	TryState,
} from "./own.ts";
import { jiraPlugin } from "./plugin.ts";

const Seen = obj({ id: DraftId, version: int() });

/** The pairs that a ticket brings, and for the story of a workstream its row. */
const Pairs = obj({ links: arr(Link), story: nullable(Story) });

/** The pairs that a ticket brings, and for the story of a workstream its row. */
export type Pairs = Static<typeof Pairs>;

/** The store, once per server. */
export const Store = jiraPlugin.local("store", {
	version: 1,
	params: {},
	members: {
		links: queries(Link, { all: obj({}) }),
		drafts: queries(Draft, { all: obj({}) }),
		stories: queries(Story, { all: obj({}) }),
		tries: queries(Try, { all: obj({}) }),
		/** Stores all of them, or none: refused when an issue or the workstream has another ticket. */
		pair: method(Pairs),
		link: method(obj({ issue: str() }), nullable(Link)),
		unpair: method(obj({ issue: str(), ticket: str() })),
		story: method(obj({ workstream: str(), site: str() }), nullable(Story)),
		unstory: method(Story),
		add: method(obj({ drafts: arr(Draft) })),
		draft: method(obj({ id: DraftId }), Draft),
		/** Puts `field` in the place of the row of the same field, or behind the others. */
		edit: method(obj({ id: DraftId, version: int(), field: DraftField })),
		retarget: method(
			obj({
				id: DraftId,
				version: int(),
				project: str(),
				type: str(),
				sprint: str(),
				template: str(),
				fields: arr(DraftField),
				/** Left out: they stay. */
				work: opt(DraftWork),
			}),
		),
		drop: method(Seen),
		/** Says what kept an open draft from being sent. */
		note: method(obj({ id: DraftId, version: int(), note: Note })),
		/** Gives an open draft to an agent, and answers it. */
		write: method(obj({ id: DraftId, version: int(), attempt: str() }), Draft),
		/** Gives the draft the texts of the agent, and opens it. `texts` is empty when there are none, and `note` says why. */
		written: method(
			obj({
				id: DraftId,
				attempt: str(),
				texts: arr(obj({ field: str(), text: str() })),
				note: nullable(Note),
			}),
		),
		/** Lets one call send an open draft. Refused when it can't go now. */
		begin: method(obj({ id: DraftId, version: int(), attempt: Attempt })),
		/** Nobody knows what became of the attempt. */
		lost: method(obj({ id: DraftId, attempt: str(), note: Note })),
		/** Jira made no ticket by the attempt. */
		refused: method(obj({ id: DraftId, attempt: str(), note: Note })),
		/** The ticket of the draft is there. */
		made: method(obj({ id: DraftId, attempt: str(), ticket: str(), url: str(), pairs: Pairs })),
		/** `account` found no ticket in a look that began at `asked`. Refused when that proves nothing. */
		absent: method(obj({ id: DraftId, attempt: str(), account: str(), asked: EpochMs })),
		/** Lets one press for an issue go out. Refused when it can't now. */
		tryIssue: method(Try),
		tried: method(obj({ id: DraftId }), nullable(Try)),
		tryLost: method(obj({ id: DraftId })),
		/** The issue is there. */
		tryMade: method(obj({ id: DraftId, pair: Link })),
		/** `asked`: when the look began that found no issue; `null`: the tracker made none. */
		tryNone: method(obj({ id: DraftId, asked: nullable(EpochMs) })),
		/** Ends what a stopped server left behind, but for the drafts and presses in `running`. */
		recover: method(obj({ running: arr(DraftId) })),
	},
});

const Links = jiraPlugin.table("links", {
	version: 1,
	columns: {
		issue: str(),
		repository: str(),
		number: int(),
		title: str(),
		ticket: str(),
		url: str(),
		summary: str(),
		by: str(),
		at: EpochMs,
		made: bool(),
	},
	key: ["issue"],
	indexes: {},
});

const Stories = jiraPlugin.table("works", {
	version: 1,
	columns: { workstream: str(), site: str(), ticket: str() },
	key: ["workstream", "site"],
	indexes: {},
});

const Tries = jiraPlugin.table("tries", {
	version: 1,
	columns: {
		id: str<DraftId>(),
		site: str(),
		ticket: str(),
		summary: str(),
		repository: str(),
		by: str(),
		at: EpochMs,
		state: json(TryState, { version: 1 }),
	},
	key: ["id"],
	indexes: {},
});

/** How long an ended press is kept: a call that comes twice comes soon. */
const ENDED_MS = 24 * 60 * 60_000;

/** The most presses that one call reads: more than a person makes in a day. */
export const TRIES_MAX = 1_000;

/** `version: 2`: a value can have its id, a draft can name a sprint, and there are other reasons. */
const DraftsV2 = evolveTable(DraftsV1, (table) =>
	table
		.add("sprint", str({ default: "" }))
		// The rows of before have no ids, and are good as they are.
		.json("fields", json(arr(DraftField), { version: 2, migrate: (old) => old as Static<typeof DraftField>[] }))
		.json("state", json(DraftState, { version: 2, migrate: stateOfV1 })),
);

/** `version: 3`: a draft can be the story of a workstream. */
const Drafts = evolveTable(DraftsV2, (table) => table.add("work", opt(json(DraftWork, { version: 1 }))));

/** Serves `Store` on `host`. */
export function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(Store, (_params, self) => {
		const links = self.table(Links);
		const drafts = self.table(Drafts);
		const stories = self.table(Stories);
		const tries = self.table(Tries);
		const allTries = async (tx: Tx) =>
			(
				await tx.page(
					tries,
					query(Tries).orderBy((row) => row.id),
					TRIES_MAX,
				)
			).items;
		/** Ends a press that has no end yet. */
		const endTry = async (tx: Tx, id: DraftId, issue: string) => {
			const one = await tx.get(tries, { id });
			if (one !== undefined && one.state.kind !== "ended")
				tx.update(tries, { id }, { state: { kind: "ended", issue } });
		};
		const draftIn = async (tx: Tx, id: DraftId): Promise<Draft> => {
			const row = await tx.get(drafts, { id });
			if (row === undefined) throw refusal("gone");
			return row;
		};
		/** The draft as the page showed it, which nothing works on now. */
		const openIn = async (tx: Tx, { id, version }: { readonly id: DraftId; readonly version: number }) => {
			const draft = await draftIn(tx, id);
			if (draft.state.kind !== "open") throw refusal("not-now");
			if (draft.version !== version) throw refusal("changed");
			return draft;
		};
		/** The draft whose attempt `attempt` has no end yet. */
		const attemptIn = async (tx: Tx, id: DraftId, attempt: string) => {
			const draft = await tx.get(drafts, { id });
			if (draft?.state.kind !== "sending" && draft?.state.kind !== "unknown") return undefined;
			return draft.state.attempt.id === attempt ? { ...draft, state: draft.state } : undefined;
		};
		return {
			links: self.queries(
				links,
				{
					map: (row) => row,
					reads: ["issue", "repository", "number", "title", "ticket", "url", "summary", "by", "at", "made"],
				},
				{ all: (_args: Record<never, never>) => query(Links).orderBy((row) => row.issue) },
			),
			drafts: self.queries(
				drafts,
				{
					map: (row) => row,
					reads: [
						"id",
						"repository",
						"issue",
						"work",
						"template",
						"project",
						"type",
						"sprint",
						"version",
						"fields",
						"state",
						"tried",
						"by",
						"at",
					],
				},
				{ all: (_args: Record<never, never>) => query(Drafts).orderBy((row) => row.id) },
			),
			stories: self.queries(
				stories,
				{ map: (row) => row, reads: ["workstream", "site", "ticket"] },
				{ all: (_args: Record<never, never>) => query(Stories).orderBy((row) => row.workstream) },
			),
			tries: self.queries(
				tries,
				{ map: (row) => row, reads: ["id", "site", "ticket", "summary", "repository", "by", "at", "state"] },
				{ all: (_args: Record<never, never>) => query(Tries).orderBy((row) => row.id) },
			),
			pair: ({ links: its, story }, ctx) =>
				self.tx(async (tx) => {
					for (const link of its) {
						const now = await tx.get(links, { issue: link.issue });
						if (now !== undefined && now.ticket !== link.ticket) throw refusal("linked", now.ticket);
						tx.put(links, link);
					}
					if (story === null) return null;
					const { workstream, site } = story;
					const now = await tx.get(stories, { workstream, site });
					if (now !== undefined && now.ticket !== story.ticket) throw refusal("linked", now.ticket);
					tx.put(stories, story);
					return null;
				}, ctx),
			link: ({ issue }, ctx) => self.tx(async (tx) => (await tx.get(links, { issue })) ?? null, ctx),
			unpair: ({ issue, ticket }, ctx) =>
				self.tx(async (tx) => {
					const now = await tx.get(links, { issue });
					if (now === undefined) return null;
					if (now.ticket !== ticket) throw refusal("changed");
					tx.delete(links, { issue });
					return null;
				}, ctx),
			story: (key, ctx) => self.tx(async (tx) => (await tx.get(stories, key)) ?? null, ctx),
			unstory: ({ workstream, site, ticket }, ctx) =>
				self.tx(async (tx) => {
					const now = await tx.get(stories, { workstream, site });
					if (now === undefined) return null;
					if (now.ticket !== ticket) throw refusal("changed");
					tx.delete(stories, { workstream, site });
					return null;
				}, ctx),
			add: ({ drafts: more }, ctx) =>
				self.tx(async (tx) => {
					const { items } = await tx.page(
						drafts,
						query(Drafts).orderBy((row) => row.id),
						DRAFTS_MAX,
					);
					const known = new Set(items.map(({ id }) => id));
					const missing = more.filter(({ id }) => !known.has(id));
					const over = Math.max(0, items.length + missing.length - DRAFTS_MAX);
					// A finished draft has its pair: the oldest ones make room.
					const finished = items.filter(({ state }) => state.kind === "done").sort((a, b) => a.at - b.at);
					if (over > finished.length) throw refusal("full");
					for (const { id } of finished.slice(0, over)) tx.delete(drafts, { id });
					for (const draft of missing) tx.put(drafts, draft);
					return null;
				}, ctx),
			draft: ({ id }, ctx) => self.tx((tx) => draftIn(tx, id), ctx),
			edit: ({ id, version, field }, ctx) =>
				self.tx(async (tx) => {
					const { fields } = await openIn(tx, { id, version });
					const at = fields.findIndex((one) => one.field === field.field);
					const next = at === -1 ? [...fields, field] : fields.with(at, { ...field, write: fields[at]!.write });
					const state = { kind: "open", note: null } as const;
					tx.update(drafts, { id }, { version: version + 1, fields: next, state });
					return null;
				}, ctx),
			retarget: ({ id, version, ...target }, ctx) =>
				self.tx(async (tx) => {
					await openIn(tx, { id, version });
					tx.update(drafts, { id }, { ...target, version: version + 1, state: { kind: "open", note: null } });
					return null;
				}, ctx),
			drop: ({ id, version }, ctx) =>
				self.tx(async (tx) => {
					const draft = await tx.get(drafts, { id });
					if (draft === undefined) return null;
					if (draft.state.kind === "sending" || draft.state.kind === "writing") throw refusal("not-now");
					if (draft.version !== version) throw refusal("changed");
					tx.delete(drafts, { id });
					return null;
				}, ctx),
			note: ({ id, version, note }, ctx) =>
				self.tx(async (tx) => {
					const draft = await tx.get(drafts, { id });
					if (draft?.state.kind === "open" && draft.version === version)
						tx.update(drafts, { id }, { state: { kind: "open", note } });
					return null;
				}, ctx),
			write: ({ id, version, attempt }, ctx) =>
				self.tx(async (tx) => {
					const draft = await openIn(tx, { id, version });
					const state = { kind: "writing", attempt } as const;
					tx.update(drafts, { id }, { state });
					return { ...draft, state };
				}, ctx),
			written: ({ id, attempt, texts, note }, ctx) =>
				self.tx(async (tx) => {
					const draft = await tx.get(drafts, { id });
					if (draft?.state.kind !== "writing" || draft.state.attempt !== attempt) return null;
					const written = new Map(texts.map(({ field, text }) => [field, text]));
					const fields = draft.fields.map((one) => {
						const text = written.get(one.field);
						// Only a field that asks for words gets them, whatever came.
						return one.write === "" || text === undefined ? one : { ...one, values: [text] };
					});
					const version = draft.version + (texts.length > 0 ? 1 : 0);
					tx.update(drafts, { id }, { version, fields, state: { kind: "open", note } });
					return null;
				}, ctx),
			begin: ({ id, version, attempt }, ctx) =>
				self.tx(async (tx) => {
					const draft = await openIn(tx, { id, version });
					const urls = issuesOf(draft).map(({ url }) => url);
					for (const issue of urls) {
						const pair = await tx.get(links, { issue });
						if (pair !== undefined) throw refusal("linked", pair.ticket);
					}
					const work = draft.work?.id;
					const { site } = attempt;
					const story = work === undefined ? undefined : await tx.get(stories, { workstream: work, site });
					if (story !== undefined) throw refusal("linked", story.ticket);
					// Two drafts of one issue go one after the other: the second one sees the pair of the first.
					const { items } = await tx.page(
						drafts,
						query(Drafts).orderBy((row) => row.id),
						DRAFTS_MAX,
					);
					const isOut = (one: Draft) =>
						one.id !== id && isFor(one, work, urls) && (one.state.kind === "sending" || isUnsettled(one));
					if (items.some(isOut)) throw refusal("not-now");
					tx.update(drafts, { id }, { state: { kind: "sending", attempt } });
					return null;
				}, ctx),
			lost: ({ id, attempt, note }, ctx) =>
				self.tx(async (tx) => {
					const draft = await attemptIn(tx, id, attempt);
					if (draft !== undefined) tx.update(drafts, { id }, unknownOf(draft, draft.state.attempt, note));
					return null;
				}, ctx),
			refused: ({ id, attempt, note }, ctx) =>
				self.tx(async (tx) => {
					if ((await attemptIn(tx, id, attempt)) !== undefined)
						tx.update(drafts, { id }, { state: { kind: "open", note } });
					return null;
				}, ctx),
			made: ({ id, attempt, ticket, url, pairs: { links: its, story } }, ctx) =>
				self.tx(async (tx) => {
					// A person can have linked the issue to another ticket meanwhile: that pair stays.
					for (const link of its)
						if ((await tx.get(links, { issue: link.issue })) === undefined) tx.put(links, link);
					if (story !== null) {
						const { workstream, site } = story;
						if ((await tx.get(stories, { workstream, site })) === undefined) tx.put(stories, story);
					}
					const state = (await tx.get(drafts, { id }))?.state;
					if (state === undefined || state.kind === "done") return null;
					if (state.kind === "sending" && state.attempt.id !== attempt) return null;
					tx.update(drafts, { id }, { state: { kind: "done", key: ticket, url } });
					return null;
				}, ctx),
			absent: ({ id, attempt, account, asked }, ctx) =>
				self.tx(async (tx) => {
					const state = (await attemptIn(tx, id, attempt))?.state;
					if (state?.kind !== "unknown") return null;
					if (state.attempt.account !== account) throw refusal("other-account");
					const until = state.lost + SETTLE_MS;
					if (asked < until) throw refusal("early", String(until));
					tx.update(drafts, { id }, { state: { kind: "open", note: { why: "absent", detail: "" } } });
					return null;
				}, ctx),
			tryIssue: (one, ctx) =>
				self.tx(async (tx) => {
					const all = await allTries(tx);
					if (all.some(({ id }) => id === one.id)) throw refusal("not-now");
					const isIts = ({ site, ticket }: Try) => site === one.site && ticket === one.ticket;
					if (all.some((other) => isIts(other) && other.state.kind !== "ended")) throw refusal("issue-out");
					for (const { id, at, state } of all)
						if (state.kind === "ended" && at < one.at - ENDED_MS) tx.delete(tries, { id });
					tx.put(tries, one);
					return null;
				}, ctx),
			tried: ({ id }, ctx) => self.tx(async (tx) => (await tx.get(tries, { id })) ?? null, ctx),
			tryLost: ({ id }, ctx) =>
				self.tx(async (tx) => {
					if ((await tx.get(tries, { id }))?.state.kind === "sending")
						tx.update(tries, { id }, { state: lostNow() });
					return null;
				}, ctx),
			tryMade: ({ id, pair }, ctx) =>
				self.tx(async (tx) => {
					// A person can have linked the issue meanwhile: that pair stays.
					if ((await tx.get(links, { issue: pair.issue })) === undefined) tx.put(links, pair);
					await endTry(tx, id, pair.issue);
					return null;
				}, ctx),
			tryNone: ({ id, asked }, ctx) =>
				self.tx(async (tx) => {
					const state = (await tx.get(tries, { id }))?.state;
					if (asked !== null && state?.kind === "unknown" && asked < state.lost + SETTLE_MS)
						throw refusal("not-now");
					await endTry(tx, id, "");
					return null;
				}, ctx),
			recover: ({ running }, ctx) =>
				self.tx(async (tx) => {
					for (const { id, state } of await allTries(tx))
						if (state.kind === "sending" && !running.includes(id)) tx.update(tries, { id }, { state: lostNow() });
					const { items } = await tx.page(
						drafts,
						query(Drafts).orderBy((row) => row.id),
						DRAFTS_MAX,
					);
					for (const draft of items) {
						const { id, state } = draft;
						if (running.includes(id)) continue;
						const note = { why: "stopped", detail: "" } as const;
						if (state.kind === "sending") tx.update(drafts, { id }, unknownOf(draft, state.attempt, note));
						if (state.kind === "writing") tx.update(drafts, { id }, { state: { kind: "open", note } });
					}
					return null;
				}, ctx),
		};
	});
}

const lostNow = () => ({ kind: "unknown", lost: Date.now() as EpochMs }) as const;

/** What changes in a draft when the answer to `attempt` is lost, from now on. */
const unknownOf = ({ tried, version }: Draft, attempt: Attempt, note: Note) =>
	({
		tried: tried ?? attempt,
		// A submit that read the draft before this knows nothing of the lost answer.
		version: version + 1,
		state: { kind: "unknown", attempt, lost: Date.now() as EpochMs, note },
	}) as const;
