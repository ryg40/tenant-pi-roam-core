// The worker side: a session of "Find prompts" gets no tool, so nothing in a request or in a prompt can use one. Before
// each message the server asks here whether the block stands.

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
import { GenerationTask, hook, ToolTask } from "@earendil-works/pi-roam/v1/worker";
import { SessionHarness, SessionSettings, thingHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { INSTRUCTIONS } from "./find-instructions.ts";
import { FindGate, KeepingKind, NamingKind, type Step } from "./own-finding.ts";
import { usefulPromptsPlugin } from "./plugin.ts";

const BLOCK = hook(ToolTask, {
	beforeTool: async () => ({ block: "This session has no tools. Answer with the JSON object only." }),
});

/**
 * The model gets the instructions of the step alone, and no tool to choose from. Beside the long prompt of an agent it
 * began to do what the request says.
 */
const onlyStep = (step: Step) =>
	hook(GenerationTask, {
		beforeRequest: ({ messages }) => ({
			messages: [
				{ role: "system", content: INSTRUCTIONS[step], timestamp: 0 },
				...messages.filter(({ role }) => role !== "system"),
			],
		}),
	});

/** One object for all calls of a kind: the harness compares by identity. */
const NAMING = { hooks: [BLOCK, onlyStep("name")] };
const KEEPING = { hooks: [BLOCK, onlyStep("keep")] };

const SERVER: Admission<Record<string, never>> = allow({});
const NOT_SERVER: Admission<never> = deny("useful-prompts: only the server asks this");

export default defineFacet((host: FacetHost<PiRoamPrincipal>) => {
	contribute(host, usefulPromptsPlugin.id("naming-part"), (part) =>
		thingHarness(part, NamingKind, (things) => (things.length === 0 ? {} : NAMING)),
	);
	contribute(host, usefulPromptsPlugin.id("keeping-part"), (part) =>
		thingHarness(part, KeepingKind, (things) => (things.length === 0 ? {} : KEEPING)),
	);
	host.serve(
		FindGate,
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
