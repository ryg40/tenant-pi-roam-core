// What this computer knows about tickets, for "First prompt" and "Architecture": the light model names the search words,
// then the search looks in the repository that a person chose for the Jira project. No private passage comes out of it.

import type { Context, Host, PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import type { Location } from "@earendil-works/pi-roam/v1/harness";
import { OneThing } from "@earendil-works/pi-roam/v1/server";
import { type AskModel, type Looked, type LookFailed, type LookStep, lookFor } from "./first-prompt-run.ts";
import type { ChatModel } from "./own-chat.ts";

/** Where to look, and with what. */
export type Looking = {
	readonly host: Pick<Host<PiRoamPrincipal>, "root">;
	readonly repository: Location;
	/** The light model of this moment. */
	readonly light: (ctx: Context) => Promise<ChatModel>;
	readonly ask: AskModel;
	readonly tell: (now: LookStep) => void;
};

/** Whether two choices of a repository are the same. */
export const isSamePlace = (a: Location | null, b: Location | null) =>
	a?.machine === b?.machine && a?.folder === b?.folder;

/** The passages for `text`, the words of one ticket or of several. */
export async function passagesFor(
	{ host, repository, light, ask, tell }: Looking,
	text: string,
	ctx: Context,
): Promise<Looked | LookFailed> {
	const here = await host.root(async (root) => (await root.get(OneThing, { kind: ThisDevice.name })).thing.value, ctx);
	if (repository.machine !== here) return { kind: "failed", why: "no-repository" };
	const model = await light(ctx);
	if (model.kind !== "model") return { kind: "failed", why: "no-model" };
	return lookFor(text, repository.folder, model.choice, ask, tell, ctx);
}
