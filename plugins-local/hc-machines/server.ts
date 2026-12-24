// The server side: the machines for owners, read while a page shows them, and the calls that connect, rename and forget.

import {
	arr,
	type Context,
	defineFacet,
	type EpochMs,
	type FacetHost,
	method,
	nullable,
	obj,
	oneOf,
	type PiRoamPrincipal,
	sleep,
	str,
} from "@earendil-works/pi-roam/v1";
import { admitOwner } from "@earendil-works/pi-roam/v1/server";
import { connect, forget, refused, rename } from "./changes.ts";
import { CoreLost, CoreRefusal, withCore } from "./core.ts";
import { keptOverview, readOverview } from "./overview.ts";
import { Attempt, Changed, Connected, ForgetOrder, HcMachines, HostOrder, Overview, RenameOrder } from "./own.ts";
import { hcMachinesPlugin } from "./plugin.ts";
import { sshHosts } from "./ssh-config.ts";

/**
 * The one value of the reader's parameter. It names nothing: Chord keeps a `local` without parameters as long as the
 * server runs, and one with parameters ends with its last holder. So hc is not read while no page shows the machines.
 */
const WHILE_HELD = { reads: "while-held" } as const;

/** The machines, read once for all owners' pages. */
const Reader = hcMachinesPlugin.local("reader", {
	version: 1,
	params: { reads: oneOf(WHILE_HELD.reads) },
	members: { overview: Overview, refresh: method() },
});

/** The last try to connect a machine. It has no loop, and outlives the page that started it. */
const Attempts = hcMachinesPlugin.local("attempts", {
	version: 1,
	params: {},
	members: {
		attempt: nullable(Attempt),
		connect: method(HostOrder, Connected),
		dismiss: method(),
		/** Clears a failed try when its target is in the list now and was not there at the try. */
		listed: method(obj({ targets: arr(str()) })),
	},
});

/** The changes of a machine. Without parameters, so a call to hc outlives its page, and the next page does not wait for it. */
const Desk = hcMachinesPlugin.local("desk", {
	version: 1,
	params: {},
	members: { rename: method(RenameOrder, Changed), forget: method(ForgetOrder, Changed) },
});

/** How often the machines are read while a page shows them. */
const AGAIN_MS = 2_000;

export default defineFacet((host: FacetHost<PiRoamPrincipal>) => {
	host.serve(Reader, (_params, own) => {
		const overview = own.writable<Overview>({ kind: "reading" });
		const attempts = own.get(Attempts, {});
		let reading: Promise<void> | undefined;
		let again = false;
		const readOnce = async () => {
			do {
				again = false;
				overview.set(await read(overview.value));
			} while (again);
		};
		const refresh = () => {
			reading ??= readOnce().finally(() => {
				reading = undefined;
			});
			return reading;
		};
		own.onLive(async (ctx) => {
			for (;;) {
				await refresh();
				if (overview.value.kind === "live" && attempts.attempt.value?.kind === "failed")
					await attempts.listed({ targets: overview.value.machines.map(({ target }) => target) }, ctx);
				await sleep(AGAIN_MS, ctx);
			}
		});
		return {
			overview: own.derive([overview], ([now]) => now),
			refresh: async () => {
				// A read that is under way can be older than the change that asks for this one.
				again = true;
				await refresh();
				return null;
			},
		};
	});

	host.serve(Attempts, (_params, own) => {
		const attempt = own.writable<Attempt | null>(null);
		/** Whether the target of the failed try was missing in hc's list at the try. */
		let wasNew = false;
		return {
			attempt: own.derive([attempt], ([now]) => now),
			connect: async ({ host: to }) => {
				if (attempt.value?.kind === "connecting") return refused("busy");
				attempt.set({ kind: "connecting", host: to, at: Date.now() as EpochMs });
				let failed: Attempt | null = null;
				try {
					const { ended, isNew } = await connect(to);
					wasNew = isNew;
					if (ended.kind === "refused")
						failed = { kind: "failed", host: to, at: Date.now() as EpochMs, refusal: ended };
					return ended;
				} finally {
					attempt.set(failed);
				}
			},
			dismiss: async () => {
				if (attempt.value?.kind === "failed") attempt.set(null);
				return null;
			},
			listed: async ({ targets }) => {
				if (wasNew && attempt.value?.kind === "failed" && targets.includes(attempt.value.host)) attempt.set(null);
				return null;
			},
		};
	});

	host.serve(Desk, () => ({ rename: (order) => rename(order), forget: (order) => forget(order) }));

	host.serve(
		HcMachines,
		(_params, _principal, _admitted, own) => {
			const reader = own.get(Reader, WHILE_HELD);
			const attempts = own.get(Attempts, {});
			const desk = own.get(Desk, {});
			/** The page has the new list when the call that changed it answers. */
			const then = async <T>(done: Promise<T>, ctx: Context) => {
				const result = await done;
				await reader.refresh(ctx);
				return result;
			};
			return {
				overview: reader.overview,
				attempt: attempts.attempt,
				hosts: () => sshHosts(),
				connect: (order, ctx) => then(attempts.connect(order, ctx), ctx),
				dismiss: (ctx) => attempts.dismiss(ctx),
				rename: (order, ctx) => then(desk.rename(order, ctx), ctx),
				forget: (order, ctx) => then(desk.forget(order, ctx), ctx),
			};
		},
		{ admit: admitOwner },
	);
});

/** The next state after `before`. */
async function read(before: Overview): Promise<Overview> {
	try {
		return keptOverview(before, await withCore(readOverview));
	} catch (error) {
		if (!(error instanceof CoreLost || error instanceof CoreRefusal)) throw error;
		const why = error instanceof CoreLost ? error.why : "protocol";
		const since = before.kind === "lost" ? before.since : (Date.now() as EpochMs);
		return before.kind === "lost" && before.why === why ? before : { kind: "lost", why, since };
	}
}
