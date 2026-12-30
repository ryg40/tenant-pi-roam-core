// Which sheet each prompt opens.

import type { ComponentType } from "react";
import { ArchitectureSheet } from "./architecture-sheet.tsx";
import { FirstPromptSheet } from "./first-prompt-sheet.tsx";
import type { PromptSheetProps } from "./prompt-frame.tsx";
import type { OpenPrompt, PromptName } from "./prompts.ts";
import { RewriteSheet } from "./rewrite-sheet.tsx";

const SHEETS: Readonly<Record<PromptName, ComponentType<PromptSheetProps>>> = {
	rewrite: RewriteSheet,
	sharpen: FirstPromptSheet,
	architecture: ArchitectureSheet,
};

/** The sheet of the prompt that is open. */
export function PromptSheet({
	prompt,
	...around
}: Omit<PromptSheetProps, "ticketKey"> & { readonly prompt: OpenPrompt }) {
	const Sheet = SHEETS[prompt.name];
	return <Sheet {...around} key={`${around.board.id} ${prompt.name} ${prompt.key}`} ticketKey={prompt.key} />;
}
