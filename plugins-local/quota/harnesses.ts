// The accounts that the page shows, in their order: those of the model providers of Pi.

import { codex, copilot, google, openrouter } from "./providers.ts";
import { type Source, tinted } from "./rows.ts";

/** Every account, always in this order. */
export const SOURCES: readonly Source[] = [tinted("green", codex), copilot, tinted("cyan", google), openrouter];
