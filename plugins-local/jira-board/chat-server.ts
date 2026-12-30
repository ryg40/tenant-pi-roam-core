// Serves the chat under the board and the choice of its model, for owners only. No call here writes to Jira.

import {
	type Context,
	type FacetHost,
	invalid,
	method,
	PI_WORKSPACE,
	type PiRoamPrincipal,
	until,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { SessionModels } from "@earendil-works/pi-roam/v1/providers";
import { admitOwner, configFile, ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { nearestDefaults } from "@earendil-works/pi-roam/v1/server/sessions";
import { ChatRuns } from "./chat-run.ts";
import { serveChatKind } from "./chat-session.ts";
import { type ChatRow, ChatStore, questionOf, serveChatStore } from "./chat-store.ts";
import { JiraBoardFile, placeOf, settingsOf } from "./config.ts";
import { Failure } from "./failure.ts";
import type { JiraOf } from "./jira-now.ts";
import { chatModelOf, strongModelOf } from "./light-models.ts";
import { messages } from "./messages.ts";
import { Chat, ChatModel, ChatSettings, type Question } from "./own-chat.ts";
import { PromptModels } from "./own-prompts.ts";
import { jiraBoardPlugin } from "./plugin.ts";
import { withoutSignIn } from "./private.ts";
import { ProjectStore, type StoredProject, tickedAt } from "./project-store.ts";
import { Reader } from "./reader.ts";
import { refusal } from "./refusal.ts";
import { boardFor, tickedKeys } from "./ticked.ts";
import { whileSame } from "./while-same.ts";

/**
 * The models, once per server: that of the chat, and `strong`, that of new sessions for a hard prompt. `read` looks anew
 * for both, and gives the one of the chat.
 */
export const Model = jiraBoardPlugin.local("chat-model-now", {
	version: 1,
	params: {},
	members: {
		now: ChatModel,
		strong: ChatModel,
		read: method(undefined, ChatModel),
	},
});

/** A Jira with its ticked projects, as the row of a question names it: with another tick it is another place. */
const placeWith = (jira: string | undefined, stored: readonly StoredProject[]): string =>
	[
		jira,
		...tickedAt(stored, jira)
			.map(({ id }) => id)
			.sort(),
	].join(" ");

/** Serves `Chat` and `ChatSettings` on `host`. */
export function serveChat(host: FacetHost<PiRoamPrincipal>, jiraOf: JiraOf): void {
	serveChatStore(host);
	serveChatKind(host);
	const runs = new ChatRuns();

	host.serve(Model, (_params, self) => {
		const runtime = self.registry(ServerRuntime);
		const store = self.get(ChatStore, {});
		const models = self.get(SessionModels, { workspace: PI_WORKSPACE, agents: "new" });
		const now = self.writable<ChatModel>({ kind: "reading" });
		const strong = self.writable<ChatModel>({ kind: "reading" });
		const readBoth = async (ctx: Context) => {
			await until(models.complete, (isComplete) => isComplete, ctx);
			// The server has every tick.
			const all = withTicks(models, "worker");
			const [choice, rows, sessions] = await Promise.all([
				until(store.choice, () => true, ctx),
				all === undefined ? [] : all.list({}, ctx),
				runtime.value.host.root((root) => nearestDefaults(PI_WORKSPACE, root), ctx),
			]);
			const next = chatModelOf(rows, choice, sessions.model);
			now.set(next);
			strong.set(strongModelOf(rows, sessions.model));
			return next;
		};
		// Another provider or another choice can bring another model. One text, so that an equal state is no change.
		const cause = self.derive([models.listed, store.choice], ([{ rows }, choice]) =>
			[...rows.map(({ provider }) => provider), choice?.provider, choice?.model, choice?.thinking].join(" "),
		);
		self.onLive(async (ctx) => {
			// It has a value only while something follows it.
			await cause.watch(ctx);
			await whileSame(cause, ctx, async (_cause, during) => void (await readBoth(during)));
		});
		return {
			now: self.derive([now], ([one]) => one),
			strong: self.derive([strong], ([one]) => one),
			read: readBoth,
		};
	});

	host.serve(
		ChatSettings,
		(_params, _principal, _admitted, self) => {
			const store = self.get(ChatStore, {});
			const model = self.get(Model, {});
			self.onLive(async (ctx) => void (await model.read(ctx)));
			return { model: model.now, choose: ({ choice }, ctx) => store.choose(choice, ctx) };
		},
		{ admit: admitOwner },
	);

	host.serve(
		PromptModels,
		(_params, _principal, _admitted, self) => {
			const model = self.get(Model, {});
			self.onLive(async (ctx) => void (await model.read(ctx)));
			return { light: model.now, strong: model.strong };
		},
		{ admit: admitOwner },
	);

	host.serve(
		Chat,
		({ board }, principal, _admitted, self) => {
			if (principal.kind !== "person") throw invalid("args", "jira-board: the chat is for a person");
			const who = { board, person: principal.person };
			const runtime = self.registry(ServerRuntime);
			const reader = self.get(Reader, { board });
			const store = self.get(ChatStore, {});
			const model = self.get(Model, {});
			// A provider that has other models now gives no sign of it: the model is read anew for each page and question.
			self.onLive(async (ctx) => void (await model.read(ctx)));
			const { projects } = self.get(ProjectStore, {});
			const file = self.follow(configFile(self, JiraBoardFile).attach);
			const settings = self.derive([file], ([state]) => settingsOf(state));
			const rows = self.liveQuery(store.rows.of, who, { first: 1 });
			/** The question of `row`. One that nobody works on any more ended with the server. */
			const lastOf = (row: ChatRow | undefined, place: string): Question | null => {
				const question = row === undefined || row.place !== place ? null : questionOf(row);
				if (question?.state.kind !== "working" || runs.has(who, question.id)) return question;
				return { ...question, state: { kind: "failed", why: "ended" } };
			};
			/**
			 * Refuses while a change of the answer is on its way, or that at `only`: what becomes of it stands in the answer. The
			 * mark alone does not say so, since it stays when the end is not known and when the server ended.
			 */
			const refuseOnItsWay = async (ctx: Context, only?: number) => {
				const row = await store.get(who, ctx);
				const state = row === null ? undefined : questionOf(row)?.state;
				if (state?.kind !== "done") return;
				for (const [at, part] of state.answer.parts.entries()) {
					if (only !== undefined && at !== only) continue;
					if (part.kind !== "change" || part.state !== "sent" || part.change.kind === "new") continue;
					if (await reader.isWriting(part.change.key, ctx))
						throw invalid("args", "jira-board: a change is on its way", {
							message: messages.message("chatOnItsWay"),
						});
				}
			};
			return {
				model: model.now,
				last: self.derive([rows, settings, projects], ([{ rows: all }, set, stored]) =>
					lastOf(all[0], placeWith(placeOf(set), stored)),
				),
				ask: async ({ site, text, ...asked }, ctx) => {
					await refuseOnItsWay(ctx);
					const { host } = runtime.value;
					const now = reader.now.value;
					const jira = jiraOf(settings.value, host);
					if (now.kind !== "board" || jira === undefined) throw refusal(new Failure("not-sent").trouble);
					const { project } = now.board;
					if (project.site !== site || jira.site !== site) throw refusal(new Failure("other-site").trouble);
					const isTicked = (key: string) => tickedKeys(tickedAt(projects.value, jira.place), project)(key);
					const placeNow = () => placeWith(placeOf(settings.value), projects.value);
					const ask = {
						...{ ...asked, who, principal, jira, now: boardFor(now.board, isTicked), model: model.read },
						// A person can type or paste a key or an email: it goes neither to the model nor into the store.
						...{ text: withoutSignIn(text), place: placeNow(), placeNow },
						isTicked,
					};
					if (!(await runs.start(host, ask, ctx)))
						throw invalid("args", "jira-board: busy", { message: messages.message("chatBusy") });
					return null;
				},
				stop: async ({ id }) => {
					await runs.stop(runtime.value.host, who, id);
					return null;
				},
				close: async ({ id }, ctx) => {
					await refuseOnItsWay(ctx);
					return store.change({ who, id, to: null }, ctx);
				},
				mark: async (mark, ctx) => {
					// "done" and "open" come from the page that sent it, once its write has ended.
					if (mark.state === "skipped" || mark.state === "sent") await refuseOnItsWay(ctx, mark.part);
					return store.mark({ who, mark }, ctx);
				},
			};
		},
		{ admit: admitOwner },
	);
}
