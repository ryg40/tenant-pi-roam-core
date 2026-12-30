// The worker side: a session that writes a draft gets no tool. The text of an issue comes from anyone, and an order in
// it finds nothing that it could use.

import { contribute, defineFacet } from "@earendil-works/pi-roam/v1";
import { chord, hook, ToolTask, WorkerRuntime } from "@earendil-works/pi-roam/v1/worker";
import { thingHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { WriterGate, WriterKind } from "./own-writer.ts";
import { jiraPlugin } from "./plugin.ts";

const HOOKS = [
	hook(ToolTask, {
		beforeTool: async () => ({ block: "This session has no tools. Answer with the JSON object only." }),
	}),
];

export default defineFacet((host) => {
	// The session's id comes from a registry, which is read from an object's `self`.
	contribute(host, jiraPlugin.id("writer-part"), (part) => {
		const { session } = part.registry(WorkerRuntime).value;
		// One function for all calls: the harness runs an effect once for each function that it gets.
		const armed = async (_harness: unknown, context: Parameters<typeof chord>[1]) => {
			await chord(async (ctx) => (await ctx.get(WriterGate, { session })).armed(ctx), context);
		};
		thingHarness(part, WriterKind, (things) => (things.length === 0 ? {} : { hooks: HOOKS, effect: armed }));
	});
});
