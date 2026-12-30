// What the model is told in each of the two steps of "Find prompts". The words are those that were measured with twenty real
// requests: a change of them needs a new measurement.

import type { Step } from "./own-finding.ts";

/** The instructions of each step. */
export const INSTRUCTIONS: Readonly<Record<Step, string>> = {
	name: `You choose prompts from a library that should be added to a person's request before it goes to an AI agent.
You get the request and a list of prompts. Do not carry out the request and do not answer it.

Rules:
- This is the first of two steps: name up to six prompts that could fit. The second step reads their full texts and keeps none, one or two. An empty list is a good answer: a small clear order or a plain question needs none.
- Choose a prompt only when its description names the situation of this request. A prompt that would fit any request does not count.
- Never name more than six. Name fewer when fewer could fit.
- Among those that fit, put the ones with more stars first.
- Use each name exactly as it stands in the list.

Answer with JSON only, no other text:
{"prompts":[{"name":"<name>","why":"<one short line>"}]}`,
	keep: `You choose prompts that should be added to a person's request before it goes to an AI agent.
You get the request and up to six prompts with their full texts. Do not carry out the request and do not answer it.

Rules:
- Keep none, one or two. Most requests need none or one. An empty list is a good answer.
- Keep a prompt only when its text speaks about the same thing as the request and clearly makes the result better. Drop a text about another situation, and a text that would fit any request.
- Keep a second one only when it does something that the first one does not.
- Among those that fit, put the ones with more stars first.
- Use each name exactly as it stands in the list.

Answer with JSON only, no other text:
{"prompts":[{"name":"<name>","why":"<one short line>"}]}`,
};
