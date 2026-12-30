// Which model answers. In a hard prompt that of new sessions. In the chat: the one that a person chose, else the first
// light model that a signed-in provider offers, else the model of new sessions.

import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import type { ProviderRows } from "@earendil-works/pi-roam/v1/providers";
import type { ChatModel } from "./own-chat.ts";

/**
 * The light models, the best one first. A provider can put its own name before the id (`anthropic/`, `us.anthropic.`) and
 * write the version with a point.
 */
const LIGHT = [/(?:^|[./])claude-haiku-5[.-]5$/, /(?:^|[./])gemini-3[.-]5-flash-lite$/, /(?:^|[./])gpt-6-luna$/];

/** The model of the chat. `chosen`: by a person, `sessions`: that of new sessions; `null`: none is set. */
export function chatModelOf(
	rows: readonly ProviderRows[],
	chosen: ModelChoice | null,
	sessions: ModelChoice | null,
): Exclude<ChatModel, { kind: "reading" }> {
	const offers = offersOf(rows);
	const own = offered(offers, chosen);
	if (own !== undefined && chosen !== null) return as(own, chosen.thinking, "chosen");
	for (const id of LIGHT) {
		const light = offers.find(({ model }) => id.test(model));
		if (light !== undefined) return as(light, "low", "light");
	}
	return strongModelOf(rows, sessions);
}

/** The model of new sessions, for work that a light one does badly. */
export function strongModelOf(
	rows: readonly ProviderRows[],
	sessions: ModelChoice | null,
): Exclude<ChatModel, { kind: "reading" }> {
	const offers = offersOf(rows);
	// Without a choice in the session defaults, a new session takes the first model too.
	const usual = offered(offers, sessions) ?? offers[0];
	return usual === undefined ? { kind: "none" } : as(usual, sessions?.thinking ?? "medium", "sessions");
}

const offersOf = (rows: readonly ProviderRows[]) =>
	rows.flatMap(({ provider, name, models }) =>
		models.map((one) => ({ provider, place: name, model: one.model, name: one.name })),
	);

type Offer = ReturnType<typeof offersOf>[number];

const offered = (offers: readonly Offer[], choice: ModelChoice | null) =>
	offers.find(({ provider, model }) => provider === choice?.provider && model === choice.model);

const as = ({ place, name, provider, model }: Offer, thinking: ModelChoice["thinking"], from: From): Found => ({
	kind: "model",
	choice: { provider, model, thinking },
	name,
	provider: place,
	from,
});

type Found = Extract<ChatModel, { kind: "model" }>;
type From = Found["from"];
