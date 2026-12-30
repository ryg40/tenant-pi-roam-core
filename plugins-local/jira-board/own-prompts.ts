// What all prompts for a ticket share between page, server and worker: their models, why there is no answer, the mark of
// their sessions, and how far a comment with their text is.

import { bool, obj, oneOf, Server, type Static, viewer } from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { ChatModel } from "./own-chat.ts";
import { jiraBoardPlugin } from "./plugin.ts";

/** Why a prompt brought nothing. */
export const PromptWhy = oneOf("no-model", "unguarded", "silent", "unfit");

/** Why a prompt brought nothing. */
export type PromptWhy = Static<typeof PromptWhy>;

/** How far the comment with a text is on its ticket. `sending`: on its way. `unknown`: the answer of Jira was lost. */
export const CommentState = oneOf("sending", "unknown", "done");

/** How far the comment with a text is on its ticket. */
export type CommentState = Static<typeof CommentState>;

/** A session with this thing answers one prompt in words only: its worker blocks each tool. Only the server makes one. */
export const PromptKind = jiraBoardPlugin.thing("prompt-session", {
	version: 1,
	state: { on: bool() },
	ticks: { use: { label: messages.message("promptTickUse"), for: "agents", gives: ["on"], atLeast: viewer } },
	input: obj({}),
});

/** The models of the prompts, for owners only. `light`: that of the chat; `strong`: that of new sessions. */
export const PromptModels = jiraBoardPlugin.remote("prompt-models", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { light: ChatModel, strong: ChatModel },
	methods: {},
});
