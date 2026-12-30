// Follows what another plugin of this Pi says, and never waits for that plugin: one that is switched off, or not there,
// is an answer too.

import {
	BACKGROUND_CONTEXT,
	type Context,
	type FollowAttach,
	type JsonValue,
	type Reference,
	type Watchable,
} from "@earendil-works/pi-roam/v1";

/** What is held of the other plugin. */
type Other<T> = Pick<Reference<never>, "state" | "release"> & { readonly said: Pick<Watchable<T>, "watch"> };

/** Follows `said` of what `hold` holds. `without`: the value while the plugin says nothing, and whether it is off. */
export const followOther =
	<T extends JsonValue, V extends JsonValue>(
		hold: (ctx: Context) => Other<T>,
		without: (isOff: boolean) => V,
	): FollowAttach<T | V> =>
	async (observer) => {
		const other = hold(BACKGROUND_CONTEXT);
		const stop = new AbortController();
		const ctx = { ...BACKGROUND_CONTEXT, abortSignal: stop.signal };
		let said: { readonly value: T } | undefined;
		const now = (): T | V => {
			const { value: state } = other.state;
			if (state.kind === "live") return said === undefined ? without(false) : said.value;
			return without(state.kind === "ended" || (state.kind === "failed" && state.cause.kind === "waiting"));
		};
		const tell = () => {
			const value = now();
			observer.advance({ kind: "value", value, ops: [["r", value]], retired: false }, BACKGROUND_CONTEXT);
		};
		const states = await other.state.watch(ctx);
		states.start(async () => tell());
		// It waits until the plugin has a value, and stays through its restarts.
		void other.said.watch(ctx).then(
			(watch) => {
				said = { value: watch.value };
				tell();
				watch.start(async (call) => {
					if (call.kind !== "value") return;
					said = { value: call.value };
					tell();
				});
			},
			() => undefined,
		);
		return {
			value: now(),
			detach: () => {
				stop.abort();
				other.release();
			},
		};
	};
