// Stands in for servr's `lib/client/artifactr.ts`: the same calls, answered by the plugin instead of servr's server.

import { source } from "./page.ts";
import type { Source, StoredPage } from "./types.ts";

export const listArtifactrItems = async (list: "live" | "archived", query = "") =>
	await source().list(list === "archived", query);

export const getArtifactrState = async () => source().state();

export const writeArtifacts = (action: Parameters<Source["changes"]>[0], items: readonly StoredPage[]) =>
	source().changes(action, items);
