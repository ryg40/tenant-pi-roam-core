// Starts a terminal for an order of the owner. The order's id goes into a label of the terminal, so a second call with it
// finds the terminal that hc lists, also after a restart of the Pi (README, "How a terminal starts": what stays open).

import { readlink, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { isPlainShell, machineOf, withMachine } from "./board.ts";
import type { ProgramSetting } from "./config.ts";
import { type Call, CoreLost, CoreRefusal, coreOf, type Json, json, list, runOn, text, withCore } from "./core.ts";
import { TAKES } from "./harnesses.ts";
import { folderOf, launchLabel, localId, newTabId, runParams } from "./launch.ts";
import {
	blockAt,
	changeLayout,
	isKnown,
	isNamed,
	type Layout,
	type LayoutRead,
	layoutOf,
	newBlock,
	panesOf,
	spacesOf,
	withoutPane,
	withPaneBeside,
	withTabAfter,
} from "./layout.ts";
import {
	newSpaceOrder,
	type Opened,
	type Programs,
	type ShellOrder,
	type Started,
	type StartOrder,
	type Why,
} from "./own.ts";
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
	readonly #resuming = new Set<string>();
	/** The start of the first terminal that goes on now. */
	#first: Promise<Opened> | undefined;

	/** Starts what `order` says; a second call with its id answers what became of the first. */
	start(order: StartOrder, offer: Offer): Promise<Started> {
		return this.#once(order, async () => {
			const session = order.thread?.session;
			if (!session) return startOnce(order, offer);
			// Two devices give the same session different order ids. Hold it until hc can list the terminal.
			const key = JSON.stringify([order.machine, session]);
			if (this.#resuming.has(key)) return refused("session");
			this.#resuming.add(key);
			try {
				return await startOnce(order, offer);
			} finally {
				this.#resuming.delete(key);
			}
		});
	}

	/** Starts a shell beside a terminal or in a new tab, in its folder of now; a second call as for `start`. */
	startShell(order: ShellOrder): Promise<Started> {
		return this.#once({ id: order.id, machine: machineOf(order.beside) }, () => startBeside(order));
	}

	/**
	 * Opens a shell in the home folder when hc never had a terminal; all who ask before its end get the same answer. After
	 * it hc has a record of the terminal for a day, and the layout with its place for good.
	 */
	openFirst(): Promise<Opened> {
		this.#first ??= openOnce().finally(() => {
			this.#first = undefined;
		});
		return this.#first;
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

/** Opens a shell in the home folder, except when hc has or had a terminal of this machine. */
async function openOnce(): Promise<Opened> {
	try {
		return await withCore(async (call) => {
			const [{ terminals }, layout] = await Promise.all([
				call("terminal.list", { all: true }),
				readLayoutOptional(call, null),
			]);
			const isHere = (one: unknown) => machineOf(text(json(one).address)) === null;
			if (list(terminals).some(isHere) || (layout?.version ?? 0) > 0) return { kind: "had" };
			const what = { machine: null, folder: homedir(), program: "shell", model: null, level: null };
			const order = newSpaceOrder(what);
			const { address } = await call("terminal.run", runParams(order, order.folder, []), RUN_MS);
			return { kind: "started", address: text(address) };
		});
	} catch (error) {
		return refusedBy(error);
	}
}

/** What finds the terminal of a start again. */
type Launch = Pick<StartOrder, "id" | "machine">;

/** Outcome of `terminal.get` inside a parallel wave, so a disconnected machine is reported before its refusal. */
type GotTerminal =
	| { readonly kind: "found"; readonly record: Json }
	| { readonly kind: "missing" }
	| { readonly kind: "failed"; readonly error: unknown };

/**
 * Starts a shell beside `beside` or in a new tab after it, over one connection. It looks at `beside` twice: the second
 * time, just before the start, tells whether it ended, moved or was replaced since its folder was read.
 */
