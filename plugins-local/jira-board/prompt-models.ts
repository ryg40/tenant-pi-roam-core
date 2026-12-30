// The model that writes in the sheet of a hard prompt: that of new sessions, until the person chooses another one there.

import { PI_WORKSPACE } from "@earendil-works/pi-roam/v1";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { useHeld, useWorkspace } from "@earendil-works/pi-roam/v1/web";
import { useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import { useState } from "react";
import { PromptModels } from "./own-prompts.ts";

const MODELS = ["light", "strong"] as const;
const INFO = ["info"] as const;

/** The model that writes, and what the form shows of it. `provider`: `undefined` until the page can say who gets the texts. */
export function useWriter() {
	const [chosen, choose] = useState<ModelChoice>();
	const place = useWorkspace(PI_WORKSPACE, INFO);
	// The models and the folders are listed by the id of Pi itself, not by its general name.
	const pi = place.kind === "ready" ? place.held.data.info.workspace : undefined;
	const listed = useSessionModels(pi, "new");
	const rows = listed.kind === "ready" ? listed.rows : undefined;
	const prompts = useHeld(PromptModels, {}, MODELS);
	const { light, strong } = prompts.kind === "ready" ? prompts.held.data : { light: undefined, strong: undefined };
	const model = chosen ?? (strong?.kind === "model" ? strong.choice : undefined);
	return {
		...{ pi, rows, model, choose },
		isUsual: chosen === undefined,
		hasNone: strong?.kind === "none",
		provider: rows?.find((row) => row.provider === model?.provider)?.name,
		/** Who gets the tickets for the search words. */
		searcher: light?.kind === "model" ? light.provider : undefined,
		error: prompts.kind === "failed" ? prompts.error : listed.kind === "failed" ? listed.error : undefined,
	};
}

/** The writer of a sheet. */
export type Writer = ReturnType<typeof useWriter>;
