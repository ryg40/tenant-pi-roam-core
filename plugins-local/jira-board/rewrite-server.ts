// Serves the prompt "Rewrite", for owners only. It reads a ticket and asks the light model; nothing here writes to Jira.

import type { FacetHost, PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { admitOwner, configFile, ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { Model } from "./chat-server.ts";
import { JiraBoardFile, settingsOf } from "./config.ts";
import { Failure } from "./failure.ts";
import { type JiraOf, signalOf } from "./jira-now.ts";
import { Rewrite } from "./own-rewrite.ts";
import { ProjectStore, tickedAt } from "./project-store.ts";
import { runPrompt } from "./prompt-run.ts";
import { Reader } from "./reader.ts";
import { refusal } from "./refusal.ts";
import { draftIn, repeatedIn, rewriteMessage, TEXT_MAX } from "./rewrite.ts";
import { TemplateStore, templateFor } from "./templates.ts";
import { tickedKeys } from "./ticked.ts";

/** Serves `Rewrite` on `host`. */
export function serveRewrite(host: FacetHost<PiRoamPrincipal>, jiraOf: JiraOf): void {
	host.serve(
		Rewrite,
		({ board, key }, principal, _admitted, self) => {
			const runtime = self.registry(ServerRuntime);
			const reader = self.get(Reader, { board });
			const model = self.get(Model, {});
			const { projects } = self.get(ProjectStore, {});
			const { templates } = self.get(TemplateStore, {});
			const file = self.follow(configFile(self, JiraBoardFile).attach);
			const settings = self.derive([file], ([state]) => settingsOf(state));
			self.onLive(async (ctx) => void (await model.read(ctx)));
			return {
				model: model.now,
				write: async ({ site }, ctx) => {
					const { host } = runtime.value;
					const now = reader.now.value;
					const jira = jiraOf(settings.value, host);
					if (now.kind !== "board" || jira === undefined) throw refusal(new Failure("not-sent").trouble);
					const { project } = now.board;
					if (project.site !== site || jira.site !== site) throw refusal(new Failure("other-site").trouble);
					const writer = await model.read(ctx);
					if (writer.kind !== "model") return { kind: "failed", why: "no-model" };
					const reads = jira.interactions.question();
					try {
						const ticket = await reads.read((source) => source.editable(now.board, key, signalOf(ctx)));
						// Jira answers to the key of before too: what counts is the project where the ticket is now.
						const isTicked = () => tickedKeys(tickedAt(projects.value, jira.place), project)(ticket.key);
						if (!isTicked()) throw new Failure("not-ticked");
						// The page and its button name the ticket by the key of before.
						if (ticket.key !== key) return { kind: "moved", key: ticket.key };
						const { type, words } = ticket;
						if (words.text.trim() === "") return { kind: "empty" };
						if (words.text.length > TEXT_MAX) return { kind: "long" };
						const template = templateFor(templates.value, type.mark)?.text ?? "";
						let hasRepeated = false;
						const ended = await runPrompt(
							{
								...{ host, principal, name: `Rewrite ${ticket.key}`, model: writer.choice },
								message: rewriteMessage(words, type.name, template),
								isTicked,
								read: (said) => {
									const read = draftIn(said, words);
									if (read.kind === "unfit" || hasRepeated) return read;
									const [line] = repeatedIn(read.value.now.text, words);
									if (line === undefined) return read;
									// Once: a text that says a line twice is better than none.
									hasRepeated = true;
									return { kind: "unfit", why: `Your text has a line of \`stays\`: "${line}".` };
								},
							},
							ctx,
						);
						return ended.kind === "done" ? { kind: "draft", draft: ended.value } : ended;
					} catch (error) {
						throw error instanceof Failure ? refusal(error.trouble) : error;
					} finally {
						reads.ended();
					}
				},
			};
		},
		{ admit: admitOwner },
	);
}
