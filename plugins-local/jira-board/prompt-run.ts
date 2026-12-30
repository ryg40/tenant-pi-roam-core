// One prompt at work: a new private session without tools gets the message, its answer is checked, and the session goes
// away. Nothing here writes to Jira.

import {
	BACKGROUND_CONTEXT,
	type Context,
	type Host,
	type PiRoamPrincipal,
	reportError,
	sessionOf,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import type { ChatAgent } from "./chat.ts";
import { agentIn, archiveChatSession, makeChatSession, stopChatSession } from "./chat-session.ts";
import { Failure } from "./failure.ts";
import type { PromptWhy } from "./own-prompts.ts";

/** What a checked answer comes to. `unfit`: refused whole, with the reason for the model. */
export type Read<T> = { readonly kind: "fits"; readonly value: T } | { readonly kind: "unfit"; readonly why: string };

/** What became of a prompt. */
export type PromptEnd<T> =
	| { readonly kind: "done"; readonly value: T }
	| { readonly kind: "failed"; readonly why: PromptWhy };

/** What a prompt needs. */
export type PromptAsk<T> = {
	readonly host: Pick<Host<PiRoamPrincipal>, "root">;
	readonly principal: PiRoamPrincipal;
	/** The name of its session. */
	readonly name: string;
	readonly model: ModelChoice;
	/** From `promptFor`. */
	readonly message: string;
	readonly read: (said: string) => Read<T>;
	/** Whether each ticket of the message stands in a ticked project, at the moment of the call. */
	readonly isTicked: () => boolean;
};

/** Asks the model in a session of its own. It ends with `ctx`: a closed sheet stops the model. */
export async function runPrompt<T>(ask: PromptAsk<T>, ctx: Context): Promise<PromptEnd<T>> {
	const { host } = ask;
	const session = await makeChatSession(host, ask.principal, ask.name, ask.model, "prompt");
	const during =
		ctx.abortSignal === undefined ? BACKGROUND_CONTEXT : withAbortSignal(ctx.abortSignal, BACKGROUND_CONTEXT);
	try {
		// Right before each message: a project can lose its tick while the session starts, and before the second try.
		const look = () => {
			if (!ask.isTicked()) throw new Failure("not-ticked");
		};
		return await host.root((root) => answerFrom(agentIn(session, root, look), ask.message, ask.read), during);
	} finally {
		await stopChatSession(host, sessionOf(session))
			.then(() => archiveChatSession(host, session))
			.catch((error) => reportError("jira-board: the session of a prompt stays", error, BACKGROUND_CONTEXT));
	}
}

/** Sends `message` once the tools are blocked. After an answer that does not fit, the model gets one more try. */
export async function answerFrom<T>(
	agent: ChatAgent,
	message: string,
	read: (said: string) => Read<T>,
): Promise<PromptEnd<T>> {
	let next = message;
	for (let hasFailed = false; ; hasFailed = true) {
		if (!(await agent.guarded())) return { kind: "failed", why: "unguarded" };
		const said = await agent.say(next);
		if (said === undefined) return { kind: "failed", why: "silent" };
		const one = read(said);
		if (one.kind === "fits") return { kind: "done", value: one.value };
		if (hasFailed) return { kind: "failed", why: "unfit" };
		next = `The person did not see your answer: it does not fit. ${one.why}\nAnswer once more, whole, as the JSON object.`;
	}
}
