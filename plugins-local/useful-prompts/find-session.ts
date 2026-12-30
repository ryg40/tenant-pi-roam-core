// The sessions of Pi Roam in which the model answers: private, in no folder, with the block of their tools. Each one does
// one step of one question, and is archived then.

import {
	BACKGROUND_CONTEXT,
	type Ctx,
	constant,
	type FacetHost,
	type Host,
	PI_WORKSPACE,
	type PiRoamPrincipal,
	reportError,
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
import type { FindAgent } from "./find.ts";
import { FindGate, KeepingKind, NamingKind, type Step } from "./own-finding.ts";
import { usefulPromptsPlugin } from "./plugin.ts";

/** How long the worker may take to block the tools, and the model to answer. */
const GUARD_MS = 60_000;
const ANSWER_MS = 2 * 60_000;

/** How often the session is looked at, and how often it may be idle without an answer. */
const LOOK_MS = 250;
const IDLE_LOOKS = 20;

const BY = { kind: "plugin", plugin: usefulPromptsPlugin.name } as const;

type RootHost = Pick<Host<PiRoamPrincipal>, "root">;

/** Serves the things that mark the sessions of the two steps. */
export function serveFindKinds(host: FacetHost<PiRoamPrincipal>): void {
	thingServer(host, NamingKind, { implement: () => ({ on: () => constant(true) }) });
	thingServer(host, KeepingKind, { implement: () => ({ on: () => constant(true) }) });
}

/** Runs `use` with a new session of `principal` for `step`, until the end of `ctx`, which is the server's own. */
export async function withSession<T>(
	host: RootHost,
	principal: PiRoamPrincipal,
	step: Step,
	model: ModelChoice,
	ctx: Ctx<PiRoamPrincipal>,
	use: (agent: FindAgent) => Promise<T>,
): Promise<T> {
	const session = await made(host, principal, model);
	try {
		// Before the first message goes, it has to be marked: the mark brings the block of the tools.
		await host.root(async (root) => {
			const things = await root.get(Things, {});
			const thing = { workspace: session, name: "No tools", input: {}, by: BY };
			await (step === "name"
				? makeThing(things, NamingKind, thing, root)
				: makeThing(things, KeepingKind, thing, root));
		}, BACKGROUND_CONTEXT);
		return await use(agentIn(session, ctx));
	} finally {
		await ended(host, session, ctx.abortSignal?.aborted === true).catch((error) =>
			reportError("useful-prompts: a session of a question stays", error, BACKGROUND_CONTEXT),
		);
	}
}

async function made(host: RootHost, principal: PiRoamPrincipal, model: ModelChoice): Promise<WorkspaceId> {
	return host.root(
		async (ctx) => {
			const maker = withTicks(await ctx.get(Workspace, { workspace: PI_WORKSPACE }), "make");
			if (maker === undefined) throw new Error("useful-prompts: this person makes no session");
			const input = { shared: false, location: null, model };
			const { workspace } = await maker.makeWorkspace(
				{ kind: SessionWorkspace.name, name: "Find prompts", input },
				ctx,
			);
			return workspace;
		},
		BACKGROUND_CONTEXT,
		{ principal },
	);
}

/** Puts `session` out of the way. `isStopped`: its model can still be at work. */
async function ended(host: RootHost, session: WorkspaceId, isStopped: boolean): Promise<void> {
	await host.root(async (root) => {
		if (isStopped) await (await root.get(SessionControl, { session: sessionOf(session) })).stop({}, root);
		const mover = withTicks(await root.get(Workspace, { workspace: PI_WORKSPACE }), "move");
		await mover?.archiveWorkspace({ workspace: session, archived: true }, root);
	}, BACKGROUND_CONTEXT);
}

function agentIn(workspace: WorkspaceId, ctx: Ctx<PiRoamPrincipal>): FindAgent {
	const session = sessionOf(workspace);
	return {
		guarded: async () => {
			for (const end = Date.now() + GUARD_MS; Date.now() < end; await sleep(LOOK_MS, ctx))
				if (await (await ctx.get(FindGate, { session })).stands(ctx)) return true;
			return false;
		},
		say: async (text) => {
			const control = await ctx.get(SessionControl, { session });
			const last = async () => {
				const { state, answers } = await control.answer({}, ctx);
				return { state, answer: answers.at(-1) };
			};
			const before = (await last()).answer?.at;
			await control.send({ text, author: { ...BY, name: "Useful prompts" }, requestId: uuidv7() }, ctx);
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
