// Which model finds the prompts: the one that the person chose, else the first light model that a signed-in provider
// offers, else the model of new sessions.

import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import type { ProviderRows } from "@earendil-works/pi-roam/v1/providers";
import type { FindModel } from "./own-finding.ts";

/**
 * The light models, the best one first. A provider can put its own name before the id (`vendor/`, `us.vendor.`) and write
 * the version with a point.
 */
const LIGHT = [/(?:^|[./])claude-haiku-5[.-]5$/, /(?:^|[./])gemini-3[.-]5-flash-lite$/, /(?:^|[./])gpt-6-luna$/];

/** The model that answers. */
export function findModelOf(
	rows: readonly ProviderRows[],
	chosen: ModelChoice | null,
	sessions: ModelChoice | null,
): FindModel {
	const offers = rows.flatMap(({ provider, name, models }) =>
		models.map((one) => ({ provider, place: name, model: one.model, name: one.name })),
	);
	type Offer = (typeof offers)[number];
	const offered = (choice: ModelChoice | null) =>
		offers.find(({ provider, model }) => provider === choice?.provider && model === choice.model);
	const as = (
		{ place, name, provider, model }: Offer,
		thinking: ModelChoice["thinking"],
		from: "light" | "chosen" | "sessions",
	): FindModel => ({ kind: "model", choice: { provider, model, thinking }, name, provider: place, from });
	const own = offered(chosen);
	if (own !== undefined && chosen !== null) return as(own, chosen.thinking, "chosen");
	for (const id of LIGHT) {
		const light = offers.find(({ model }) => id.test(model));
		if (light !== undefined) return as(light, "low", "light");
	}
	// Without a choice in the session defaults, a new session takes the first model of the last provider (`firstOffered`).
	const usual = offered(sessions) ?? offers.find(({ provider }) => provider === offers.at(-1)?.provider);
	return usual === undefined ? { kind: "none" } : as(usual, sessions?.thinking ?? "medium", "sessions");
}
