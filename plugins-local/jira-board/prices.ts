// What the savings report calculates with: the prices of the models, and what each interaction would take if an agent did
// it over the MCP server of Atlassian. Each number has its date and its source here, and nowhere else.

import type { Kind } from "./kinds.ts";

/** Where numbers come from, and when they were read there. */
export type Origin = { readonly source: string; readonly href: string | null; readonly read: string };

/** USD for a million tokens. A token is a piece of a word, about four letters. */
export type Price = {
	readonly name: string;
	/** What the model reads for the first time, what it reads again, and what it writes. */
	readonly fresh: number;
	readonly again: number;
	readonly written: number;
};

/** The models to compare with, the first one first. Their ids are stored. */
export const MODELS = {
	"claude-sonnet-5-6": { name: "Claude Sonnet 5.6", fresh: 2.5, again: 0.1, written: 10 },
	"claude-haiku-5-5": { name: "Claude Haiku 5.5", fresh: 0.125, again: 0.01, written: 0.5 },
	"claude-opus-5-6": { name: "Claude Opus 5.6", fresh: 5, again: 0.2, written: 20 },
} as const satisfies Readonly<Record<string, Price>>;

/** The list prices of `MODELS`. An answer counts as read for the first time, kept for 5 minutes. */
export const PRICES_FROM: Origin = {
	source: "platform.claude.com",
	href: "https://platform.claude.com/docs/en/about-claude/pricing",
	read: "2026-12-29",
};

/** What an agent takes for one interaction over MCP. */
export type Work = {
	/** The calls of tools. */
	readonly calls: number;
	/** The tokens that the model writes for them. */
	readonly written: number;
	/** The tokens of the answer, where Pi Roam keeps it for many: then no single interaction has a size of its own. */
	readonly answer?: { readonly low: number; readonly high: number };
};

/** The work for each interaction. */
export const WORK: Readonly<Record<Kind, Work>> = {
	board: { calls: 2, written: 200 },
	ticket: { calls: 2, written: 200 },
	search: { calls: 1, written: 120 },
	form: { calls: 2, written: 200, answer: { low: 1_500, high: 6_000 } },
	person: { calls: 1, written: 100 },
	projects: { calls: 1, written: 100, answer: { low: 300, high: 2_000 } },
	make: { calls: 1, written: 450 },
	change: { calls: 1, written: 150 },
	move: { calls: 2, written: 200 },
	comment: { calls: 1, written: 350 },
	link: { calls: 1, written: 200 },
};

/** The calls of `WORK`: the descriptions of the tools say them, and nobody ran them. */
export const CALLS_FROM: Origin = {
	source: "support.atlassian.com",
	href: "https://support.atlassian.com/atlassian-rovo-mcp-server/docs/supported-tools/",
	read: "2026-12-29",
};

/** The tokens of `WORK`, `SESSION` and `SIZE`: an estimate for this plugin, with sizes that were measured at version 1. */
export const TOKENS_FROM: Origin = { source: "Pi Roam", href: null, read: "2026-12-29" };

/** The tokens of its session that a model reads again with each call. */
export const SESSION = 30_000;

/** The bytes of an answer of Jira for one token over MCP. Low: Atlassian cuts it down to a third. High: it comes whole. */
export const SIZE = { low: 12, high: 4 } as const;

/** What costs the same on both ways, so that it is no part of the saving. USD, list prices. */
export const SAME = {
	/** Allowance of each user, in each month and app, and the price of one credit above it. A step in one app takes none. */
	credits: { allowance: 150, price: 0.01 },
	/** Jira Enterprise for 100 users and a year. */
	jira: 29_500,
	/** Claude Enterprise for one user and a month, without the use of the models. */
	claude: 20,
} as const;

/** The origins of `SAME`, in its order. */
export const SAME_FROM: readonly Origin[] = [
	{ source: "atlassian.com/licensing/rovo", href: "https://www.atlassian.com/licensing/rovo", read: "2026-12-29" },
	{
		source: "atlassian.com/software/jira/pricing",
		href: "https://www.atlassian.com/software/jira/pricing",
		read: "2026-12-29",
	},
	{ source: "claude.com/pricing", href: "https://claude.com/pricing", read: "2026-12-29" },
];
