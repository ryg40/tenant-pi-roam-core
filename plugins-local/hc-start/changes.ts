// The changes of one terminal, and of a tab. Each reads what it changes again first and does nothing when that is no
// longer as the page showed it.

import { isPlainShell, machineOf, readBoard, runningOf, sameRunning } from "./board.ts";
import { type Call, CoreRefusal, checkCore, coreOf, type Json, json, list, text, withCore } from "./core.ts";
import { localId, newTabId } from "./launch.ts";
import {
	blockAt,
	changeLayout,
	hasKnownTab,
	holdsMore,
	type Layout,
	layoutOf,
	panesOf,
	spacesOf,
	withName,
	withoutPane,
	withPaneIn,
	withTabName,
} from "./layout.ts";
import {
	type Changed,
	type CloseOrder,
	type CloseTabOrder,
	freshOrderId,
	type MoveOrder,
	type PinOrder,
	type RenameOrder,
	type RenameTabOrder,
	type SeenOrder,
	type ShellClosed,
	type ShellCloseOrder,
	sameNames,
	type Why,
} from "./own.ts";
import { refused, refusedBy } from "./starts.ts";

const CHANGED: Changed = { kind: "changed" };

/** Puts the pin of Herdr on it or takes it off. */
export const pin = ({ pinned, ...shown }: PinOrder): Promise<Changed> =>
	onTerminal(shown, async (call) => {
		await call("terminal.label", { terminal: shown.address, labels: { "herdr.pinned": pinned ? "1" : "" } });
		return CHANGED;
	});

/** Marks the turn that the page showed as looked at. */
export const markSeen = ({ turn, ...shown }: SeenOrder): Promise<Changed> =>
	onTerminal(shown, async (call, record) => {
		if (record.turn !== turn) return refused("changed");
		await call("terminal.label", { terminal: shown.address, labels: { "herdr.seen": `${turn}` } });
		return CHANGED;
	});

/**
 * Ends its program when all that the question named is still so. hc ends the helpers that depend on it too. hc has no
 * kill with a condition and lists a new program a moment late: a change in that moment is not seen.
 */
export const close = (order: CloseOrder): Promise<Changed> =>
	onTerminal(order, async (call) => {
		if (order.names === "all") {
			const { terminals } = await call("terminal.list", {});
			const records = list(terminals).map(json);
			const record = records.find((one) => one.address === order.address);
			if (record?.state !== "live" || record.created_ms !== order.created) return refused("gone");
			if (!sameRunning(runningOf(record, records), order)) return refused("changed");
		}
		await call("terminal.kill", { terminal: order.address });
		return CHANGED;
	});

/**
 * Ends the terminal that the page showed without a question, when a plain shell is all that ends. hc says it just before
 * the end; it lists a new program a moment late, as for `close`.
 */
export async function closeShell({ address, created }: ShellCloseOrder): Promise<ShellClosed> {
	try {
		return await withCore(async (call) => {
			const { terminals } = await call("terminal.list", {});
			// Not from the list: this answer comes from the machine of the terminal.
			const record = await call("terminal.get", { terminal: address });
			if (record.state !== "live" || record.created_ms !== created) return refused("gone");
			if (!isPlainShell(record) || runningOf(record, list(terminals).map(json)).helpers.length > 0)
				return { kind: "asks" };
			await call("terminal.kill", { terminal: address });
			return CHANGED;
		});
	} catch (error) {
		if (error instanceof CoreRefusal && error.kind === "not_found") return refused("gone");
		return refusedBy(error);
	}
}

/**
 * Ends the terminals of a tab when they are exactly those that the question named, each as it was named. Each one is
 * read again just before its end: when one changed after the first ones ended, it and the rest stay.
 */
export async function closeTab({ tab, terminals: orders }: CloseTabOrder): Promise<Changed> {
	try {
		const { terminals } = await withCore(readBoard);
		const inside = terminals.filter((terminal) => terminal.tab === tab);
		const named = orders.every((order) => {
			const now = inside.find(({ address, created }) => address === order.address && created === order.created);
			return now !== undefined && (order.names === "terminal" || sameRunning(now, order));
		});
		const addresses = orders.map(({ address }) => address);
		if (!named || !sameNames(addresses, [...new Set(inside.map(({ address }) => address))]))
			return refused("changed");
		// A helper ends with the terminal that started it. Ended before that one, it would be a change of it.
		const helpers = new Set(inside.flatMap((terminal) => terminal.helpers));
		for (const order of orders) {
			if (helpers.has(order.address)) continue;
			const ended = await close(order);
			if (ended.kind === "refused" && ended.why !== "gone") return ended;
		}
		return CHANGED;
	} catch (error) {
		return refusedBy(error);
	}
}

