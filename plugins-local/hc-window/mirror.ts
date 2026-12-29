// The terminals, machines and layout documents of the local core, kept from its snapshots, events and answers, and the
// view made of them. After the file of the same name in `plugins-local/hc-agents`, which tells why it outlives a lost
// link and why a machine that came back stays out until a new snapshot.

import type { EpochMs } from "@earendil-works/pi-roam/v1";
import { type LayoutDocument, machineOf, projectName, qualified, spacesOf, withoutDocument } from "./layout.ts";
import type { Ended, Live, Machine, Space, Terminal } from "./own.ts";
import { groupOf, sameTerminal, seenAfter } from "./status.ts";
import {
	changedBy,
	isCoordinator,
	type Json,
	type Notice,
	type Snapshot,
	terminalOf,
	type WireMachine,
	type WireTerminal,
} from "./wire.ts";

/** How many ended coordinators of a space a page gets: the last ones. */
const ENDED = 3;

/** A terminal, and whether the end of its work counts as looked at when no label tells (`seenAfter`). */
type Kept = { readonly terminal: WireTerminal; readonly ownSeen: boolean };

/** What the core told, and the view made of it. */
export class Mirror {
	#kept = new Map<string, Kept>();
	/** The last known terminals of remote machines that a snapshot left out because they were away. */
	#away = new Map<string, Kept>();
	/** The coordinators whose terminal ended, and the last ones of each space, made anew after a change. */
	#ended = new Map<string, WireTerminal>();
	#lastEnded: Ended[] | undefined;
	#seq = 0;
	/** The local machine's name and id, as its core calls it. */
	#here = { name: "", id: "" };
	/** `undefined` until the link's first `machine.list`. */
	#machines: readonly WireMachine[] | undefined;
	/** The connected machines whose terminals were read since they connected. */
	#fresh = new Set<string>();
	/**
	 * Those that another machine got the name of since. The view keeps the old terminals until the next snapshot, by their
	 * labels: this stands there for the document, which is already the one of the new machine.
	 */
	#replaced = new Map<string | undefined, LayoutDocument>();
	/** Those read on this link: the local one first, then in the order of `#machines`, whichever answer came first. */
	#documents: readonly LayoutDocument[] = [];
	/** The rows handed out last: an unchanged row stays the same object, so a page is sent only what changed. */
	#rows = new Map<string, Terminal>();
	/** The arrangement handed out last, and what it was made of. */
	#arranged: {
		readonly documents: readonly LayoutDocument[];
		readonly terminals: ReadonlyMap<string, WireTerminal>;
		readonly spaces: Space[];
	} = { documents: [], terminals: new Map(), spaces: [] };

	/** A new link to the core with this name and id: the machines and the documents are not known again. */
	linked(name: string, id: string): void {
		this.#here = { name, id };
		this.#documents = [];
		this.#machines = undefined;
		this.#fresh = new Set();
	}

	/** All terminals, as the core gives them at event `seq`. */
	snapshot({ seq, terminals, ended }: Snapshot): void {
		this.#seq = seq;
		// hc clears desktop-chat on exit. Keep it on this same terminal, never across address reuse.
		const known = (one: WireTerminal) => {
			const last = this.#kept.get(one.address)?.terminal ?? this.#ended.get(one.address);
			return !one.resume && last?.created === one.created && last.resume ? { ...one, resume: last.resume } : one;
		};
		this.#ended = new Map(ended.map((terminal) => [terminal.address, known(terminal)]));
		this.#lastEnded = undefined;
		const kept = new Map(terminals.map((terminal) => [terminal.address, this.#keep(known(terminal))]));
		// A snapshot holds connected machines only, and `#machines` can be older than it.
		const read = new Set(terminals.map(({ address }) => machineOf(address)));
		this.#away = new Map(
			[...this.#away, ...this.#kept].filter(([address]) => {
				const machine = machineOf(address);
				return machine !== undefined && !read.has(machine) && this.#knows(machine);
			}),
		);
		this.#kept = kept;
		this.#fresh = connectedOf(this.#machines ?? []);
		this.#replaced.clear();
	}

	/** A message of the event stream. An event from before the last snapshot is already in it. */
	notice(notice: Exclude<Notice, { kind: "document" }>, now: number): void {
		switch (notice.kind) {
			case "snapshot":
				this.snapshot(notice);
				return;
			case "event":
				// One of a replaced machine is of the new one, and its terminals come with the next snapshot.
				if (notice.seq > this.#seq && !this.#replaced.has(machineOf(notice.address))) this.#event(notice, now);
				return;
			case "other":
				return;
		}
	}

	/** The machines as they are now. True when one connected since the last answer: a snapshot must be read again. */
	machines(machines: readonly WireMachine[]): boolean {
		const connected = connectedOf(machines);
		const first = this.#machines === undefined;
		const before = new Map(this.#machines?.map(({ name, id }) => [name, id]));
		this.#machines = machines;
		// The names of the machines are in the addresses.
		if (first) this.#lastEnded = undefined;
		if (first) this.#fresh = connected;
		else
			for (const { name, id } of machines)
				if (before.get(name) !== id && this.#fresh.delete(name)) this.#replaced.set(name, withoutDocument(name));
		for (const known of [this.#fresh, this.#replaced])
			for (const name of known.keys()) if (name !== undefined && !connected.has(name)) known.delete(name);
		// Only of the machines that stayed: another one can have the name of one that went.
		this.#documents = this.#inOrder(
			this.#documents.filter(({ machine }) => machine === undefined || this.#fresh.has(machine)),
		);
		return connected.size > this.#fresh.size;
	}

	/**
	 * The documents that may be written: of this machine, and of the connected ones whose terminals were read. As Herdr,
	 * the plugin keeps no layout on a temporary machine.
	 */
	documentsToWrite(): readonly LayoutDocument[] {
		const temporary = new Set((this.#machines ?? []).flatMap((one) => (one.temporary ? [one.name] : [])));
		return this.#documents.filter(
			({ machine }) => machine === undefined || (this.#fresh.has(machine) && !temporary.has(machine)),
		);
	}

	/** The connected machines by name. */
	connected(): string[] {
		return [...connectedOf(this.#machines ?? [])];
	}

	/** The id of `machine` (`undefined`: the local one) while it is connected: another machine can get its name. */
	idOf(machine: string | undefined): string | undefined {
		if (machine === undefined) return this.#here.id;
		return this.#machines?.find(({ name, state }) => name === machine && state === "connected")?.id;
	}

	/** One document that was read or written. One that is known in a newer version stays: a write went past the read. */
	setDocument(document: LayoutDocument): void {
		const known = this.#documentOf(document.machine);
		const next = newer(known, document);
		if (next !== known) this.#documents = this.#inOrder([...this.#documents.filter((one) => one !== known), next]);
	}

	/** Whether a document of `machine` was read since the link or the machine came. */
	hasDocument(machine: string | undefined): boolean {
		return this.#documentOf(machine) !== undefined;
	}

	#documentOf(machine: string | undefined): LayoutDocument | undefined {
		return this.#documents.find((one) => one.machine === machine);
	}

	/** Those of the connected machines, in the order of the rail: the keys count the spaces by it. The same list if equal. */
	#inOrder(documents: readonly LayoutDocument[]): readonly LayoutDocument[] {
		const next = [undefined, ...this.connected()].flatMap(
			(name) => documents.find(({ machine }) => machine === name) ?? [],
		);
		const now = this.#documents;
		return sameList(next, now) ? now : next;
	}

	/** The live terminals of this machine and of the connected ones whose terminals were read, by address. */
	terminals(): Map<string, WireTerminal> {
		return this.#terminalsOn(this.#fresh);
	}

	#terminalsOn(machines: ReadonlySet<string | undefined>): Map<string, WireTerminal> {
		const known = [...this.#kept].filter(([address]) => {
			const machine = machineOf(address);
			return machine === undefined || machines.has(machine);
		});
		return new Map(known.map(([address, { terminal }]) => [address, terminal]));
	}

	/** The view now; only for a live link that gave a snapshot and the machines. */
	live(): Live {
		const terminals = this.#terminalsOn(new Set([...this.#fresh, ...this.#replaced.keys()]));
		const rows = new Map<string, Terminal>();
		for (const address of terminals.keys()) {
			const row = this.#row(this.#kept.get(address)!);
			const before = this.#rows.get(address);
			rows.set(address, before !== undefined && sameTerminal(before, row) ? before : row);
		}
		this.#rows = rows;
		return {
			kind: "live",
			machines: (this.#machines ?? []).map((one) => this.#machine(one)),
			spaces: this.#spaces(terminals),
			terminals: [...rows.values()],
			ended: this.#endedNow(),
		};
	}

	/** The arrangement; the one before while nothing changed that it is made of. */
	#spaces(terminals: ReadonlyMap<string, WireTerminal>): Space[] {
		const { terminals: before, spaces } = this.#arranged;
		// Of two for a machine the first one counts.
		const documents = this.#inOrder([...this.#replaced.values(), ...this.#documents]);
		const same =
			sameList(documents, this.#arranged.documents) &&
			before.size === terminals.size &&
			[...terminals].every(([address, terminal]) => {
				const old = before.get(address);
				return old !== undefined && samePlace(old, terminal);
			});
		const now = same ? spaces : spacesOf(documents, terminals, this.#here.name);
		this.#arranged = { documents, terminals, spaces: now };
		return now;
	}

	#endedNow(): Ended[] {
		if (this.#lastEnded !== undefined) return this.#lastEnded;
		const spaces = Map.groupBy(this.#ended.values(), ({ address, labels }) =>
			qualified(labels.space, machineOf(address)),
		);
		this.#lastEnded = [...spaces].flatMap(([space, ended]) =>
			ended
				.sort((a, b) => b.created - a.created)
				.slice(0, ENDED)
				.map((terminal) => ({
					address: terminal.address,
					name: terminal.name || terminal.address,
					space,
					folder: terminal.launchFolder,
					project: projectName(terminal.labels.where, terminal.launchFolder, space),
					...(terminal.resume && { resume: terminal.resume }),
					program: terminal.status?.app || terminal.launchProgram,
					role: terminal.labels.role,
					parent: terminal.parent === undefined ? "" : this.#addressOf(terminal.parent),
					created: terminal.created,
				})),
		);
		return this.#lastEnded;
	}

	/** Whether the core still has `machine`; also true while its machines are not read yet. */
	#knows(machine: string): boolean {
		return this.#machines === undefined || this.#machines.some(({ name }) => name === machine);
	}

	#keep(terminal: WireTerminal): Kept {
		const last = this.#kept.get(terminal.address) ?? this.#away.get(terminal.address);
		// Another machine with the name gives the address to another terminal.
		const before = last?.terminal.created === terminal.created ? last : undefined;
		return {
			terminal,
			ownSeen: seenAfter(
				before && { word: before.terminal.status?.word, ownSeen: before.ownSeen },
				terminal.status?.word,
			),
		};
	}

	#event({ address, type, data }: Extract<Notice, { kind: "event" }>, now: number): void {
		const before = this.#kept.get(address)?.terminal;
		const after = this.#after(before, type, data, now);
		if (after === undefined) this.#kept.delete(address);
		else if (after !== before) this.#kept.set(address, this.#keep(after));
		if (type === "finished" && before !== undefined && isCoordinator(before)) this.#setEnded(address, before);
		else this.#eventOfEnded(address, type, data, now);
	}

	/** An event of a coordinator that ended: hc keeps its record, and labels can still change, until it is removed. */
	#eventOfEnded(address: string, type: string, data: Json, now: number): void {
		const ended = this.#ended.get(address);
		if (ended === undefined) return;
		switch (type) {
			case "created":
			case "restarted":
			case "removed":
				this.#setEnded(address, undefined);
				return;
			case "labels": {
				const after = changedBy(ended, type, data, now);
				this.#setEnded(address, isCoordinator(after) ? after : undefined);
				return;
			}
		}
	}

	#setEnded(address: string, terminal: WireTerminal | undefined): void {
		if (terminal === undefined) this.#ended.delete(address);
		else this.#ended.set(address, terminal);
		this.#lastEnded = undefined;
	}

	/** The terminal after an event; `undefined` once it is not live. */
	#after(
		before: WireTerminal | undefined,
		type: string,
		data: Extract<Notice, { kind: "event" }>["data"],
		now: number,
	): WireTerminal | undefined {
		switch (type) {
			case "created":
			case "restarted":
				return terminalOf(data);
			case "finished":
			case "removed":
				return undefined;
			default:
				return before && changedBy(before, type, data, now);
		}
	}

	#row({ terminal, ownSeen }: Kept): Terminal {
		const { address, status, labels, turn, foreground } = terminal;
		const program = status?.app || foreground?.name || terminal.launchProgram;
		const nested =
			labels.space === "" && terminal.parent !== undefined && this.#kept.has(this.#addressOf(terminal.parent));
		return {
			address,
			name: terminal.name,
			...(status === undefined && terminal.resume && { resume: terminal.resume }),
			group: status === undefined ? null : groupOf({ word: status.word, turn, seen: labels.seen, ownSeen, nested }),
			failed: status?.word === "error",
			pinned: labels.pinned,
			title: titleOf(terminal, program),
			program,
			role: labels.role,
			...(labels.before && {
				before: { ...labels.before, address: this.#addressOf(labels.before.address, machineOf(address)) },
			}),
			folder: foreground?.folder || terminal.launchFolder,
			parent: terminal.parent === undefined ? "" : this.#addressOf(terminal.parent),
			created: terminal.created,
			since: (terminal.since as EpochMs | undefined) ?? null,
			turn,
		};
	}

	/** A bare handoff address belongs to the agent’s machine. As in Herdr, a host counts only when unique. */
	#addressOf(parent: string, machineName?: string): string {
		const slash = parent.indexOf("/");
		if (slash < 0) return qualified(parent, machineName);
		const prefix = parent.slice(0, slash);
		const terminal = parent.slice(slash + 1);
		if (prefix === this.#here.id || prefix === this.#here.name) return terminal;
		const machines = this.#machines ?? [];
		const hosts = machines.filter(({ host }) => host === prefix);
		const machine =
			machines.find(({ name, id }) => name === prefix || id === prefix) ??
			(hosts.length === 1 ? hosts[0] : undefined);
		return machine === undefined ? parent : `${machine.name}/${terminal}`;
	}

	#machine({ name, state }: WireMachine): Machine {
		return { name, state: state === "connected" && !this.#fresh.has(name) ? "connecting" : stateOf(state) };
	}
}

