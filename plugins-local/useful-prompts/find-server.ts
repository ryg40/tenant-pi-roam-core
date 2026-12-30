// Serves "Find prompts", for owners only: the model that answers, and the one question that each person can have at work.

import {
	type FacetHost,
	forbidden,
	invalid,
	type PersonId,
	type PiRoamPrincipal,
	reportError,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import { admitOwner, ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { found } from "./find.ts";
import { ModelOf, serveFindModel } from "./find-model.ts";
import { serveFindKinds, withSession } from "./find-session.ts";
import type { Library } from "./library.ts";
import { messages } from "./messages.ts";
import { Finding } from "./own-finding.ts";
import prompts from "./prompts.json" with { type: "json" };
import { Store } from "./store.ts";

// Written by this plugin's own import.
const { entries } = prompts as unknown as Library;

/** Serves `Finding` on `host`. */
export function serveFinding(host: FacetHost<PiRoamPrincipal>): void {
	serveFindKinds(host);
	serveFindModel(host);
	const running = new Map<PersonId, { readonly id: string; readonly end: AbortController }>();

	host.serve(
		Finding,
		(_params, principal, _admitted, self) => {
			// `admitOwner` lets only persons in, which its type does not say.
			if (principal.kind !== "person") throw forbidden("useful-prompts: only a person finds prompts");
			const { person } = principal;
			const runtime = self.registry(ServerRuntime);
			const store = self.get(Store, {});
			const model = self.get(ModelOf, { person });
			return {
				model: model.now,
				find: async ({ id, request, choice }, ctx) => {
					if (running.has(person))
						throw invalid("args", "useful-prompts: busy", { message: messages.message("findBusy") });
					const run = { id, end: new AbortController() };
					running.set(person, run);
					// It ends with the page too: the answer has no other place.
					const during = withAbortSignal(run.end.signal, ctx);
					try {
						const its = await model.read(during);
						if (its.kind !== "model") return { kind: "failed", why: "no-model" };
						// The person pressed for the provider that the page named.
						if (its.choice.provider !== choice.provider || its.choice.model !== choice.model)
							return { kind: "failed", why: "other-model" };
						const { host } = runtime.value;
						const rated = new Map(
							(await store.ratingsOf({ person }, during)).map(({ name, stars }) => [name, stars]),
						);
						return await host.root(
							(root) =>
								found(request, entries, rated, (step, use) =>
									withSession(host, principal, step, its.choice, root, use),
								),
							during,
						);
					} catch (error) {
						if (run.end.signal.aborted) return { kind: "stopped" };
						if (ctx.abortSignal?.aborted === true) throw error;
						reportError("useful-prompts: a question to the model failed", error, ctx);
						return { kind: "failed", why: "session" };
					} finally {
						running.delete(person);
					}
				},
				stop: async ({ id }) => {
					const run = running.get(person);
					if (run?.id === id) run.end.abort();
					return null;
				},
				choose: ({ choice }, ctx) => store.choose({ person, choice }, ctx),
			};
		},
		{ admit: admitOwner },
	);
}
