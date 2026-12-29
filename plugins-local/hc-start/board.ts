// The page's list: the live terminals of all machines, and where each is in Herdr. The shared layout says it for a
// terminal that has a pane; else its labels do, by which a Herdr window places it.

import { basename } from "node:path";
import { type Call, CoreRefusal, type Json, json, list, text } from "./core.ts";
import { type Layout, layoutOf, type Pane, panesOf, spacesOf } from "./layout.ts";
import { type Board, type Machine, type Space, sameNames, type Terminal } from "./own.ts";

/** A list that was read. */
export type LiveBoard = Extract<Board, { readonly kind: "live" }>;

/** Reads the list. */
export async function readBoard(call: Call): Promise<LiveBoard> {
	const [hello, listed, known] = await Promise.all([
		call("hello", {}),
		call("terminal.list", {}),
		call("machine.list", {}),
	]);
	const machines = list(known.machines).map((one): Machine => {
		const { name, state } = json(one);
		return { name: text(name), connected: state === "connected" };
	});
	const places = await Promise.all([
		placeOf(call, null),
		...machines.filter(({ connected }) => connected).map(({ name }) => placeOf(call, name)),
	]);
	const records = list(listed.terminals)
		.map(json)
		.filter(({ state }) => state === "live");
	const terminals = records.map((record) => terminalOf(record, records, places));
	return {
		kind: "live",
		here: text(json(hello.core).name),
		machines,
		spaces: places.flatMap((place) => spacesWith(place, terminals)),
		terminals: terminals.toSorted((a, b) => a.created - b.created),
	};
}

/** The machine of an address or an id, `null` for this one. */
export function machineOf(id: string): string | null {
	const at = id.indexOf("/");
	return at < 0 ? null : id.slice(0, at);
}

/** The layout of a machine and its panes. */
type Place = { readonly machine: string | null; readonly layout: Layout; readonly panes: ReadonlyMap<string, Pane> };

/** A machine without a readable layout (an older hc) has none: its terminals are placed by their labels. */
async function placeOf(call: Call, machine: string | null): Promise<Place> {
	const layout = await layoutOf(call, machine).catch((error: unknown): Layout => {
		if (error instanceof CoreRefusal) return { version: 0, value: {} };
		throw error;
	});
	return { machine, layout, panes: panesOf(layout) };
}

/** `id` with its machine before it. */
export function withMachine(id: string, machine: string | null): string {
	return id === "" || machine === null ? id : `${machine}/${id}`;
}

function terminalOf(record: Json, records: readonly Json[], places: readonly Place[]): Terminal {
	const address = text(record.address);
	const machine = machineOf(address);
	const place = places.find((one) => one.machine === machine);
	const pane = place?.panes.get(address.slice(machine === null ? 0 : machine.length + 1));
	const labels = json(record.labels);
	const running = runningOf(record, records);
	const { program, state, turn } = running;
	const seen = text(labels["herdr.seen"]);
	const tabs = list(spacesOf(place?.layout ?? NO_LAYOUT).find(({ id }) => id === pane?.space)?.tabs).map(json);
	const tabName = text(tabs.find(({ id }) => id === pane?.tab)?.name);
	const name = pane === undefined ? text(labels["herdr.tab.name"]) : pane.alone ? tabName : pane.title;
	return {
		address,
		created: number(record.created_ms),
		machine,
		space: withMachine(pane?.space ?? text(labels["herdr.space"]), machine),
		tab: withMachine(pane?.tab ?? text(labels["herdr.tab"]), machine),
		title: name || titleOf(text(record.title), program) || text(record.name) || program || address,
		name,
		shares: pane?.alone === false,
		...running,
		plainShell: isPlainShell(record),
		folder: text(json(record.foreground).cwd) || text(record.cwd),
		unseen: state !== "" && !BUSY.has(state) && /^\d+$/.test(seen) && turn > Number(seen),
		pinned: text(labels["herdr.pinned"]) !== "",
	};
}

/** What ends with a terminal: its program at its point of work, and its helpers. */
export type Running = Pick<Terminal, "program" | "state" | "turn" | "helpers">;

/** What runs in the terminal of `record`, by the list of all. */
export function runningOf(record: Json, records: readonly Json[]): Running {
	const status = json(record.status);
	return {
		program: text(status.app) || text(json(record.foreground).name) || basename(text(list(record.argv)[0])),
		state: text(status.state),
		turn: number(record.turn),
		helpers: helpersOf(text(record.address), records),
	};
}

/** Whether nothing ends with a terminal now that did not end with it before, and the other way round. */
export function sameRunning(a: Running, b: Running): boolean {
	return a.program === b.program && a.state === b.state && a.turn === b.turn && sameNames(a.helpers, b.helpers);
}

/** The shells that a terminal can have for itself. */
const SHELLS = new Set(["sh", "bash", "zsh", "dash", "ksh", "fish"]);

/** An option of a shell that only makes it interactive or changes its start: none that gives it something to run. */
const PLAIN_OPTION = /^-([il]+|-[a-z-]+)$/;

