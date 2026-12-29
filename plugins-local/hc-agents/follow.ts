// Follows the local core for the plugin's life: a link, its snapshot and events, the machines, and a new link after a
// lost one. While there is no link there is no list.

import { type Context, type EpochMs, sleep } from "@earendil-works/pi-roam/v1";
import { CoreLink, LinkLost } from "./core-link.ts";
import { Mirror } from "./mirror.ts";
import type { Overview } from "./own.ts";
import { machinesOf, noticeOf, snapshotOf } from "./wire.ts";

/** How often the machines are read, as Herdr does: nothing on the event stream tells that one went away. */
const MACHINES_MS = 2_500;

/** The event stream has a heartbeat each 15 s: three missing ones mean that it is dead. */
const SILENT_MS = 45_000;

/** The changes of this time go to the page as one. A status event and its turn event come as a pair. */
const GATHER_MS = 100;

/** The wait before a new link: the first one, and the longest after repeated failures. */
const RETRY_MS = { first: 1_000, most: 2_000 };

/**
 * Follows the core until `ctx` ends; `publish` gets each new state of the list. `path` says where the core listens, for
 * each link anew: the next core can listen elsewhere.
 */
export async function followCore(
	path: () => string,
	publish: (overview: Overview) => void,
	ctx: Context,
): Promise<void> {
	const mirror = new Mirror();
	let wait = RETRY_MS.first;
	/** When the last working link was lost; failed tries after it change only the reason. */
	let since: EpochMs | undefined;
	const onLive = () => {
		wait = RETRY_MS.first;
		since = undefined;
	};
	for (;;) {
		const { why } = await followLink(path, mirror, publish, onLive, ctx);
		ctx.abortSignal?.throwIfAborted();
		since ??= Date.now() as EpochMs;
		publish({ kind: "lost", why, since });
		await sleep(wait, ctx);
		wait = Math.min(wait * 2, RETRY_MS.most);
	}
}

/** One link, from its start to its end; answers why it ended. */
async function followLink(
	path: () => string,
	mirror: Mirror,
	publish: (overview: Overview) => void,
	onLive: () => void,
	ctx: Context,
): Promise<LinkLost> {
	let link: CoreLink | undefined;
	let gathering: ReturnType<typeof setTimeout> | undefined;
	let heard = Date.now();
	const show = () => {
		gathering ??= setTimeout(() => {
			gathering = undefined;
			publish(mirror.overview());
		}, GATHER_MS);
	};
	const onEvent = (message: unknown) => {
		heard = Date.now();
		mirror.notice(noticeOf(message), heard);
		show();
	};
	const readAll = (from: CoreLink) =>
		from.subscribe((answer) => {
			heard = Date.now();
			const { seq, terminals } = snapshotOf(answer);
			mirror.snapshot(seq, terminals);
		});
	const readMachines = async (from: CoreLink) => mirror.machines(machinesOf(await from.call("machine.list", {})));
	try {
		link = await CoreLink.open(path(), onEvent, ctx.abortSignal);
		mirror.linked(link.name, link.id);
		await readAll(link);
		await readMachines(link);
		onLive();
		for (;;) {
			show();
			await link.wait(MACHINES_MS);
			if (Date.now() - heard > SILENT_MS) return new LinkLost("silent", "no heartbeat");
			if (await readMachines(link)) await readAll(link);
		}
	} catch (error) {
		return error instanceof LinkLost ? error : new LinkLost("protocol", String(error));
	} finally {
		clearTimeout(gathering);
		link?.close();
	}
}
