// "Find prompts" without a real model: nothing goes out before the block of the tools stands, and of an answer only the
// names of the list come out.
import assert from "node:assert/strict";
import { it } from "node:test";
import { found } from "../find.ts";
import type { Entry } from "../library.ts";
import type { Step } from "../own-finding.ts";

const entry = (name: string): Entry => ({
	kind: "prompt",
	name,
	title: name,
	topic: "debug",
	weight: "light",
	description: `What ${name} is for.`,
	also: "",
	source: `skills/${name}/SKILL.md`,
	text: `The text of ${name}.`,
	needs: { prompts: [], skills: [], files: [], programs: [], cursor: false, subagents: false, unknown: [] },
	fileCount: 0,
	files: [],
	original: null,
});
const entries = ["cause", "principle-shape", "plain"].map(entry);

/** Asks a model that says `answers`, one after the other. */
async function asked(answers: readonly string[], isGuarded = true) {
	const sent: { readonly step: Step; readonly text: string }[] = [];
	const outcome = await found("Fix the login", entries, new Map([["cause", 3]]), (step, use) =>
		use({
			guarded: async () => isGuarded,
			say: async (text) => {
				sent.push({ step, text });
				return answers[sent.length - 1];
			},
		}),
	);
	return { outcome, steps: sent.map(({ step }) => step), texts: sent.map(({ text }) => text) };
}

const says = (...names: string[]) => JSON.stringify({ prompts: names.map((name) => ({ name, why: `Why ${name}` })) });
const pick = (name: string, why: string) => ({ component: "Prompt", name, why });

it("sends nothing to the model while the tools of its session are not blocked", async () => {
	const { outcome, texts } = await asked([says("cause")], false);
	assert.deepEqual(texts, []);
	assert.deepEqual(outcome, { kind: "failed", why: "unguarded" });
});

it("drops a name that is not in the list, and takes one without its prefix or with the rest of its line", async () => {
	const { outcome, steps, texts } = await asked([
		says("cause | prompt | debug", "invented", "shape"),
		`Here it is:\n${says("shape", "plain", "cause")}`,
	]);
	assert.deepEqual(steps, ["name", "keep"]);
	// The stars go along, and the second step reads the texts of the first one's names only.
	assert.match(texts[0]!, /^- cause \| prompt \| debug \| light \| 3 \| What cause is for\.$/m);
	assert.match(texts[1]!, /The text of cause\..*The text of principle-shape\./s);
	assert.doesNotMatch(texts[1]!, /plain/);
	assert.deepEqual(outcome, {
		kind: "done",
		picks: [pick("principle-shape", "Why shape"), pick("cause", "Why cause")],
	});
});

it("says that none fits, after the first step already", async () => {
	const { outcome, steps } = await asked([says()]);
	assert.deepEqual([outcome, steps], [{ kind: "done", picks: [] }, ["name"]]);
});

it("asks once more after an answer of another form, and then refuses it", async () => {
	const again = await asked([says("invented"), says("cause"), says("cause")]);
	assert.deepEqual(again.outcome, { kind: "done", picks: [pick("cause", "Why cause")] });
	const { outcome, steps } = await asked(['{"prompts":"cause"}', "[]"]);
	assert.deepEqual([outcome, steps], [{ kind: "failed", why: "unfit" }, ["name", "name"]]);
});
