// A stand-in for the plugin "Jira board": its contract `Jira`, with one ticked project, in the process of the test. The
// real plugin has its own tests; here only what this plugin asks of it counts, and what it does with each answer.

import { constant, defineFacet, type EpochMs, type FacetHost, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import {
	type Created,
	type Finished,
	type FormField,
	type FoundTicket,
	Jira,
	type NewTicket,
	type Trouble,
} from "../jira-board.ts";
import { SETTLE_MS } from "../own.ts";

/** The address of the stand-in's Jira. */
export const SITE = "https://jira.example.com";

/** What a call for a new ticket does: `lose` makes it and `drop` does not, and nobody hears which. */
type React = "make" | "lose" | "drop" | Trouble;

type Made = {
	readonly key: string;
	readonly account: string;
	readonly order: NewTicket;
	readonly links: Map<string, string>;
	/** From when a search finds it. */
	readonly shown: number;
	done: boolean;
};

const STORY = { id: "10001", name: "Story", mark: "story" } as const;
const TASK = { id: "10003", name: "Task", mark: "task" } as const;
const TO_DO = { id: "1", name: "To Do", stage: "new" } as const;
const DONE = { id: "3", name: "Done", stage: "done" } as const;

/** The text of a story in the settings. */
export const STORY_TEXT = "## What changes\n[one sentence]";

const field = (id: string, name: string, more: Partial<FormField> = {}): FormField => ({
	...{ id, name, kind: "line", required: false, choices: null, shown: true, value: null },
	...more,
});

const PRIORITY = field("priority", "Priority", {
	kind: "choice",
	choices: [
		{ id: "2", name: "High" },
		{ id: "3", name: "Medium" },
	],
	value: { kind: "picked", picked: [{ id: "3", name: "Medium" }] },
});

const LABELS = field("labels", "Labels", { kind: "words" });

/** Makes the stand-in. `facet` serves it. */
export function standInBoard() {
	const made: Made[] = [];
	/** The keys that tickets had before they moved, with the ones that they have now. */
	const moved = new Map<string, string>();
	const at = (key: string) => made.find((one) => one.key === (moved.get(key) ?? key));
	const orders: NewTicket[] = [];
	const now = {
		react: "make" as React,
		account: "Mo",
		delay: 0,
		before: async (_call: string) => {},
		/** What a move comes to; `undefined`: the ticket goes to "done". */
		finish: undefined as Finished | undefined,
	};
	const found = ({ key, order, done }: Made): FoundTicket => ({
		...{ key, href: `${SITE}/browse/${key}`, title: order.title, priority: "" },
		type: order.type === STORY.id ? STORY : TASK,
		status: done ? DONE : TO_DO,
	});
	const add = (order: NewTicket): Made => {
		const one = {
			...{ key: `DEMO-${made.length + 1}`, account: now.account, order, done: false },
			links: new Map<string, string>(),
			shown: Date.now() + now.delay,
		};
		made.push(one);
		return one;
	};
	const create = (order: NewTicket): Created => {
		orders.push(order);
		const { react } = now;
		if (typeof react === "object") return { kind: "refused", trouble: react };
		if (react === "drop") return { kind: "unknown" };
		const { key } = add(order);
		return react === "lose"
			? { kind: "unknown" }
			: { kind: "done", key, href: `${SITE}/browse/${key}`, sprint: null };
	};
	const facet = defineFacet((host: FacetHost<PiRoamPrincipal>) =>
		host.serve(Jira, () => ({
			setup: constant({ kind: "ready", way: "cloud", site: SITE } as const),
			projects: async () => ({
				kind: "projects",
				projects: [{ site: SITE, id: "10000", key: "DEMO", name: "Demo", types: [STORY, TASK] }],
			}),
			form: async ({ type }) => {
				await now.before("form");
				const isStory = type === STORY.id;
				const form = {
					type: isStory ? STORY : TASK,
					template: { required: false, hint: "", text: isStory ? STORY_TEXT : "" },
					epic: null,
					fields: isStory ? [PRIORITY, LABELS] : [],
				};
				return { kind: "form", form };
			},
			people: async () => ({ kind: "people", people: [] }),
			epics: async () => ({ kind: "epics", epics: [] }),
			sprints: async () => ({ kind: "sprints", sprints: [] }),
			tickets: async ({ keys }) => ({
				kind: "tickets",
				tickets: keys.map((asked) => {
					const one = at(asked);
					return one === undefined ? { kind: "gone", asked } : { kind: "ticket", asked, ticket: found(one) };
				}),
			}),
			text: async ({ key }) => {
				const one = at(key);
				if (one === undefined) return { kind: "failed", trouble: { why: "gone", detail: "" } };
				const { title, description } = one.order;
				return { kind: "text", key: one.key, title, description, labels: [], pictures: 1, comments: 3 };
			},
			search: async () => ({ kind: "tickets", tickets: made.map(found) }),
			linked: async ({ links }) => ({
				kind: "pairs",
				pairs: links.flatMap((link) =>
					made.filter(({ links }) => links.has(link)).map((one) => ({ link, ticket: found(one) })),
				),
			}),
			account: async (site) =>
				site === SITE
					? { kind: "account", account: now.account }
					: { kind: "failed", trouble: { why: "other-site", detail: SITE } },
			made: async ({ draft: { id, property }, account, lost }) => {
				const asked = Date.now();
				const isIt = ({ draft }: NewTicket) => draft.id === id && draft.property === property;
				const one = made.find(({ order, shown }) => isIt(order) && shown <= asked);
				await now.before("made");
				if (one !== undefined) return { kind: "found", key: one.key, href: `${SITE}/browse/${one.key}` };
				if (account !== now.account) return { kind: "unsure" };
				const until = (lost + SETTLE_MS) as EpochMs;
				return asked < until ? { kind: "early", until } : { kind: "none" };
			},
			create: async (order) => {
				await now.before("create");
				return create(order);
			},
			finish: async ({ key }) => {
				if (now.finish !== undefined) return now.finish;
				const one = at(key);
				if (one !== undefined) one.done = true;
				return { kind: "done", status: DONE };
			},
			link: async ({ key, id, url }) => {
				at(key)?.links.set(id, url);
				return { kind: "done" };
			},
			seen: async () => null,
		})),
	);
	/** Gives a ticket another key, as a move to another project does. */
	const move = (from: string, to: string) => {
		const index = made.findIndex(({ key }) => key === from);
		made[index] = { ...made[index]!, key: to };
		moved.set(from, to);
	};
	/** Forgets all tickets, and answers as at first. */
	const reset = () => {
		made.length = 0;
		orders.length = 0;
		moved.clear();
		Object.assign(now, { react: "make", account: "Mo", delay: 0, before: async () => {}, finish: undefined });
	};
	return { facet, made, orders, now, add, move, reset };
}

/** The stand-in. */
export type StandInBoard = ReturnType<typeof standInBoard>;
