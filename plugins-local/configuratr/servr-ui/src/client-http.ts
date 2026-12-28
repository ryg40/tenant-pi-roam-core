// Stands in for servr's `lib/client/http.ts`. No HTTP call happens inside the shadow root; `source` binds each call to its mount.

import type { Source } from "./types.ts";

export type RequestOptions = { readonly source?: Source; readonly signal?: AbortSignal; readonly afterSave?: boolean };
