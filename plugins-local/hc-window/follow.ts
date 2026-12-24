// Follows the local core for the plugin's life: a link, its snapshot and events, the machines, the layout documents, and
// a new link after a lost one. After the file of the same name in `plugins-local/hc-agents`.

import { type Context, type EpochMs, reportError, sleep } from "@earendil-works/pi-roam/v1";
import { CoreLink, LinkLost } from "./core-link.ts";
import type { LayoutDocument } from "./layout.ts";
import { type Layouts, readLayout, type Source } from "./layouts.ts";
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
const RETRY_MS = { first: 1_000, most: 10_000 };

/** Follows the core at `path` until `ctx` ends; `publish` gets each new state of the view, `layouts` each link. */
export async function followCore(
	path: string,
	publish: (overview: Overview) => void,
	layouts: Layouts,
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
		const { why } = await followLink(path, mirror, publish, layouts, onLive, ctx);
		ctx.abortSignal?.throwIfAborted();
		since ??= Date.now() as EpochMs;
		publish({ kind: "lost", why, since });
		await sleep(wait, ctx);
		wait = Math.min(wait * 2, RETRY_MS.most);
	}
}

/** One link, from its start to its end; answers why it ended. */
async function followLink(
	path: string,
	mirror: Mirror,
	publish: (overview: Overview) => void,
	layouts: Layouts,
	onLive: () => void,
	ctx: Context,
): Promise<LinkLost> {
	let link: CoreLink | undefined;
	let gathering: ReturnType<typeof setTimeout> | undefined;
	let heard = Date.now();
	/** Whether a layout document changed since they were read, and what ends the wait for the next round early. */
	let changed = true;
	let wake = () => {};
	const show = () => {
		gathering ??= setTimeout(() => {
			gathering = undefined;
			publish(mirror.live());
		}, GATHER_MS);
	};
	const onEvent = (message: unknown) => {
		heard = Date.now();
		const notice = noticeOf(message);
		if (notice.kind === "document") {
			// The event names no machine, and nothing waits for the answer here: the next round reads them all.
			changed = true;
			wake();
			return;
		}
		mirror.notice(notice, heard);
		show();
	};
	const readAll = (from: CoreLink) =>
		from.subscribe((answer) => {
			heard = Date.now();
			mirror.snapshot(snapshotOf(answer));
		});
	/** Whether the writer of the layouts has this link: only once the terminals and the documents were read. */
	let linked = false;
	const source = (from: CoreLink): Source => ({
		core: from.id,
		call: (method, params) => from.callFar(method, params),
		documents: () => mirror.documentsToWrite(),
		terminals: () => mirror.terminals(),
		take: (document) => {
			mirror.setDocument(document);
			publish(mirror.live());
		},
	});
	const readMachines = async (from: CoreLink) => mirror.machines(machinesOf(await from.call("machine.list", {})));
	try {
		link = await CoreLink.open(path, onEvent, ctx.abortSignal);
		mirror.linked(link.name, link.id);
		await readAll(link);
		await readMachines(link);
		onLive();
		for (;;) {
			if (changed) {
				changed = false;
				const read = await documentsOf(link, mirror.connected(), mirror.documents, () => {
					changed = true;
				});
				mirror.setDocuments(read);
				if (!linked) {
					linked = true;
					layouts.linked(source(link));
				}
			}
			show();
			layouts
				.tend(Date.now())
				.catch((error: unknown) => reportError("hc-window: the layout could not be kept", error, ctx));
			const woken = new Promise<void>((resolve) => {
				wake = resolve;
			});
			// A change that came during the read above is read now, and so is a document that came too late.
			if (!changed) await Promise.race([link.wait(MACHINES_MS), woken]);
			if (Date.now() - heard > SILENT_MS) return new LinkLost("silent", "no heartbeat");
			if (await readMachines(link)) {
				await readAll(link);
				changed = true;
			}
		}
	} catch (error) {
		return error instanceof LinkLost ? error : new LinkLost("protocol", String(error));
	} finally {
		layouts.linked(undefined);
		clearTimeout(gathering);
		link?.close();
	}
}

/**
 * The layout documents of the local core and of `machines`. A core that gives none has the labels only. One that is too
 * slow keeps its document of `before`, and `onLate` asks for another read.
 */
async function documentsOf(
	link: CoreLink,
	machines: readonly string[],
	before: readonly LayoutDocument[],
	onLate: () => void,
): Promise<LayoutDocument[]> {
	const read = async (machine: string | undefined): Promise<LayoutDocument> => {
		try {
			return await readLayout((method, params) => link.callFar(method, params), machine);
		} catch (error) {
			if (error instanceof LinkLost && error.why === "silent") {
				onLate();
				return before.find((one) => one.machine === machine) ?? { machine, version: undefined, value: undefined };
			}
			// Away again, or older than documents. A link that is lost shows in the next wait.
			return { machine, version: undefined, value: undefined };
		}
	};
	return await Promise.all([undefined, ...machines].map(read));
}