async function startBeside({ id, beside, created, side }: ShellOrder): Promise<Started> {
	const machine = machineOf(beside);
	/** Until then nothing can have started. */
	let sent = false;
	try {
		return await withCore(async (call) => {
			const [there, got, before, core] = await Promise.all([
				startedBy(call, { id, machine }),
				call("terminal.get", { terminal: beside }).then(
					(record): GotTerminal => ({ kind: "found", record }),
					(error: unknown): GotTerminal =>
						error instanceof CoreRefusal && error.kind === "not_found"
							? { kind: "missing" }
							: { kind: "failed", error },
				),
				readLayoutOptional(call, machine),
				coreOf(call, machine),
			]);
			if (there !== undefined) return { kind: "started", address: there };
			if (core === undefined) return refused("machine", machine!);
			if (got.kind === "failed") throw got.error;
			if (got.kind === "missing") return refused("gone");
			const { record } = got;
			if (record.state !== "live" || record.created_ms !== created) return refused("gone");
			const pane = before === undefined ? undefined : panesOf(before).get(localId(beside, machine));
			const labels = json(record.labels);
			const space = withMachine(pane?.space ?? text(labels["herdr.space"]), machine);
			const tab = withMachine(pane?.tab ?? text(labels["herdr.tab"]), machine);
			if (space === "" || tab === "") return refused("place");
			const rawFolder = await folderNow(record);
			const folder = folderOf(rawFolder, machine === null ? homedir() : undefined);
			if (folder === undefined) return refused("folder", rawFolder);
			const order: StartOrder = {
				id,
				machine,
				space,
				tab: side === "tab" ? null : tab,
				split: side === "tab" ? "auto" : side,
				beside: side === "tab" ? null : beside,
				folder,
				program: "shell",
				model: null,
				level: null,
				name: "",
			};
			const [places, hasFolder] = await Promise.all([readPlaces(call, machine), isDirectory(call, machine, folder)]);
			const now = placedOn(machine, places).find(({ address }) => address === beside);
			if (now === undefined || now.created !== created || now.space !== space || now.tab !== tab)
				return refused("changed");
			if (!hasFolder) return refused("folder", folder);
			if ((await coreOf(call, machine)) !== core) return refused("machine", machine!);
			sent = true;
			const { address } = await call("terminal.run", runParams(order, folder, []), RUN_MS);
			if (text(address) === "") return refused("unknown", "terminal.run gave no address");
			const read = { core, layout: places.layout };
			if (side === "tab") await placeAfter(call, order, text(address), tab, read);
			else await placeBeside(call, order, text(address), liveIdsOn(places.listed, machine), read);
			return { kind: "started", address: text(address) };
		});
	} catch (error) {
		return startFailure(error, sent);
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

/** Starts what `order` says, reading only `order.machine` in one parallel wave on one connection. */
async function startOnce(order: StartOrder, { settings, programs, dataDir }: Offer): Promise<Started> {
	const { machine, program } = order;
	// The folder on this machine. For another one it only tells whether the path has a good form.
	const here = folderOf(order.folder, homedir());
	if (here === undefined) return refused("folder", order.folder);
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
			const needsPlace = order.space !== null || !!order.thread?.session;
			const known = coreOf(call, machine);
			const [there, core, places, localDir] = await Promise.all([
				startedBy(call, order),
				known,
				// After it: else the layout can be of the computer that had the name before.
				needsPlace ? known.then(() => readPlaces(call, machine)) : Promise.resolve(undefined),
				machine === null ? isDirectory(call, null, here) : Promise.resolve(undefined),
			]);
			if (there !== undefined) return { kind: "started", address: there };
			if (core === undefined) return refused("machine", machine!);
			if (order.space === null) {
				if (order.tab !== null) return refused("place");
				if (order.beside !== null) return refused("changed");
			} else {
				const problem = checkPlaceOn(order, places!);
				if (problem !== undefined) return problem;
			}
			const folder = machine === null ? here : await folderThere(call, machine, order.folder);
			if (folder === undefined) return refused("folder", order.folder);
			const hasFolder = localDir ?? (await isDirectory(call, machine, folder));
			if (!hasFolder) return refused("folder", folder);
			if ((await coreOf(call, machine)) !== core) return refused("machine", machine!);
			if (order.thread && places) {
				const problem = await prepareThread(call, order, places);
				if (problem) return problem;
			}

			sent = true;
			const { address } = await call("terminal.run", runParams(order, folder, run), RUN_MS);
			if (text(address) === "") return refused("unknown", "terminal.run gave no address");
			if (order.beside !== null && order.split !== "auto")
				await placeBeside(call, order, text(address), liveIdsOn(places!.listed, machine), {
					core,
					layout: places!.layout,
				});
			return { kind: "started", address: text(address) };
		});
	} catch (error) {
		return startFailure(error, sent);
	}
}