/** Names a tab in Herdr's layout, or in the labels of its terminals while no Herdr window has made it yet. */
export async function renameTab({ tab, name }: RenameTabOrder): Promise<Changed> {
	const machine = machineOf(tab);
	const id = localId(tab, machine);
	try {
		return await withCore(async (call) => {
			const core = await coreOf(call, machine);
			let placed = false;
			const change = (layout: Layout) => {
				placed = spacesOf(layout).some(({ tabs }) => list(tabs).some((one) => json(one).id === id));
				return placed ? withTabName(layout, id, name.trim()) : undefined;
			};
			await changeLayout(call, machine, change, { core, layout: undefined });
			if (placed) return CHANGED;
			const { terminals } = await call("terminal.list", {});
			const labeled = list(terminals)
				.map(json)
				.filter(({ address, labels }) => machineOf(text(address)) === machine && json(labels)["herdr.tab"] === id);
			for (const { address } of labeled) await label(call, text(address), core, { "herdr.tab.name": name.trim() });
			return labeled.length === 0 ? refused("place") : CHANGED;
		});
	} catch (error) {
		if (error instanceof CoreRefusal && error.kind === "conflict") return refused("conflict");
		return refusedBy(error);
	}
}

/**
 * Names its tab when it is alone there, else its pane. hc has no name to change: Herdr keeps both in its layout. A tab
 * that no Herdr window has made yet takes its name from a label.
 */
export const rename = ({ tab, name, ...shown }: RenameOrder): Promise<Changed> =>
	onMachine(shown, async (call, record, core) => {
		const { address } = shown;
		const machine = machineOf(address);
		const wanted = localId(tab, machine);
		let result: Changed = CHANGED;
		let placed = true;
		const change = (layout: Layout) => {
			const pane = panesOf(layout).get(localId(address, machine));
			placed = pane !== undefined;
			result = pane === undefined || pane.tab === wanted ? CHANGED : refused("changed");
			return pane === undefined || pane.tab !== wanted ? undefined : withName(layout, pane, name.trim());
		};
		await changeLayout(call, machine, change, { core, layout: undefined });
		if (placed) return result;
		const labeled = text(json(record.labels)["herdr.tab"]);
		if (labeled === "") return refused("no-place");
		if (labeled !== wanted) return refused("changed");
		await label(call, address, core, { "herdr.tab.name": name.trim() });
		return CHANGED;
	});

/**
 * Moves it to a tab of a space on its machine; `toTab: null` is a new tab. The labels get the new place first, then its
 * pane leaves the shared layout. A Herdr window then finds a terminal without a pane and places it by its labels, with
 * its own rules. Only a pane that holds something more, as of a newer Herdr, goes to the new place here: a new pane would
 * not have it.
 */
