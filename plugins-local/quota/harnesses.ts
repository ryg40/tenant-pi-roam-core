// The accounts that the page shows, in their order: those of the model providers of Pi.

import { codex, copilot, google, openrouter, PROVIDER_READINGS } from "./providers.ts";
import { type Source, tinted } from "./rows.ts";

/** Every account, always in this order. */
export const SOURCES: readonly Source[] = [tinted("green", codex), copilot, tinted("cyan", google), openrouter];

/** The names of their readings. */
export const READINGS: readonly RegExp[] = [PROVIDER_READINGS];
