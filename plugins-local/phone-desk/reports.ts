// Empty report source placeholder; reports are shown as `kind: "terminal"` until owner-tasks supports atomic send and receipt.

import type { Ctx } from "@earendil-works/pi-roam/v1";
import type { Source, SourceSnapshot } from "./source.ts";

/** Creates the coordinator report source. */
export function createReportsSource(): Source {
	return {
		name: "reports",
		timeouts: { prepareMs: 15_000, sendMs: 30_000, lookMs: 15_000 },
		async follow(told: (now: SourceSnapshot) => void, ctx: Ctx) {
			told({ ready: true, open: [], ended: [] });
			const s = ctx.abortSignal;
			if (s && !s.aborted) await new Promise<void>((r) => s.addEventListener("abort", () => r(), { once: true }));
		},
		prepare: async () => ({ kind: "refused", why: "terminal" }),
		send: async () => ({ kind: "refused", why: "terminal" }),
		look: async () => ({ kind: "unknown" }),
	};
}
