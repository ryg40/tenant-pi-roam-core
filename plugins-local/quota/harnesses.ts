// The accounts that the page shows, in their order: those of the model providers of Pi.

import { codex, copilot, google, openrouter } from "./providers.ts";
import type { Source } from "./rows.ts";

/** Every account, always in this order. */
export const SOURCES: readonly Source[] = [codex, copilot, google, openrouter];
