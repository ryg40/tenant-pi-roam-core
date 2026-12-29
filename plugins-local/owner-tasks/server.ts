// The server side: the desk that follows the producers for the plugin's life, the list and the clicks for owners, and
// the notices of their devices.

import {
	type Context,
	defineFacet,
	type EpochMs,
	type FacetHost,
	forbidden,
	invalid,
	method,
	type PiRoamPrincipal,
	reportError,
	until,
	type Watchable,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import { admitOwner, ConfigFiles, configFile, ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { watchAgents } from "./agents.ts";
import { OwnerTasksFile, producersOf } from "./config.ts";
import { Desk, Refused } from "./desk.ts";
import { messages } from "./messages.ts";
import { type NoticeUses, tell, tellDone } from "./notices.ts";
import { Notices, Overview, OwnerTasks, Press, wantsAny } from "./own.ts";
import { ownerTasksPlugin } from "./plugin.ts";
import { areBrowserKeys, isPushService } from "./push.ts";
import { Store, serveStore } from "./store.ts";
import { serveWorker } from "./worker-route.ts";

/** The list, kept while the plugin runs and not only while a page shows it: the age and the notices need it. */
const Followed = ownerTasksPlugin.local("followed", {
	version: 1,
	params: {},
	members: { overview: Overview, press: method(Press) },
});

/** More sign-ins than a person has. */
const SIGN_INS_MAX = 1_000;

export default defineFacet((host: FacetHost<PiRoamPrincipal>, facet) => {
	facet.contribute(ConfigFiles, [OwnerTasksFile]);
	serveStore(host);
	serveWorker(host);

	host.serve(Followed, (_params, self) => {
		const overview = self.writable<Overview>({ kind: "list", sources: [], coordinators: [] });
		const settings = self.follow(configFile(self, OwnerTasksFile).attach);
		const store = self.get(Store, {});
		const signIns = self.get(SignIns, {});
		const uses: NoticeUses = {
			devices: (ctx) => store.devices(ctx),
			forgetDevice: (endpoint, ctx) => store.forgetDevice(endpoint, ctx),
			pushKeys: (ctx) => store.pushKeys(ctx),
			signedIn: async ({ person, signIn }, ctx) => {
				const { items } = await signIns.rows.ofPersonByLastUse.page({ person }, SIGN_INS_MAX, ctx);
				return items.find((one) => one.signIn === signIn)?.principal;
			},
			runtime: self.registry(ServerRuntime),
		};
		const seen = new Map<string, EpochMs>();
		const desk = new Desk({
			publish: (now) => overview.set(now),
			seen,
			fresh: async (keys, spaces, ctx) => {
				// Kept first: a stop between the two loses a notice, and never gives a second one.
				await store.see(
					[...keys].map(([key, at]) => ({ key, at })),
					ctx,
				);
				await tell("tasks", spaces, uses, ctx);
			},
		});
		self.onLive(async (ctx) => {
			for (const { key, at } of await store.seen(ctx)) seen.set(key, at);
			await whileSame(settings, ctx, async (now, during) => {
				const producers = producersOf(now);
				if (producers === undefined) overview.set({ kind: "unreadable" });
				else await desk.follow(producers, during);
			});
		});
		self.onLive((ctx) =>
			whileSame(store.agentsWanted, ctx, async (wanted, during) => {
				if (!wanted) return;
				await watchAgents(
					{
						blocked: (spaces) => tell("blocked", spaces, uses, during),
						done: (agents) => tellDone(agents, uses, during),
					},
					during,
				);
			}),
		);
		return {
			overview: self.derive([overview], ([now]) => now),
			press: async (press) => {
				try {
					await desk.press(press);
				} catch (error) {
					if (!(error instanceof Refused)) throw error;
					throw invalid("args", error.message, { message: messages.message("refused", error.why) });
				}
				return null;
			},
		};
	});

	host.serve(
		OwnerTasks,
		(_params, _principal, _admitted, self) => {
			const followed = self.get(Followed, {});
			return {
				overview: followed.overview,
				open: self.derive([followed.overview], ([now]) => openIn(now)),
				press: (press, ctx) => followed.press(press, ctx),
			};
		},
		{ admit: admitOwner },
	);

	host.serve(
		Notices,
		(_params, principal, _admitted, self) => {
			const store = self.get(Store, {});
			const ownDevice = async (endpoint: string, ctx: Context) => {
				const device = (await store.devices(ctx)).find((one) => one.endpoint === endpoint);
				return principal.kind === "person" && device?.person === principal.person ? device : undefined;
			};
			return {
				publicKey: async (ctx) => (await store.pushKeys(ctx)).publicKey,
				device: async ({ endpoint }, ctx) => {
					const device = await ownDevice(endpoint, ctx);
					// All browsers of a person share this object: the sign-in is that of the one that asks.
					const caller = ctx.principal ?? principal;
					// One that an ended sign-in turned on gets no notice any more, so its switches are off.
					if (caller.kind !== "person" || device?.signIn !== caller.signIn) return null;
					return device?.wants ?? null;
				},
				set: async ({ endpoint, wants, keys }, ctx) => {
					const caller = ctx.principal ?? principal;
					if (caller.kind !== "person" || caller.signIn === undefined) {
						throw forbidden("owner-tasks: a notice needs a person's sign-in", {
							message: messages.message("noSignIn"),
						});
					}
					if (keys === undefined || !wantsAny(wants)) {
						if ((await ownDevice(endpoint, ctx)) !== undefined) await store.forgetDevice(endpoint, ctx);
						return null;
					}
					if (!isPushService(endpoint) || !areBrowserKeys(keys)) {
						throw invalid("args", "owner-tasks: no push service", { message: messages.message("noPushService") });
					}
					const { person, signIn } = caller;
					await store.setDevice({ endpoint, person, signIn, wants, keys }, ctx);
					return null;
				},
			};
		},
		{ admit: admitOwner },
	);
});

/** Runs `run` for the value of `of`, and again for each new one once the run before has ended, until `ctx` ends. */
async function whileSame<T>(
	of: Watchable<T>,
	ctx: Context,
	run: (now: T, during: Context) => Promise<void>,
): Promise<void> {
	for (;;) {
		const now = of.value;
		const changed = new AbortController();
		const during = withAbortSignal(changed.signal, ctx);
		const running = run(now, during).catch((error) => {
			if (!during.abortSignal?.aborted) reportError("owner-tasks: the followers stopped", error, ctx);
		});
		try {
			await until(of, (next) => next !== now, ctx);
		} finally {
			changed.abort();
		}
		await running;
	}
}

/** The count of the open tasks; `null` while no producer has a link. */
function openIn(overview: Overview): number | null {
	if (overview.kind !== "list" || !overview.sources.some(({ link }) => link.kind === "live")) return null;
	return overview.coordinators.reduce((sum, { tasks }) => sum + tasks.length, 0);
}
