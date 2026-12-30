// Work that belongs to one value: it ends when the value changes, and begins again for the new one.

import { type Context, reportError, until, type Watchable, withAbortSignal } from "@earendil-works/pi-roam/v1";

/** Runs `run` for the value of `of`, and again for each new one once the run before has ended, until `ctx` ends. */
export async function whileSame<T>(
	of: Watchable<T>,
	ctx: Context,
	run: (now: T, during: Context) => Promise<void>,
): Promise<void> {
	for (;;) {
		const now = of.value;
		const changed = new AbortController();
		const during = withAbortSignal(changed.signal, ctx);
		const running = run(now, during).catch((error) => {
			if (!during.abortSignal?.aborted) reportError("jira-board: a reader stopped", error, ctx);
		});
		try {
			await until(of, (next) => next !== now, ctx);
		} finally {
			changed.abort();
		}
		await running;
	}
}
