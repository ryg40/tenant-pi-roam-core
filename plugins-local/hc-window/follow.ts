// Follows the local core for the plugin's life: a link, its snapshot and events, the machines, the layout documents, and
// a new link after a lost one. After the file of the same name in `plugins-local/hc-agents`.

import { type Context, type EpochMs, reportError, sleep } from "@earendil-works/pi-roam/v1";
import { CoreLink, CoreRefusal, LinkLost } from "./core-link.ts";
import { type LayoutDocument, withoutDocument } from "./layout.ts";
import { type Layouts, readLayout, type Source } from "./layouts.ts";
import { Mirror } from "./mirror.ts";
import type { Live, Overview } from "./own.ts";
import { machinesOf, noticeOf, snapshotOf } from "./wire.ts";

/** How often the machines are read, as Herdr does: nothing on the event stream tells that one went away. */
const MACHINES_MS = 2_500;

/** The event stream has a heartbeat each 15 s: three missing ones mean that it is dead. */
const SILENT_MS = 45_000;

/** The changes of this time go to the page as one. A status event and its turn event come as a pair. */
const GATHER_MS = 100;

/** The wait before a new link: the first one, and the longest after repeated failures. */
const RETRY_MS = { first: 1_000, most: 10_000 };

/** Terminal lifecycle events that go to the page at once, without waiting for `GATHER_MS`. */
const IMMEDIATE: ReadonlySet<string> = new Set(["created", "restarted", "finished", "removed"]);

/** Frequent events that `Mirror` reflects: coalesced over `GATHER_MS`. Any other event type is ignored. */
const GATHERED: ReadonlySet<string> = new Set(["status", "turn", "title", "foreground", "labels"]);

/** The refusals of a document that stay: that core is older than documents. Every other one can pass. */
const NO_DOCUMENTS: ReadonlySet<string> = new Set(["needs_update", "unknown_method"]);

/**
 * Follows the core until `ctx` ends; `publish` gets each new state of the view, `layouts` each link. `path` says where the
 * core listens, for each link anew: the next core can listen elsewhere.
 * `pause` waits before a new link, at most as long as it is asked to.
 */
export async function followCore(
	path: () => string,
	publish: (overview: Overview) => void,
	layouts: Layouts,
	ctx: Context,
	pause: (ms: number) => Promise<void> = (ms) => sleep(ms, ctx),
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
		await pause(wait);
		wait = Math.min(wait * 2, RETRY_MS.most);
	}
}

