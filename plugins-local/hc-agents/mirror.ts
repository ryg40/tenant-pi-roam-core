// The terminals and machines of the local core, kept from its snapshots and events, and the page's list made of them.
// It outlives a lost link: what it remembers for an agent without a `herdr.seen` label must hold over a reconnect.

import type { EpochMs } from "@earendil-works/pi-roam/v1";
import { isCommandr } from "./commandr.ts";
import { type Agent, GROUPS, type Machine, type Overview } from "./own.ts";
import { groupOf, seenAfter } from "./status.ts";
import { changedBy, type Notice, type Terminal, terminalOf, type WireMachine } from "./wire.ts";

/** A terminal, and whether the end of its work counts as looked at when no label tells (`seenAfter`). */
type Kept = { readonly terminal: Terminal; readonly ownSeen: boolean };

/** What the core told, and the list made of it. */
export class Mirror {
	#kept = new Map<string, Kept>();
	/** The last known terminals of remote machines that a snapshot left out because they were away. */
	#away = new Map<string, Kept>();
	#seq = 0;
	/** The local machine's name and id, as its core calls it. */
	#here = { name: "", id: "" };
	/** `undefined` until the link's first `machine.list`. */
	#machines: readonly WireMachine[] | undefined;
	/** The connected machines whose terminals were read since they connected. */
	#fresh = new Set<string>();
	/** The rows handed out last: an unchanged row stays the same object, so a page is sent only what changed. */
	#rows = new Map<string, Agent>();

	/** A new link to the core with this name and id: the machines are not known again. */
	linked(name: string, id: string): void {
		this.#here = { name, id };
		this.#machines = undefined;
		this.#fresh = new Set();
	}

	/** All terminals, as the core gives them at event `seq`. */
	snapshot(seq: number, terminals: readonly Terminal[]): void {
		this.#seq = seq;
		const kept = new Map(terminals.map((terminal) => [terminal.address, this.#keep(terminal)]));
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
	}

	/** A message of the event stream. An event from before the last snapshot is already in it. */
	notice(notice: Notice, now: number): void {
		switch (notice.kind) {
			case "snapshot":
				this.snapshot(notice.seq, notice.terminals);
				return;
			case "event":
				if (notice.seq > this.#seq) this.#event(notice, now);
				return;
			case "other":
				return;
		}
	}

	/**
	 * The machines as they are now. True when one connected since the last answer: its terminals are as old as its loss,
	 * so its agents stay out until the next snapshot (the core's own after a return, `missed`, or the one asked for).
	 */
	machines(machines: readonly WireMachine[]): boolean {
		const connected = connectedOf(machines);
		const first = this.#machines === undefined;
		this.#machines = machines;
		if (first) this.#fresh = connected;
		else for (const name of this.#fresh) if (!connected.has(name)) this.#fresh.delete(name);
		return connected.size > this.#fresh.size;
	}

	/** The list now; only for a live link that gave a snapshot and the machines. */
	overview(): Overview {
		const rows = new Map<string, Agent>();
		for (const kept of this.#kept.values()) {
			const row = this.#row(kept);
			if (row === undefined) continue;
			const before = this.#rows.get(row.address);
			rows.set(row.address, before !== undefined && sameRow(before, row) ? before : row);
		}
		this.#rows = rows;
		return {
			kind: "live",
			machines: (this.#machines ?? []).map((one) => this.#machine(one)),
			agents: [...rows.values()].sort(byPlace),
		};
	}

	/** Whether the core still has `machine`; also true while its machines are not read yet. */
	#knows(machine: string): boolean {
		return this.#machines === undefined || this.#machines.some(({ name }) => name === machine);
	}

	#keep(terminal: Terminal): Kept {
		const before = this.#kept.get(terminal.address) ?? this.#away.get(terminal.address);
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
	}

	/** The terminal after an event; `undefined` once it is not live. */
	#after(before: Terminal | undefined, type: string, data: Extract<Notice, { kind: "event" }>["data"], now: number) {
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

	/** An agent's row; `undefined` for a plain shell and for a terminal of a machine that does not answer. */
	#row({ terminal, ownSeen }: Kept): Agent | undefined {
		const { address, status, labels, turn, foreground } = terminal;
		const machine = machineOf(address);
		if (status === undefined || (machine !== undefined && !this.#fresh.has(machine))) return undefined;
		const program = status.app || foreground?.name || terminal.launchProgram;
		const nested = !labels.pane && terminal.parent !== undefined && this.#kept.has(this.#addressOf(terminal.parent));
		return {
			address,
			group: groupOf({ word: status.word, turn, seen: labels.seen, ownSeen, nested }),
			pinned: labels.pinned,
			title: titleOf(terminal, program),
			program,
			space: labels.where,
			machine: machine ?? this.#here.name,
			folder: foreground?.folder || terminal.launchFolder,
			since: (terminal.since as EpochMs | undefined) ?? null,
			turn,
			quiet: isQuiet(terminal),
			commandr: isCommandr(terminal),
		};
	}

	/** A parent as an address of this list, by the rule of Herdr's `live_for`: a host counts only when it is unique. */
	#addressOf(parent: string): string {
		const slash = parent.indexOf("/");
		if (slash < 0) return parent;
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

	#machine({ name, state, why }: WireMachine): Machine {
		return { name, state: state === "connected" && !this.#fresh.has(name) ? "connecting" : stateOf(state), why };
	}
}

function connectedOf(machines: readonly WireMachine[]): Set<string> {
	return new Set(machines.filter(({ state }) => state === "connected").map(({ name }) => name));
}

/**
 * Whether an agent makes no noise, by Herdr's rule (`alert_for`): a helper reports to its parent, and a terminal in no
 * space is not the person's. Unlike in Herdr, a coordinator is loud: after a handoff it has a parent, and nobody else
 * waits for it.
 */
function isQuiet({ parent, labels }: Terminal): boolean {
	return !labels.pane || (labels.role !== "coordinator" && (labels.task || parent !== undefined));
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

/** The machine in an address (`laptop/t7`); `undefined` for the local one. */
function machineOf(address: string): string | undefined {
	const slash = address.lastIndexOf("/");
	return slash < 0 ? undefined : address.slice(0, slash);
}

/** The spinner marks that agents put before their title, as Herdr strips them. */
const SPINNER = /^[\u2800-\u28ff·✢✳✶✻✽◐◑◒◓\s]+/u;

/** The terminal's title; its name when the title says nothing more than the program. */
function titleOf({ title, name, address }: Terminal, program: string): string {
	const shown = title.replace(SPINNER, "").trim();
	const plain = shown.toLowerCase().replaceAll(" ", "-");
	return shown === "" || plain === program.toLowerCase() ? name || shown || address : shown;
}

/** By group, the pinned first, then the newest change. */
function byPlace(a: Agent, b: Agent): number {
	return (
		GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group) ||
		Number(b.pinned) - Number(a.pinned) ||
		(b.since ?? 0) - (a.since ?? 0) ||
		(a.address < b.address ? -1 : 1)
	);
}

function sameRow(a: Agent, b: Agent): boolean {
	return (
		a.group === b.group &&
		a.pinned === b.pinned &&
		a.title === b.title &&
		a.program === b.program &&
		a.space === b.space &&
		a.machine === b.machine &&
		a.folder === b.folder &&
		a.since === b.since &&
		a.turn === b.turn &&
		a.quiet === b.quiet &&
		a.commandr === b.commandr
	);
}
