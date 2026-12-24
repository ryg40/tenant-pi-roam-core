// Starts a terminal for an order of the owner. The order's id goes into a label of the terminal, so a second call with it
// finds the terminal that hc lists, also after a restart of the Pi (README, "How a terminal starts": what stays open).

import { readlink } from "node:fs/promises";
import { machineOf, readBoard } from "./board.ts";
import type { ProgramSetting } from "./config.ts";
import { type Call, CoreLost, CoreRefusal, type Json, json, list, runOn, text, withCore } from "./core.ts";
import { folderOf, launchLabel, localId, newTabId, runParams } from "./launch.ts";
import {
	blockAt,
	changeLayout,
	isKnown,
	isNamed,
	type Layout,
	newBlock,
	panesOf,
	withoutPane,
	withPaneBeside,
	withTabAfter,
} from "./layout.ts";
import type { Programs, ShellOrder, Started, StartOrder, Why } from "./own.ts";
import { runOf } from "./programs.ts";

/** A call that did nothing, with the reason for the owner. */
export const refused = (why: Why, detail = "") => ({ kind: "refused", why, detail }) as const;

/** What `error` of the core says to the owner; an error of this plugin's own code goes on. */
export function refusedBy(error: unknown) {
	if (error instanceof CoreRefusal) return refused("refused", error.message);
	if (error instanceof CoreLost) return refused(error.why === "no-core" ? "no-core" : "unknown", error.message);
	throw error;
}

/** How many of the last orders are remembered. */
const REMEMBERED = 200;

/** The program of an order and how to find its choices. */
export type Offer = {
	readonly settings: readonly ProgramSetting[];
	readonly programs: (machine: string | null) => Promise<Programs>;
	/** The data folder of the Pi. */
	readonly dataDir: string;
};

/** The starts of this server. */
export class Starts {
	readonly #orders = new Map<string, Promise<Started>>();

	/** Starts what `order` says; a second call with its id answers what became of the first. */
	start(order: StartOrder, offer: Offer): Promise<Started> {
		return this.#once(order, () => startOnce(order, offer));
	}

	/** Starts a shell beside a terminal or in a new tab, in its folder of now; a second call as for `start`. */
	startShell(order: ShellOrder): Promise<Started> {
		return this.#once({ id: order.id, machine: machineOf(order.beside) }, () => startBeside(order));
	}

	async #once(order: Launch, start: () => Promise<Started>): Promise<Started> {
		const earlier = this.#orders.get(order.id);
		if (earlier === undefined) {
			const starting = start();
			this.#orders.set(order.id, starting);
			for (const id of this.#orders.keys()) if (this.#orders.size > REMEMBERED) this.#orders.delete(id);
			return await starting;
		}
		const ended = await earlier;
		if (ended.kind === "started" || ended.why !== "unknown") return ended;
		// hc gave no answer then. The terminal may be there; it is looked for, and never started again.
		const address = await withCore((call) => startedBy(call, order)).catch(() => undefined);
		return address === undefined ? ended : { kind: "started", address };
	}
}

/** What finds the terminal of a start again. */
type Launch = Pick<StartOrder, "id" | "machine">;

/** A shell offers no choices. */
const SHELL: Offer = {
	settings: [],
	programs: async () => ({ kind: "read", programs: [], left: [] }),
	dataDir: "",
};

async function startBeside({ id, beside, side }: ShellOrder): Promise<Started> {
	const machine = machineOf(beside);
	try {
		const found = await withCore(async (call) => {
			const { terminals } = await readBoard(call);
			const terminal = terminals.find(({ address }) => address === beside);
			return terminal && { ...terminal, folder: await folderNow(await call("terminal.get", { terminal: beside })) };
		});
		if (found === undefined) return refused("gone");
		const { space, tab, folder } = found;
		if (space === "" || tab === "") return refused("place");
		const order = { id, machine, space, folder, program: "shell", model: null, level: null, name: "" };
		return side === "tab"
			? await startOnce({ ...order, tab: null, split: "auto", beside: null }, SHELL, { address: beside, tab })
			: await startOnce({ ...order, tab, split: side, beside }, SHELL);
	} catch (error) {
		// Nothing was started yet: `startOnce` answers its own errors.
		if (error instanceof CoreRefusal && error.kind === "not_found") return refused("gone");
		if (error instanceof CoreLost && error.why !== "no-core") return refused("silent", error.message);
		return refusedBy(error);
	}
}

/**
 * The folder of a terminal now, as Herdr takes it: of what is in front; without that, of the terminal's own process, on
 * this machine only, where its number means something; without that, the one it was started in.
 */
async function folderNow(record: Json): Promise<string> {
	const front = text(json(record.foreground).cwd);
	if (front !== "") return front;
	const own = machineOf(text(record.address)) === null && typeof record.pid === "number";
	const there = own ? await readlink(`/proc/${record.pid}/cwd`).catch(() => "") : "";
	return there || text(record.cwd);
}