/**
 * Whether hc says that only a shell at its prompt is in the terminal of `record`: the terminal's own process is in front,
 * it is a shell that was given nothing to run, and no program reports a state. What hc does not say counts as no, except
 * for the name of the program: a program can call itself a shell in `argv`, but then hc names another one.
 */
export function isPlainShell(record: Json): boolean {
	const { pid, argv, name } = json(record.foreground);
	const [program = "", ...options] = list(argv).map(text);
	// A login shell can have a "-" before its name.
	const shell = basename(program).replace(/^-/, "");
	return (
		record.status === null &&
		typeof pid === "number" &&
		pid === record.pid &&
		SHELLS.has(shell) &&
		(text(name) || shell) === shell &&
		options.every((option) => PLAIN_OPTION.test(option))
	);
}

const NO_LAYOUT: Layout = { version: 0, value: {} };

/** The states in which work has not ended. */
const BUSY = new Set(["working", "blocked", "error"]);

/** The marks that agents put before their title while they work: they change many times in a second. */
const SPINNER = /^[\u2800-\u28ff·✢✳✶✻✽◐◑◒◓\s]+/u;

/** A title that says more than the program does, else `""`. */
function titleOf(title: string, program: string): string {
	const shown = title.replace(SPINNER, "").trim();
	return shown.toLowerCase().replaceAll(" ", "-") === program.toLowerCase() ? "" : shown;
}

/** The live terminals that end with `address`: hc ends the children that depend on it, and theirs. */
function helpersOf(address: string, records: readonly Json[]): string[] {
	const ending = new Set([address]);
	for (const parent of ending)
		for (const record of records)
			if (record.state === "live" && record.parent === parent && record.die_with_parent === true)
				ending.add(text(record.address));
	ending.delete(address);
	return [...ending];
}

/** The spaces of a layout, and those that only the labels of `terminals` name so far. */
function spacesWith({ machine, layout }: Place, terminals: readonly Terminal[]): readonly Space[] {
	const here = terminals.filter((terminal) => terminal.machine === machine && terminal.space !== "");
	const ids = new Set([
		...spacesOf(layout).map(({ id }) => withMachine(text(id), machine)),
		...here.map(({ space }) => space),
	]);
	const known = new Map(spacesOf(layout).map((space) => [withMachine(text(space.id), machine), space]));
	return [...ids].map((id): Space => {
		const space = known.get(id) ?? {};
		const inside = here.filter((terminal) => terminal.space === id);
		const folder = text(space.folder) || inside[0]?.folder || "";
		const tabs = list(space.tabs).map((tab) => ({
			id: withMachine(text(json(tab).id), machine),
			name: text(json(tab).name),
		}));
		for (const { tab, name } of inside)
			if (tab !== "" && !tabs.some((one) => one.id === tab)) tabs.push({ id: tab, name });
		return {
			id,
			name: text(space.name) || basename(folder) || id,
			machine,
			folder,
			// Herdr shows a tab without a name by its number.
			tabs: tabs.map((tab, index) => ({ id: tab.id, name: tab.name || `${index + 1}` })),
		};
	});
}

/** `next` with each part of `before` that did not change, so a page is sent only what did; `before` itself if nothing. */
export function keptBoard(before: Board, next: LiveBoard): LiveBoard {
	if (before.kind !== "live") return next;
	const machines = keptRows(before.machines, next.machines, ({ name }) => name);
	const terminals = keptRows(
		before.terminals,
		next.terminals.map((terminal) => {
			const old = before.terminals.find(({ address }) => address === terminal.address);
			const same = old !== undefined && sameNames(old.helpers, terminal.helpers);
			return same ? { ...terminal, helpers: old.helpers } : terminal;
		}),
		({ address }) => address,
	);
	const spaces = keptRows(
		before.spaces,
		next.spaces.map((space) => {
			const old = before.spaces.find(({ id }) => id === space.id);
			return old === undefined ? space : { ...space, tabs: keptRows(old.tabs, space.tabs, ({ id }) => id) };
		}),
		({ id }) => id,
	);
	const same =
		before.here === next.here &&
		before.machines === machines &&
		before.terminals === terminals &&
		before.spaces === spaces;
	return same ? before : { kind: "live", here: next.here, machines, spaces, terminals };
}

function keptRows<Row extends object>(before: Row[], next: Row[], key: (row: Row) => string): Row[] {
	const old = new Map(before.map((row) => [key(row), row]));
	const rows = next.map((row) => {
		const last = old.get(key(row));
		return last !== undefined && sameFields(last, row) ? last : row;
	});
	return rows.length === before.length && rows.every((row, index) => row === before[index]) ? before : rows;
}

/** Whether two rows of one type have the same value in each field; a list counts by its identity. */
function sameFields<Row extends object>(a: Row, b: Row): boolean {
	return (Object.keys(a) as (keyof Row)[]).every((field) => a[field] === b[field]);
}

function number(value: unknown): number {
	return typeof value === "number" && Number.isInteger(value) ? value : 0;
}
