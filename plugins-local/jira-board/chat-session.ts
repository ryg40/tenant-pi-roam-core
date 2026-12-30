// The session of Pi Roam that answers in the chat: private, in no folder, with the block of its tools. One serves the
// questions of an hour, then the next one takes its place.

import {
	BACKGROUND_CONTEXT,
	type Ctx,
	constant,
	type FacetHost,
	type Host,
	PI_WORKSPACE,
	type PiRoamPrincipal,
	type SessionId,
	sessionOf,
	sleep,
	uuidv7,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { makeThing, Things, thingServer } from "@earendil-works/pi-roam/v1/server";
import { SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import type { ChatAgent } from "./chat.ts";
import { Failure, withoutSecrets } from "./failure.ts";
import { ChatGate, ChatKind } from "./own-chat.ts";
import { PromptKind } from "./own-prompts.ts";
import { jiraBoardPlugin } from "./plugin.ts";

/** How long the worker may take to block the tools, and the model to answer. */
const GUARD_MS = 60_000;
const ANSWER_MS = 3 * 60_000;

/** How often the session is looked at, and how often it may be idle without an answer. */
const LOOK_MS = 250;
const IDLE_LOOKS = 20;

/** The longest name of a session. */
const NAME_MAX = 200;

const BY = { kind: "plugin", plugin: jiraBoardPlugin.name } as const;

/** Serves the things that mark a session of the chat and one of a prompt. */
export function serveChatKind(host: FacetHost<PiRoamPrincipal>): void {
	thingServer(host, ChatKind, { implement: () => ({ on: () => constant(true) }) });
	thingServer(host, PromptKind, { implement: () => ({ on: () => constant(true) }) });
}

/**
 * Makes the session `name` with `model`, as `principal`. No key and no email stands in its name. `kind` says what its
 * worker tells the model.
 */
export async function makeChatSession(
	host: Pick<Host<PiRoamPrincipal>, "root">,
	principal: PiRoamPrincipal,
	name: string,
	model: ModelChoice,
	kind: "chat" | "prompt",
): Promise<WorkspaceId> {
	const session = await host.root(
		async (ctx) => {
			const maker = withTicks(await ctx.get(Workspace, { workspace: PI_WORKSPACE }), "make");
			if (maker === undefined) throw new Failure("rights", "Pi Roam");
			const input = { shared: false, location: null, model };
			const named = { kind: SessionWorkspace.name, name: withoutSecrets(name).slice(0, NAME_MAX), input };
			const { workspace } = await maker.makeWorkspace(named, ctx);
			return workspace;
		},
		BACKGROUND_CONTEXT,
		{ principal },
	);
	await host.root(async (root) => {
		const things = await root.get(Things, {});
		const thing = { workspace: session, name: "No tools", input: {}, by: BY };
		await (kind === "chat" ? makeThing(things, ChatKind, thing, root) : makeThing(things, PromptKind, thing, root));
	}, BACKGROUND_CONTEXT);
	return session;
}

/** Puts `session` out of the way. */
export async function archiveChatSession(
	host: Pick<Host<PiRoamPrincipal>, "root">,
	session: WorkspaceId,
): Promise<void> {
	await host.root(async (root) => {
		const mover = withTicks(await root.get(Workspace, { workspace: PI_WORKSPACE }), "move");
		await mover?.archiveWorkspace({ workspace: session, archived: true }, root);
	}, BACKGROUND_CONTEXT);
}

/**
 * The agent in `workspace`, for the time of `ctx`, which is the server's own. `look` runs right before each message
 * goes: when it throws, the message stays here.
 */
export function agentIn(workspace: WorkspaceId, ctx: Ctx<PiRoamPrincipal>, look?: () => void): ChatAgent {
	const session = sessionOf(workspace);
	return {
		guarded: async () => {
			for (const end = Date.now() + GUARD_MS; Date.now() < end; await sleep(LOOK_MS, ctx))
				if (await (await ctx.get(ChatGate, { session })).stands(ctx)) return true;
			return false;
		},
		say: async (text) => {
			const control = await ctx.get(SessionControl, { session });
			const last = async () => {
				const { state, answers } = await control.answer({}, ctx);
				return { state, answer: answers.at(-1) };
			};
			const before = (await last()).answer?.at;
			// Nothing may wait between the two: what `look` saw could be another by then.
			look?.();
			await control.send({ text, author: { ...BY, name: "Jira board" }, requestId: uuidv7() }, ctx);
			let idle = 0;
			for (const end = Date.now() + ANSWER_MS; Date.now() < end; await sleep(LOOK_MS, ctx)) {
				const { state, answer } = await last();
				if (state === "idle" && answer !== undefined && answer.at !== before) return answer.text;
				// Between the message and the start of its run the session is idle too, and after a run that failed.
				idle = state === "idle" ? idle + 1 : 0;
				if (idle > IDLE_LOOKS) return undefined;
			}
			await control.stop({}, ctx);
			return undefined;
		},
	};
}

/** Ends what the agent of `session` does now. */
export async function stopChatSession(host: Pick<Host<PiRoamPrincipal>, "root">, session: SessionId): Promise<void> {
	await host.root(async (root) => (await root.get(SessionControl, { session })).stop({}, root), BACKGROUND_CONTEXT);
}