/** One link, from its start to its end; answers why it ended. */
async function followLink(
	path: () => string,
	mirror: Mirror,
	publish: (overview: Overview) => void,
	layouts: Layouts,
	onLive: () => void,
	ctx: Context,
): Promise<LinkLost> {
	let link: CoreLink | undefined;
	let gathering: ReturnType<typeof setTimeout> | undefined;
	let heard = Date.now();
	let stopped = false;
	/** Whether the first view of this link is out: it has the layout of each connected machine, as far as one came. */
	let linked = false;
	/** The last live view handed to `publish` on this link: skips equal views at rest or after no-op events. */
	let lastLive: Live | undefined;
	/** The machines whose changed document is being read. */
	const reading = new Set<string | undefined>();
	/** The machines whose document changed since its read began, and those to ask again in the next round. */
	const dirty = new Set<string | undefined>();
	const late = new Set<string | undefined>();

	const emit = () => {
		if (stopped) return;
		const next = mirror.live();
		if (lastLive !== undefined && sameLive(lastLive, next)) return;
		lastLive = next;
		publish(next);
	};
	const showNow = () => {
		if (stopped || !linked) return;
		if (gathering !== undefined) {
			clearTimeout(gathering);
			gathering = undefined;
		}
		emit();
	};
	const show = () => {
		if (stopped || !linked) return;
		gathering ??= setTimeout(() => {
			gathering = undefined;
			emit();
		}, GATHER_MS);
	};
	const tend = () => {
		if (stopped || !linked) return;
		layouts
			.tend(Date.now())
			.catch((error: unknown) => reportError("hc-window: the layout could not be kept", error, ctx));
	};

	/** Reads the document of `machine` (`undefined`: local). The answer counts only while the same machine has the name. */
	const readOnce = async (from: CoreLink, machine: string | undefined): Promise<void> => {
		dirty.delete(machine);
		late.delete(machine);
		const id = mirror.idOf(machine);
		if (id === undefined) return;
		const document = await readOne(from, machine);
		if (stopped || mirror.idOf(machine) !== id) return;
		if (document === undefined) late.add(machine);
		mirror.setDocument(document ?? withoutDocument(machine));
	};

	/** Reads the document of `machine` and shows it, again while it changes. It waits for no other machine. */
	const readChanged = async (from: CoreLink, machine: string | undefined): Promise<void> => {
		dirty.add(machine);
		if (reading.has(machine)) return;
		reading.add(machine);
		try {
			while (dirty.has(machine)) {
				await readOnce(from, machine);
				showNow();
				tend();
			}
		} catch (error) {
			// A lost link ends the wait for the next round too.
			if (!(error instanceof LinkLost)) reportError("hc-window: a layout could not be read", error, ctx);
		} finally {
			reading.delete(machine);
		}
	};

	/** Reads the document of each connected machine that has none here. */
	const readUnread = async (from: CoreLink) => {
		const unread = [undefined, ...mirror.connected()].filter((machine) => !mirror.hasDocument(machine));
		await Promise.all(unread.map((machine) => readOnce(from, machine)));
	};

	const onEvent = (message: unknown) => {
		if (stopped) return;
		heard = Date.now();
		const notice = noticeOf(message);
		if (notice.kind === "document") {
			// The event names no machine: each one is read, by itself, so this computer shows at once.
			for (const machine of [undefined, ...mirror.connected()])
				if (link !== undefined) void readChanged(link, machine);
			return;
		}
		if (notice.kind === "other") return;
		mirror.notice(notice, heard);
		if (notice.kind === "snapshot") show();
		else if (IMMEDIATE.has(notice.type)) showNow();
		else if (GATHERED.has(notice.type)) show();
	};
	const readAll = (from: CoreLink) =>
		from.subscribe((answer) => {
			heard = Date.now();
			mirror.snapshot(snapshotOf(answer));
		});
	const source = (from: CoreLink): Source => ({
		core: from.id,
		call: (method, params) => from.callFar(method, params),
		documents: () => mirror.documentsToWrite(),
		terminals: () => mirror.terminals(),
		idOf: (machine) => mirror.idOf(machine),
		take: (document) => {
			if (stopped) return;
			mirror.setDocument(document);
			showNow();
		},
	});
	const readMachines = async (from: CoreLink) => mirror.machines(machinesOf(await from.call("machine.list", {})));
	try {
		link = await CoreLink.open(path(), onEvent, ctx.abortSignal);
		mirror.linked(link.name, link.id);
		// The machines first: one that is replaced between the two has another id in the next round, and is read again.
		await readMachines(link);
		await readAll(link);
		onLive();
		// The page takes what is not in the first view for gone, so that view waits for each machine (`callFar`: 10 s).
		await readUnread(link);
		linked = true;
		layouts.linked(source(link));
		showNow();
		tend();
		for (;;) {
			await link.wait(MACHINES_MS);
			if (Date.now() - heard > SILENT_MS) return new LinkLost("silent", "no heartbeat");
			if (await readMachines(link)) {
				// The layouts first: a machine shows from the snapshot on, and then in its place at once.
				await readUnread(link);
				await readAll(link);
			}
			showNow();
			for (const machine of [...late]) void readChanged(link, machine);
			tend();
		}
	} catch (error) {
		return error instanceof LinkLost ? error : new LinkLost("protocol", String(error));
	} finally {
		stopped = true;
		layouts.linked(undefined);
		clearTimeout(gathering);
		link?.close();
	}
}

/** Whether two live views hold the exact same content (`Mirror` reuses unchanged rows, `spaces` and `ended`). */
function sameLive(a: Live, b: Live): boolean {
	return (
		a.spaces === b.spaces &&
		a.ended === b.ended &&
		a.terminals.length === b.terminals.length &&
		a.terminals.every((one, index) => one === b.terminals[index]) &&
		a.machines.length === b.machines.length &&
		a.machines.every((one, index) => one.name === b.machines[index]!.name && one.state === b.machines[index]!.state)
	);
}

/** Reads the layout document of `machine` (`undefined`: the local core); `undefined`: no answer for now. */
async function readOne(link: CoreLink, machine: string | undefined): Promise<LayoutDocument | undefined> {
	try {
		return await readLayout((method, params) => link.callFar(method, params), machine);
	} catch (error) {
		if (error instanceof CoreRefusal) return NO_DOCUMENTS.has(error.kind) ? withoutDocument(machine) : undefined;
		if (error instanceof LinkLost && error.why === "silent") return undefined;
		throw error;
	}
}