/** The newer one of two answers of a machine; an answer without a document never replaces one. */
function newer(known: LayoutDocument | undefined, read: LayoutDocument): LayoutDocument {
	if (known === undefined) return read;
	if (read.version === undefined) return known;
	return known.version === undefined || read.version > known.version ? read : known;
}

function sameList(a: readonly LayoutDocument[], b: readonly LayoutDocument[]): boolean {
	return a.length === b.length && a.every((one, index) => one === b[index]);
}

function connectedOf(machines: readonly WireMachine[]): Set<string> {
	return new Set(machines.filter(({ state }) => state === "connected").map(({ name }) => name));
}

/** hc's machine state in the page's words; a word that is not known is no sign of a working link. */
function stateOf(state: string): Machine["state"] {
	switch (state) {
		case "connected":
		case "connecting":
			return state;
		case "needs_login":
			return "needs-login";
		default:
			return "unreachable";
	}
}

/** The spinner marks that agents put before their title, as Herdr strips them. */
const SPINNER = /^[\u2800-\u28ff·✢✳✶✻✽◐◑◒◓\s]+/u;

/** The terminal's title; its name when the title says nothing more than the program. */
function titleOf({ title, name, address }: WireTerminal, program: string): string {
	const shown = title.replace(SPINNER, "").trim();
	const plain = shown.toLowerCase().replaceAll(" ", "-");
	return shown === "" || plain === program.toLowerCase() ? name || shown || address : shown;
}

/** Whether nothing changed that places a terminal or names its space or tab (`spacesOf`). */
function samePlace(a: WireTerminal, b: WireTerminal): boolean {
	return (
		a.labels.space === b.labels.space &&
		a.labels.tab === b.labels.tab &&
		a.labels.tabName === b.labels.tabName &&
		a.labels.split === b.labels.split &&
		a.labels.role === b.labels.role &&
		a.labels.where === b.labels.where &&
		a.parent === b.parent &&
		a.name === b.name &&
		a.created === b.created
	);
}
