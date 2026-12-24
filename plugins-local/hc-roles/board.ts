// The spaces of the machines: from Herdr's shared layout in the core of each (order, names, folders), and from the labels
// of the terminals that the layout does not name yet.

import { basename } from "node:path";
import { type Call, CoreLost, CoreRefusal, type Json, json, list, text, withCore } from "./core.ts";
import { PROGRAMS } from "./harnesses.ts";
import { lineOf } from "./helper.ts";
import { machineOf, nameHere } from "./machines.ts";
import type { Board, Remote, Space } from "./own.ts";

/** A live terminal, as a start can meet it. */
export type Terminal = {
	readonly address: string;
	/** When it began; `undefined`: hc does not say, so nothing tells it from a later one with its address. */
	readonly created: number | undefined;
	readonly space: string;
	readonly folder: string;
	readonly name: string;
	/** Whether it is a coordinator: it has the role label and runs an agent. */
	readonly coordinates: boolean;
};

/** The spaces with their terminals. */
export type Places = { readonly spaces: readonly Space[]; readonly terminals: readonly Terminal[] };

/** Reads the spaces of all connected machines. */
export async function readSpaces(): Promise<{ readonly spaces: Space[]; readonly machines: Remote[] }> {
	const [listed, known, layout] = await withCore((call) =>
		Promise.all([call("terminal.list", {}), call("machine.list", {}), layoutSpaces(call, "")]),
	);
	const remotes = await Promise.all(
		list(known.machines)
			.map(json)
			.filter(({ name }) => text(name) !== "")
			.map(async ({ name: given, state }) => {
				const name = text(given);
				if (state !== "connected") return { machine: { name, state: "away" } as const, spaces: [] };
				const there = await layoutThere(name);
				const machine: Remote = { name, state: there === undefined ? "partial" : "connected" };
				return { machine, spaces: placesOf(name, listed, there ?? []).spaces };
			}),
	);
	return {
		spaces: [...placesOf("", listed, layout).spaces, ...remotes.flatMap(({ spaces }) => spaces)],
		machines: remotes.map(({ machine }) => machine),
	};
}

/** Reads the spaces and terminals of one machine. */
export function readPlacesOn(machine: string): Promise<Places> {
	return withCore(async (call) => {
		const [listed, layout] = await Promise.all([call("terminal.list", {}), layoutSpaces(call, machine)]);
		return placesOf(machine, listed, layout);
	});
}

function placesOf(machine: string, listed: Json, layout: readonly Json[]): Places {
	const live = list(listed.terminals)
		.map(json)
		.filter(({ state, address }) => {
			if (state !== "live" || machineOf(text(address)) !== machine) return false;
			return /^(?:[^/]+\/)?t[0-9a-z]+$/.test(text(address));
		});
	const idOf = (id: unknown) => (text(id) === "" ? "" : nameHere(machine, text(id)));
	const terminals = live.map((record): Terminal => {
		const labels = json(record.labels);
		const foreground = json(record.foreground);
		const runs = text(json(record.status).app) !== "" || PROGRAMS.has(text(foreground.name));
		return {
			address: text(record.address),
			created: typeof record.created_ms === "number" ? record.created_ms : undefined,
			space: idOf(labels["herdr.space"]),
			folder: lineOf(foreground.cwd) || lineOf(record.cwd),
			name: lineOf(record.name),
			coordinates: labels["skill.role"] === "coordinator" && runs,
		};
	});
	/** The name that Herdr writes into the `where` label (`<space> / <tab>`), for a space without one of its own. */
	const where = new Map(
		live.map(({ labels }) => [
			idOf(json(labels)["herdr.space"]),
			lineOf(json(labels).where).replace(/ \/ [^/]*$/, ""),
		]),
	);
	const known = new Map(layout.map((space) => [idOf(space.id), space]));
	const ids = new Set([...known.keys(), ...terminals.map(({ space }) => space)]);
	ids.delete("");
	const spaces = [...ids].map((id): Space => {
		const inside = terminals.filter(({ space }) => space === id);
		const coordinator = coordinatorIn(inside);
		// The folder in the layout is the one of the first start there, and can be another project by now.
		const folder = coordinator?.folder || inside[0]?.folder || lineOf(known.get(id)?.folder);
		return {
			id,
			name: lineOf(known.get(id)?.name) || where.get(id) || basename(folder) || id,
			folder,
			coordinator: coordinator === undefined ? null : { address: coordinator.address, name: coordinator.name },
		};
	});
	return { spaces, terminals };
}

/** The coordinator among the terminals of a space: the newest one, as in Herdr. */
export function coordinatorIn(terminals: readonly Terminal[]): Terminal | undefined {
	return terminals.filter(({ coordinates }) => coordinates).toSorted((a, b) => (b.created ?? 0) - (a.created ?? 0))[0];
}

/** How long another machine may take to give its layout: a slow one must not hold up the spaces of the others. */
const THERE_MS = 4_000;

/** The spaces of the layout of another machine; `undefined` when it does not give one now. */
async function layoutThere(machine: string): Promise<readonly Json[] | undefined> {
	try {
		return await withCore((call) => layoutSpaces(call, machine, THERE_MS));
	} catch (error) {
		if (error instanceof CoreLost || error instanceof CoreRefusal) return undefined;
		throw error;
	}
}

/** The spaces of the layout; none in a core without one. */
async function layoutSpaces(call: Call, machine: string, timeoutMs?: number): Promise<readonly Json[]> {
	const { value } = await call("doc.get", { name: "herdr-app", on: machine || null }, timeoutMs);
	return list(json(value).spaces).map(json);
}

/** The new spaces, with each one of `before` that did not change, so a page is sent only what did. */
export function keptBoard(before: Board, next: { readonly spaces: Space[]; readonly machines: Remote[] }): Board {
	if (before.kind !== "live") return { kind: "live", ...next };
	const old = new Map(before.spaces.map((space) => [space.id, space]));
	const spaces = next.spaces.map((space) => {
		const last = old.get(space.id);
		return last !== undefined && sameSpace(last, space) ? last : space;
	});
	const same =
		spaces.length === before.spaces.length &&
		spaces.every((space, at) => space === before.spaces[at]) &&
		next.machines.length === before.machines.length &&
		next.machines.every(({ name, state }, at) => {
			const last = before.machines[at]!;
			return name === last.name && state === last.state;
		});
	return same ? before : { kind: "live", spaces, machines: next.machines };
}

function sameSpace(a: Space, b: Space): boolean {
	return (
		a.name === b.name &&
		a.folder === b.folder &&
		a.coordinator?.address === b.coordinator?.address &&
		a.coordinator?.name === b.coordinator?.name
	);
}
