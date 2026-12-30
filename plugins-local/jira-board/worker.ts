// The worker side: a session of the chat or of a prompt gets no tool. The text of a ticket comes from anyone, and an order in it finds
// nothing that it could use. Before each message the server asks here whether the block stands.

import {
	type Admission,
	allow,
	constant,
	contribute,
	defineFacet,
	deny,
	type FacetHost,
	type PiRoamPrincipal,
	until,
} from "@earendil-works/pi-roam/v1";
import { conversationId } from "@earendil-works/pi-roam/v1/harness";
import { hook, section, ToolTask } from "@earendil-works/pi-roam/v1/worker";
import { SessionHarness, SessionSettings, thingHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { INSTRUCTIONS, PROMPT_INSTRUCTIONS } from "./chat-instructions.ts";
import { ChatGate, ChatKind } from "./own-chat.ts";
import { PromptKind } from "./own-prompts.ts";
import { jiraBoardPlugin } from "./plugin.ts";

const BLOCK = hook(ToolTask, {
	beforeTool: async () => ({ block: "This session has no tools. Answer with the JSON object only." }),
});

/** One object for all calls of a kind: the harness compares by identity. */
const PART = { hooks: [BLOCK], prompt: [section("jira-board-chat", () => INSTRUCTIONS)] };
const PROMPT_PART = { hooks: [BLOCK], prompt: [section("jira-board-prompt", () => PROMPT_INSTRUCTIONS)] };

const SERVER: Admission<Record<string, never>> = allow({});
const NOT_SERVER: Admission<never> = deny("jira-board: only the server asks this");

export default defineFacet((host: FacetHost<PiRoamPrincipal>) => {
	contribute(host, jiraBoardPlugin.id("chat-part"), (part) =>
		thingHarness(part, ChatKind, (things) => (things.length === 0 ? {} : PART)),
	);
	contribute(host, jiraBoardPlugin.id("prompt-part"), (part) =>
		thingHarness(part, PromptKind, (things) => (things.length === 0 ? {} : PROMPT_PART)),
	);
	host.serve(
		ChatGate,
		(_params, _principal, _admitted, self) => {
			const harness = self.registry(SessionHarness);
			const settings = self.registry(SessionSettings);
			return {
				stands: async (ctx) => {
					const now = await until(settings, (value) => value?.known === true, ctx);
					const open = await until(harness, (value) => value !== undefined, ctx);
					if (now?.known !== true || open === undefined) return false;
					const main = await open.durable.conversation(conversationId(now.main), ctx);
					const agent = await main?.agent(ctx);
					// The hook itself, not the name of its part: that one is there without a thing too.
					return agent?.extensions.some(({ hooks }) => hooks?.includes(BLOCK) === true) ?? false;
				},
			};
		},
		{ admit: (_params, principal) => constant(principal.kind === "server" ? SERVER : NOT_SERVER) },
	);
});