/** Refuse a second writer before retiring a previous coordinator's shell in the same space. */
async function prepareThread(call: Call, order: StartOrder, places: Places) {
	const terminals = placedOn(order.machine, places);
	const { session, coordinatorOf } = order.thread!;
	if (session && terminals.some(({ record }) => runsSession(record, session))) return refused("session");
	if (coordinatorOf === null || order.space === null) return;
	for (const { address, record, space } of terminals) {
		if (space !== order.space || !coordinatorShell(record, space)) continue;
		// Read it again just before the label: an agent may have started since the list.
		const now = await call("terminal.get", { terminal: address });
		if (now.created_ms === record.created_ms && coordinatorShell(now, space))
			await call("terminal.label", { terminal: address, labels: { "skill.role": "retired-coordinator" } });
	}
}

/** A shell keeps its old argv. A running agent can have changed sessions since that start. */
function runsSession(record: Json, session: string): boolean {
	if (isPlainShell(record)) return false;
	const chat = json(json(record.records)["desktop-chat"]);
	if (chat.title || chat.msg) return chat.title === session || chat.msg === session;
	// Before its first report, only the command tells which session it is opening.
	const argv = list(record.argv);
	for (const { resumeOption } of TAKES.values())
		if (argv.some((arg, i) => arg === resumeOption && argv[i + 1] === session)) return true;
	return false;
}

/** The kit reads the label of the space, even when the window has a layout. */
function coordinatorShell(record: Json, space: string): boolean {
	const labels = json(record.labels);
	return (
		record.state === "live" &&
		labels["skill.role"] === "coordinator" &&
		withMachine(text(labels["herdr.space"]), machineOf(text(record.address))) === space &&
		isPlainShell(record)
	);
}

/** A lost link before terminal.run is safe to retry. A holder that answers late can still start the terminal. */
function startFailure(error: unknown, sent: boolean) {
	if (error instanceof CoreRefusal && error.message.includes("the holder did not answer"))
		return refused("unknown", error.message);
	if (!sent && error instanceof CoreLost && error.why !== "no-core") return refused("silent", error.message);
	return refusedBy(error);
}

/** Reads the layout of `machine`; `undefined` when the core refuses `doc.get` (an older hc). */
async function readLayoutOptional(call: Call, machine: string | null): Promise<Layout | undefined> {
	return await layoutOf(call, machine).catch((error: unknown): Layout | undefined => {
		if (error instanceof CoreRefusal) return undefined;
		throw error;
	});
}

/** What tells the place of each terminal: the list of all, and the layout of one machine. */
type Places = { readonly listed: Json; readonly layout: Layout | undefined };

/** Reads both, the layout last: a terminal that moves in between is at its new place there. */
async function readPlaces(call: Call, machine: string | null): Promise<Places> {
	const listed = await call("terminal.list", {});
	return { listed, layout: await readLayoutOptional(call, machine) };
}

/** Whether `folder` exists as a directory on `machine`: in-process `stat` at home, `test -d` elsewhere. */
async function isDirectory(call: Call, machine: string | null, folder: string): Promise<boolean> {
	if (machine === null) {
		return await stat(folder).then(
			(info) => info.isDirectory(),
			() => false,
		);
	}
	const { code } = await runOn(call, machine, ["test", "-d", folder], 5);
	return code === 0;
}

/** `folderOf` for another machine. Only a path from `~` costs a question there; without an answer it is `undefined`. */
async function folderThere(call: Call, machine: string, path: string): Promise<string | undefined> {
	if (!path.startsWith("~")) return folderOf(path, undefined);
	const { code, stdout } = await runOn(call, machine, ["sh", "-c", 'printf %s "$HOME"'], 5);
	// Without HOME the answer is empty, and `~/tmp` would become `/tmp`.
	return folderOf(path, code === 0 && stdout.startsWith("/") ? stdout : undefined);
}

/** Local ids of the live terminals on `machine`, from a `terminal.list` answer. */
function liveIdsOn(listed: Json, machine: string | null): ReadonlySet<string> {
	const ids = new Set<string>();
	for (const one of list(listed.terminals)) {
		const record = json(one);
		if (record.state !== "live") continue;
		const address = text(record.address);
		if (address !== "" && machineOf(address) === machine) ids.add(localId(address, machine));
	}
	return ids;
}