/** Starts what `order` says. `after`: a terminal and its tab, just after which a new tab comes; without it, it is the last. */
async function startOnce(
	order: StartOrder,
	{ settings, programs, dataDir }: Offer,
	after?: { readonly address: string; readonly tab: string },
): Promise<Started> {
	const { machine, program } = order;
	const folder = folderOf(order.folder, machine);
	if (folder === undefined) return refused("folder", order.folder);
	let run: readonly string[] = [];
	if (program !== "shell") {
		const setting = settings.find(({ id }) => id === program);
		if (setting === undefined) return refused("program", program);
		const installed = await programs(machine);
		if (installed.kind === "failed") return refused("refused", installed.detail);
		const offered = installed.programs.find(({ id }) => id === program);
		if (offered === undefined) return refused("program", setting.name);
		let chosen: readonly string[] | undefined;
		try {
			chosen = await runOf(setting, offered, order, dataDir);
		} catch (error) {
			return refused("refused", (error as Error).message);
		}
		if (chosen === undefined) return refused("option");
		run = chosen;
	}
	/** Until then nothing can have started. */
	let sent = false;
	try {
		return await withCore(async (call) => {
			const there = await startedBy(call, order);
			if (there !== undefined) return { kind: "started", address: there };
			const board = await readBoard(call);
			if (machine !== null && !board.machines.some(({ name, connected }) => name === machine && connected))
				return refused("machine", machine);
			const space = board.spaces.find(({ id }) => id === order.space);
			if (order.space === null ? order.tab !== null : space?.machine !== machine) return refused("place");
			if (order.tab !== null && !space?.tabs.some(({ id }) => id === order.tab)) return refused("place");
			const beside = board.terminals.find(({ address }) => address === order.beside);
			if (order.beside !== null && (beside === undefined || beside.tab !== order.tab)) return refused("changed");
			const source = board.terminals.find(({ address }) => address === after?.address);
			if (after !== undefined && (source?.tab !== after.tab || source.space !== order.space))
				return refused("changed");
			const { code } = await runOn(call, machine, ["test", "-d", folder], 5);
			if (code !== 0) return refused("folder", folder);
			sent = true;
			const { address } = await call("terminal.run", runParams(order, folder, run), RUN_MS);
			if (text(address) === "") return refused("unknown", "terminal.run gave no address");
			if (after === undefined) await placeBeside(call, order, text(address));
			else await placeAfter(call, order, text(address), after.tab);
			return { kind: "started", address: text(address) };
		});
	} catch (error) {
		// hc's holder of a terminal can answer too late and make it all the same.
		if (error instanceof CoreRefusal && error.message.includes("the holder did not answer"))
			return refused("unknown", error.message);
		if (!sent && error instanceof CoreLost && error.why !== "no-core") return refused("silent", error.message);
		return refusedBy(error);
	}
}

/**
 * Puts the pane of a new terminal beside the one that the owner split. A label can name the side but not that pane, so
 * the shared layout gets it here, as a second Herdr window writes it, also when a window was faster and has placed it.
 * The terminal runs: when hc takes no change, it stays where its labels put it. It also stays there when its tab would
 * take something along, and when it can have a place that is not seen here: a second pane would double it.
 */
async function placeBeside(call: Call, { id, beside, machine, split }: StartOrder, address: string): Promise<void> {
	if (beside === null || split === "auto") return;
	await place(call, machine, (layout) => {
		const terminal = localId(address, machine);
		const panes = panesOf(layout);
		const [target, own] = [panes.get(localId(beside, machine)), panes.get(terminal)];
		if (target === undefined || !isKnown(layout)) return undefined;
		if (own === undefined ? isNamed(layout, terminal) : own.loses !== undefined) return undefined;
		const rest = own === undefined ? layout : { ...layout, value: withoutPane(layout, own) };
		const block = own === undefined ? newBlock(`p${id}`, terminal) : blockAt(layout, own);
		return withPaneBeside(rest, target, split, block);
	});
}

/** Puts the new tab of a terminal just after the tab `after`: a label cannot name that place either. */
async function placeAfter(call: Call, order: StartOrder, address: string, after: string): Promise<void> {
	const { id, machine } = order;
	const added = { id: newTabId(order), pane: `p${id}`, terminal: localId(address, machine) };
	await place(call, machine, (layout) =>
		isKnown(layout) ? withTabAfter(layout, localId(after, machine), added) : undefined,
	);
}

/** Changes the layout for a terminal that runs already. When hc takes no change, its labels place it. */
async function place(call: Call, machine: string | null, change: (layout: Layout) => Json | undefined): Promise<void> {
	try {
		await changeLayout(call, machine, change);
	} catch (error) {
		if (!(error instanceof CoreRefusal || error instanceof CoreLost)) throw error;
	}
}

/** How long hc may take to start a program on a slow machine. */
const RUN_MS = 20_000;

/** The terminal that `order` started, also when it ended since. */
async function startedBy(call: Call, order: Launch): Promise<string | undefined> {
	const labels = { "herdr.launch": launchLabel(order) };
	const { terminals } = await call("terminal.list", { all: true, labels });
	return list(terminals)
		.map((one) => text(json(one).address))
		.find((address) => address !== "" && machineOf(address) === order.machine);
}
