// "Find prompts": what the page and the server say to each other about the prompts that a model names for a request, and
// what marks the private sessions in which it answers. Nothing of a question is stored here.

import {
	arr,
	bool,
	lit,
	method,
	nullable,
	obj,
	oneOf,
	Server,
	Session,
	SessionId,
	type Static,
	str,
	union,
	viewer,
} from "@earendil-works/pi-roam/v1";
import { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { messages } from "./messages.ts";
import { EntryName } from "./own.ts";
import { usefulPromptsPlugin } from "./plugin.ts";

/** A prompt that the model chose: it is in the list, and `why` is one line of the model. */
export const Pick = obj({ component: lit("Prompt"), name: EntryName, why: str() });

/** A prompt that the model chose. */
export type Pick = Static<typeof Pick>;

/** Why there is no answer. */
export const FindWhy = oneOf("no-model", "other-model", "unguarded", "silent", "unfit", "session");

/** Why there is no answer. */
export type FindWhy = Static<typeof FindWhy>;

/** What came of a question. Without a pick in it, none fits. */
export const Outcome = union([
	obj({ kind: lit("done"), picks: arr(Pick) }),
	obj({ kind: lit("failed"), why: FindWhy }),
	obj({ kind: lit("stopped") }),
]);

/** What came of a question. */
export type Outcome = Static<typeof Outcome>;

/** The model that answers. */
export const FindModel = union([
	obj({ kind: lit("reading") }),
	/** No signed-in provider offers one. */
	obj({ kind: lit("none") }),
	obj({
		kind: lit("model"),
		choice: ModelChoice,
		name: str(),
		/** The name of the provider: the request goes there. */
		provider: str(),
		/** `light`: one of the list of light models; `chosen`: by the person; `sessions`: that of new sessions. */
		from: oneOf("light", "chosen", "sessions"),
	}),
]);

/** The model that answers. */
export type FindModel = Static<typeof FindModel>;

const FindId = str({ min: 1, max: 64 });

/** "Find prompts" for the person who holds it, for owners only. */
export const Finding = usefulPromptsPlugin.remote("finding", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { model: FindModel },
	methods: {
		/**
		 * Asks the model of `choice`, which the page shows, and answers when it did: that takes some seconds. Nothing goes out
		 * when another model would answer now. Refused while another question is at work.
		 */
		find: method(obj({ id: FindId, request: str({ min: 1, max: 100_000 }), choice: ModelChoice }), Outcome),
		/** Ends the question `id`. */
		stop: method(obj({ id: FindId })),
		/** The model for this person; `null`: the first light model that there is. */
		choose: method(obj({ choice: nullable(ModelChoice) })),
	},
});

/** The steps of a question: the first one names up to six entries of the list, the second one keeps at most two of them. */
export type Step = "name" | "keep";

const inSession = {
	version: 1,
	state: { on: bool() },
	ticks: { use: { label: messages.message("findTickUse"), for: "agents", gives: ["on"], atLeast: viewer } },
	input: obj({}),
} as const;

/** A session with this thing does the first step, in words only: its worker blocks each tool. Only the server makes one. */
export const NamingKind = usefulPromptsPlugin.thing("naming-session", inSession);

/** As `NamingKind`, for the second step. */
export const KeepingKind = usefulPromptsPlugin.thing("keeping-session", inSession);

/** On the worker of a session, for the server only: whether the block of the tools stands there now. */
export const FindGate = usefulPromptsPlugin.remote("find-gate", {
	version: 1,
	params: { session: SessionId },
	hostAddress: ({ session }) => Session({ session }),
	admission: obj({}),
	methods: { stands: method(undefined, bool()) },
});