export const move = ({ tab, toSpace, toTab, ...shown }: MoveOrder): Promise<Changed> =>
	onMachine(shown, async (call, record, core) => {
		const { address } = shown;
		const machine = machineOf(address);
		if (machineOf(toSpace) !== machine || (toTab !== null && machineOf(toTab) !== machine)) return refused("machine");
		const from = localId(tab, machine);
		const to = { space: localId(toSpace, machine), tab: toTab === null ? undefined : localId(toTab, machine) };
		const { terminals } = await call("terminal.list", {});
		const others = list(terminals)
			.map(json)
			.filter((one) => one.address !== address && machineOf(text(one.address)) === machine);
		const layout = await layoutOf(call, machine);
		if (!isPlace(to, spacesOf(layout), others)) return refused("place");

		const labels = json(record.labels);
		const pane = panesOf(layout).get(localId(address, machine));
		if ((pane?.tab ?? text(labels["herdr.tab"])) !== from) return refused("changed");
		if (to.tab === from) return refused("alone");
		const mates = others.some((one) => text(json(one.labels)["herdr.tab"]) === from);
		if (to.tab === undefined && (pane?.space ?? labels["herdr.space"]) === to.space && (pane?.alone ?? !mates))
			return refused("alone");
		if (pane?.loses !== undefined) return refused(pane.loses);
		if (!hasKnownTab(layout, from)) return refused("newer");
		// The space goes away with its last pane, and its name with it. Others that no window has placed still need it.
		if (
			pane !== undefined &&
			!list(withoutPane(layout, pane).spaces).some((one) => json(one).id === pane.space) &&
			others.some((one) => json(one.labels)["herdr.space"] === pane.space)
		)
			return refused("not-placed");

		const placed = {
			"herdr.space": to.space,
			"herdr.tab": to.tab ?? newTabId({ id: freshOrderId() }),
			"herdr.tab.name": "",
			"herdr.split": to.tab === undefined ? "" : "auto",
		};
		// `where` is the old place in words: by it the kit would make this terminal the coordinator of the new space. A
		// refused move does not give it back: another move may have won meanwhile, and no label is better than a wrong one.
		await label(call, address, core, { ...placed, where: "" });
		const back = () =>
			label(call, address, core, Object.fromEntries(Object.keys(placed).map((name) => [name, text(labels[name])])));
		let why: Why | undefined;
		const change = (now: Layout) => {
			const at = panesOf(now).get(localId(address, machine));
			why = hasKnownTab(now, from) ? undefined : "newer";
			if (at === undefined) return undefined;
			if (at.tab !== from) why = "changed";
			else why ??= at.loses;
			if (why !== undefined) return undefined;
			const rest = withoutPane(now, at);
			const block = blockAt(now, at);
			if (!holdsMore(block)) return rest;
			const place = { space: to.space, tab: placed["herdr.tab"], isNew: to.tab === undefined };
			const next = withPaneIn({ ...now, value: rest }, place, block);
			if (next === undefined) why = "not-placed";
			return next;
		};
		try {
			await changeLayout(call, machine, change, { core, layout: undefined });
		} catch (error) {
			if (error instanceof CoreRefusal) await back();
			throw error;
		}
		if (why === undefined) return CHANGED;
		await back();
		return refused(why);
	});

/** Whether a space, and a tab in it, is in the layout or in the labels of a live terminal. */
function isPlace(
	to: { readonly space: string; readonly tab: string | undefined },
	spaces: readonly Json[],
	others: readonly Json[],
): boolean {
	const space = spaces.find(({ id }) => id === to.space);
	const labeled = others.map(({ labels }) => json(labels)).filter((labels) => labels["herdr.space"] === to.space);
	if (to.tab === undefined) return space !== undefined || labeled.length > 0;
	return (
		list(space?.tabs).some((tab) => json(tab).id === to.tab) ||
		labeled.some((labels) => labels["herdr.tab"] === to.tab)
	);
}

/** The terminal as the page showed it. */
type Shown = { readonly address: string; readonly created: number };

/** Runs `change` with the terminal's record when it is still the one that the page showed, and lives. */
const onTerminal = (shown: Shown, change: (call: Call, record: Json) => Promise<Changed>): Promise<Changed> =>
	answered(async (call) => change(call, await recordOf(call, shown)));

/**
 * The same for a change that goes on by the name of its machine. `core`: whose name that was before the terminal was
 * read (`coreOf`), so a computer that gets the name later is not taken for the one with that terminal.
 */
const onMachine = (
	shown: Shown,
	change: (call: Call, record: Json, core: string | null | undefined) => Promise<Changed>,
): Promise<Changed> =>
	answered(async (call) => {
		const core = await coreOf(call, machineOf(shown.address));
		return await change(call, await recordOf(call, shown), core);
	});

/** The record of a terminal that lives and is the one of the page; refused as hc does it when there is none. */
async function recordOf(call: Call, { address, created }: Shown): Promise<Json> {
	const record = await call("terminal.get", { terminal: address });
	if (record.state === "live" && record.created_ms === created) return record;
	throw new CoreRefusal("not_found", "another terminal, or an ended one");
}

/** Runs `work`; what the core refuses is its answer. */
async function answered(work: (call: Call) => Promise<Changed>): Promise<Changed> {
	try {
		return await withCore(work);
	} catch (error) {
		if (error instanceof CoreRefusal && error.kind === "not_found") return refused("gone");
		if (error instanceof CoreRefusal && error.kind === "conflict") return refused("conflict");
		return refusedBy(error);
	}
}

/** Sets labels of a terminal while its machine is still the computer `core`. */
async function label(call: Call, address: string, core: string | null | undefined, labels: Json): Promise<void> {
	await checkCore(call, machineOf(address), core);
	await call("terminal.label", { terminal: address, labels });
}
