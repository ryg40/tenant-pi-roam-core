// Fork: what the home plugin offers as the install's default app at each start, in the core edition (docs/branches.md,
// "Editions").

import { HomeApp, StartApp } from "./contract.ts";

/** The start app, also once over the home app, which earlier versions of the core offered. */
export const OFFER = { app: StartApp, over: HomeApp } as const;