/** The live terminals of `machine` with their starts and places, as `readBoard` defines them. */
function placedOn(machine: string | null, { listed, layout }: Places) {
	const panes = layout === undefined ? undefined : panesOf(layout);
	return list(listed.terminals)
		.map(json)
		.filter((record) => record.state === "live" && machineOf(text(record.address)) === machine)
		.map((record) => {
			const address = text(record.address);
			const pane = panes?.get(localId(address, machine));
			const labels = json(record.labels);
			return {
				record,
				address,
				created: record.created_ms,
				space: withMachine(pane?.space ?? text(labels["herdr.space"]), machine),
				tab: withMachine(pane?.tab ?? text(labels["herdr.tab"]), machine),
			};
		});
}

/** Checks that `order.space`, `order.tab` and `order.beside` exist on `order.machine`. */
function checkPlaceOn(order: StartOrder, places: Places): Started | undefined {
	const { machine } = order;
	const spaceLayouts = places.layout === undefined ? [] : spacesOf(places.layout);
	const terminals = placedOn(machine, places);
	const layoutSpace = spaceLayouts.find(({ id }) => withMachine(text(id), machine) === order.space);
	const inSpace = terminals.filter((one) => one.space === order.space);
	// New and Resume can both replace an ended coordinator after the last pane has gone.
	if (layoutSpace === undefined && inSpace.length === 0 && !order.thread?.coordinatorOf) return refused("place");
	if (order.tab !== null) {
		const inLayout = list(layoutSpace?.tabs).some((one) => withMachine(text(json(one).id), machine) === order.tab);
		const inLabels = inSpace.some((one) => one.tab === order.tab);
		if (!inLayout && !inLabels) return refused("place");
	}
	if (order.beside !== null) {
		const beside = terminals.find(({ address }) => address === order.beside);
		if (beside === undefined || beside.tab !== order.tab) return refused("changed");
	}
	return undefined;
}

/**
 * Puts the pane of a new terminal beside the one that the owner split. A label can name the side but not that pane, so
 * the shared layout gets it here, as a second Herdr window writes it, also when a window was faster and has placed it.
 * The terminal runs: when hc takes no change, it stays where its labels put it. It also stays there when its tab would
 * take something along, and when it can have a place that is not seen here: a second pane would double it. `live`: the
 * terminals that ran on the machine just before the start.
 */
async function placeBeside(
	call: Call,
	{ id, beside, machine, split }: StartOrder,
	address: string,
	live: ReadonlySet<string>,
	read: LayoutRead,
): Promise<void> {
	if (beside === null || split === "auto") return;
	await place(call, machine, read, (layout) => {
		const terminal = localId(address, machine);
		const panes = panesOf(layout);
		const [target, own] = [panes.get(localId(beside, machine)), panes.get(terminal)];
		if (target === undefined || !isKnown(layout)) return undefined;
		if (own === undefined ? isNamed(layout, terminal) : own.loses !== undefined) return undefined;
		const rest = own === undefined ? layout : { ...layout, value: withoutPane(layout, own) };
		const block = own === undefined ? newBlock(`p${id}`, terminal) : blockAt(layout, own);
		return withPaneBeside(rest, target, split, block, live);
	});
}

/** Puts the new tab of a terminal just after the tab `after`: a label cannot name that place either. */
async function placeAfter(
	call: Call,
	order: StartOrder,
	address: string,
	after: string,
	read: LayoutRead,
): Promise<void> {
	const { id, machine } = order;
	const added = { id: newTabId(order), pane: `p${id}`, terminal: localId(address, machine) };
	await place(call, machine, read, (layout) =>
		isKnown(layout) ? withTabAfter(layout, localId(after, machine), added) : undefined,
	);
}

/**
 * Changes the layout for a terminal that runs already. `read`: the layout just before the start. When hc takes no
 * change, or another computer got the name of the machine since, its labels place the terminal.
 */
async function place(
	call: Call,
	machine: string | null,
	read: LayoutRead,
	change: (layout: Layout) => Json | undefined,
): Promise<void> {
	try {
		await changeLayout(call, machine, change, read);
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
