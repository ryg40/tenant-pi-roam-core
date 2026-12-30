// One question of "Find prompts", from the request to the checked names: the first step reads the list of all entries and
// names up to six, the second one reads their texts and keeps at most two. Nothing goes to the model before the block of
// its tools stands, and only names of the list come out.

import { arr, checkValue, obj, type Static, str } from "@earendil-works/pi-roam/v1";
import type { Entry } from "./library.ts";
import type { Stars } from "./own.ts";
import type { Outcome, Pick, Step } from "./own-finding.ts";

const NAMED_MAX = 6;
const KEPT_MAX = 2;

const AGAIN =
	"Your answer can't be used. Answer once more, with the JSON object only, and with names exactly as they stand in the list.";

/** What the model says in each step. */
const Said = obj({ prompts: arr(obj({ name: str(), why: str({ max: 1_000 }) })) });

/** The session that does one step. */
export type FindAgent = {
	/** Whether its tools are blocked now. */
	readonly guarded: () => Promise<boolean>;
	/** Sends `text` and gives the words of the answer; `undefined`: there came none. */
	readonly say: (text: string) => Promise<string | undefined>;
};

/** Runs `use` with a new session for `step`. */
export type WithAgent = <T>(step: Step, use: (agent: FindAgent) => Promise<T>) => Promise<T>;

/** Which of `entries` fit `request`. `rated`: the stars of the person by the name of the entry. */
export async function found(
	request: string,
	entries: readonly Entry[],
	rated: ReadonlyMap<string, Stars>,
	withAgent: WithAgent,
): Promise<Outcome> {
	const lineOf = ({ name, kind, topic, weight }: Entry) =>
		[name, kind, topic, weight, rated.get(name) ?? "-"].join(" | ");
	// The request goes first: below the long list, a short one makes the model invent names.
	const asked = `Request:\n<request>\n${request}\n</request>`;
	const list = entries.map((entry) => `- ${lineOf(entry)} | ${entry.description}`).join("\n");
	const about = "name | kind | topic | weight | stars";
	const named = await withAgent("name", (agent) =>
		picksOf(agent, `${asked}\n\nPrompts (${about} | description):\n${list}`, entries),
	);
	if (named.kind !== "done" || named.picks.length === 0) return named;
	const few = named.picks.slice(0, NAMED_MAX).flatMap(({ name }) => entries.filter((entry) => entry.name === name));
	const texts = few.map((entry) =>
		[`### ${lineOf(entry)}`, entry.description, entry.kind === "concept" ? entry.idea : "", entry.text.trim()].join(
			"\n",
		),
	);
	const kept = await withAgent("keep", (agent) =>
		picksOf(agent, `${asked}\n\nPrompts, each with its full text (${about}):\n\n${texts.join("\n\n")}`, few),
	);
	return kept.kind === "done" ? { ...kept, picks: kept.picks.slice(0, KEPT_MAX) } : kept;
}

/** Asks `agent`, with one more try after an answer of another form. */
async function picksOf(agent: FindAgent, text: string, entries: readonly Entry[]): Promise<Outcome> {
	for (const message of [text, AGAIN]) {
		if (!(await agent.guarded())) return { kind: "failed", why: "unguarded" };
		const said = await agent.say(message);
		if (said === undefined) return { kind: "failed", why: "silent" };
		const picks = checkedPicks(said, entries);
		if (picks !== undefined) return { kind: "done", picks };
	}
	return { kind: "failed", why: "unfit" };
}

/**
 * The picks in the words of the model, each entry one time; a name that is not in `entries` is dropped. `undefined`:
 * another form, or only such names, which does not say that none fits.
 */
export function checkedPicks(said: string, entries: readonly Entry[]): Pick[] | undefined {
	const value = jsonIn(said);
	if (checkValue(Said, value) !== undefined) return undefined;
	const { prompts } = value as Static<typeof Said>;
	const picks = new Map<string, Pick>();
	for (const { name, why } of prompts) {
		const known = nameIn(name, entries);
		if (known !== undefined && !picks.has(known)) picks.set(known, { component: "Prompt", name: known, why });
	}
	return picks.size === 0 && prompts.length > 0 ? undefined : [...picks.values()];
}

/** The JSON object in `said`: a model can put a fence or a word around it. */
function jsonIn(said: string): unknown {
	try {
		return JSON.parse(said.slice(said.indexOf("{"), said.lastIndexOf("}") + 1));
	} catch {
		return undefined;
	}
}

/** The name of an entry for what the model wrote: it can copy the whole line, or leave out a prefix as in `principle-…`. */
function nameIn(said: string, entries: readonly Entry[]): string | undefined {
	const [name = ""] = said.split(" | ");
	if (entries.some((entry) => entry.name === name)) return name;
	const ends = entries.filter((entry) => entry.name.endsWith(`-${name}`));
	return ends.length === 1 ? ends[0]?.name : undefined;
}
