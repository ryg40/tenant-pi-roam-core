// What hc's core sends (JSON from another program: each value is checked here, once), as the parts the window uses.
// After the file of the same name in `plugins-local/hc-agents`, with the labels and the documents of the layout.

import { RESUME_PROGRAMS } from "./first-look.ts";
import type { Terminal } from "./own.ts";
import { seenTurn } from "./status.ts";
import { teamTabOf } from "./team.ts";

/** A terminal, as far as the window needs it. */
export type WireTerminal = {
	readonly address: string;
	/** As the core gives it: the machine in it may have another name than in `address`. */
	readonly parent: string | undefined;
	readonly name: string;
	readonly title: string;
	readonly launchFolder: string;
	readonly launchProgram: string;
	/** Last session this terminal named, also after the agent clears its record. */
	readonly resume?: Terminal["resume"];
	readonly foreground: { readonly name: string; readonly folder: string } | undefined;
	readonly labels: Labels;
	readonly turn: number;
	/** `undefined`: a plain shell. */
	readonly status: { readonly word: string; readonly app: string } | undefined;
	readonly since: number | undefined;
	/** When the core started it; 0 when it does not say. */
	readonly created: number;
};

/** The labels that the window reads; Herdr gives them. A label that is not there is `""`. */
export type Labels = {
	readonly seen: number | undefined;
	readonly pinned: boolean;
	readonly role: string;
	/** Where Herdr shows it: the ids of a space and a tab, as the core of its machine names them. */
	readonly space: string;
	readonly tab: string;
	/** The name for a tab that this terminal makes. */
	readonly tabName: string;
	/** Where a new pane goes: `right`, `down` or `auto`. */
	readonly split: string;
	/** `<space> / <tab>` in words, written by Herdr. */
	readonly where: string;
	readonly before?: Terminal["before"];
};

/** A machine as `machine.list` gives it. Addresses start with `name`; a core may call it by its `id` or `host`. */
export type WireMachine = {
	readonly name: string;
	readonly id: string;
	readonly host: string;
	readonly state: string;
	/** A short-lived one of an agent: Herdr leaves it out. */
	readonly temporary: boolean;
};

/** The live terminals, the coordinators among the finished ones, and the number of the last event in both. */
export type Snapshot = {
	readonly seq: number;
	readonly terminals: readonly WireTerminal[];
	readonly ended: readonly WireTerminal[];
};

/** One message of the event stream. */
export type Notice =
	| {
			readonly kind: "event";
			readonly seq: number;
			readonly type: string;
			readonly address: string;
			readonly data: Json;
	  }
	| ({ readonly kind: "snapshot" } & Snapshot)
	| { readonly kind: "document" }
	| { readonly kind: "other" };

/** A JSON object whose members are not known. */
export type Json = { readonly [member: string]: unknown };

/** `value` as an object; one without members when it is something else. */
export function json(value: unknown): Json {
	return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Json) : {};
}

/** `value` as a list; an empty one when it is something else. */
export function list(value: unknown): readonly unknown[] {
	return Array.isArray(value) ? value : [];
}

/** `value` as a text; `""` when it is something else. */
export function text(value: unknown): string {
	return typeof value === "string" ? value : "";
}

/** `value` as a finite number, if it is one. */
export function number(value: unknown): number | undefined {
	return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

/** A message of the event stream. */
export function noticeOf(value: unknown): Notice {
	const { method, params: given } = json(value);
	const params = json(given);
	if (method === "missed") return { kind: "snapshot", ...snapshotOf(params) };
	if (method !== "event") return { kind: "other" };
	if (params.type === "doc") return { kind: "document" };
	return {
		kind: "event",
		seq: number(params.seq) ?? 0,
		type: text(params.type),
		address: text(params.terminal),
		data: json(params.data),
	};
}

/** A snapshot. hc lists its finished terminals until they are removed, and keeps many. */
export function snapshotOf(value: unknown): Snapshot {
	const { seq, terminals } = json(value);
	const records = list(terminals).map(json);
	return {
		seq: number(seq) ?? 0,
		terminals: records.flatMap((one) => terminalOf(one) ?? []),
		ended: records.flatMap((one) => {
			const terminal = one.state === "finished" ? recordOf(one) : undefined;
			return terminal !== undefined && isCoordinator(terminal) ? [terminal] : [];
		}),
	};
}

/** Whether a terminal is or was the coordinator of its space. */
export function isCoordinator({ labels }: WireTerminal): boolean {
	return teamTabOf(labels.role) === "coordinator";
}

/** The machines of a `machine.list` answer. */
export function machinesOf(value: unknown): readonly WireMachine[] {
	return list(json(value).machines).map((one) => {
		const { name, id, host, state, temporary } = json(one);
		return { name: text(name), id: text(id), host: text(host), state: text(state), temporary: temporary === true };
	});
}

/** A terminal's record; `undefined` for one that is not live. */
export function terminalOf(record: Json): WireTerminal | undefined {
	return record.state === "live" ? recordOf(record) : undefined;
}

function recordOf(record: Json): WireTerminal | undefined {
	const address = text(record.address);
	if (address === "") return undefined;
	return {
		address,
		parent: text(record.parent) || undefined,
		name: text(record.name),
		title: text(record.title),
		launchFolder: text(record.cwd),
		launchProgram: text(list(record.argv)[0]).split("/").at(-1) ?? "",
		foreground: foregroundOf(record.foreground),
		labels: labelsOf(record.labels),
		turn: number(record.turn) ?? 0,
		status: statusOf(record.status),
		resume: resumeOf(record.records),
		since: number(record.status_ms) || undefined,
		created: number(record.created_ms) ?? 0,
	};
}

/** `terminal` after an event of its own that changes a part of it; the same object for an event of no interest. */
export function changedBy(terminal: WireTerminal, type: string, data: Json, now: number): WireTerminal {
	switch (type) {
		case "status": {
			const status = statusOf(data.status);
			// hc leaves the time out of most status events: then it is now, if the word is another one.
			const since = number(data.status_ms) || (status?.word === terminal.status?.word ? terminal.since : now);
			return { ...terminal, status, since, resume: resumeOf(data.records) ?? terminal.resume };
		}
		case "turn":
			return { ...terminal, turn: number(data.turn) ?? terminal.turn };
		case "title":
			return { ...terminal, title: text(data.title) };
		case "foreground":
			return { ...terminal, foreground: foregroundOf(data) };
		case "labels":
			return { ...terminal, labels: labelsOf(data.labels) };
		default:
			return terminal;
	}
}

function labelsOf(value: unknown): Labels {
	const labels = json(value);
	return {
		seen: seenTurn(text(labels["herdr.seen"]) || undefined),
		pinned: text(labels["herdr.pinned"]) !== "",
		role: text(labels["skill.role"]),
		space: text(labels["herdr.space"]),
		tab: text(labels["herdr.tab"]),
		tabName: text(labels["herdr.tab.name"]),
		split: text(labels["herdr.split"]),
		where: text(labels.where),
		before: beforeOf(text(labels["skill.before"])),
	};
}

/** The kit puts the direct predecessor first, sometimes after its terminal has already gone. */
function beforeOf(label: string): Terminal["before"] {
	if (!label) return;
	try {
		const first = json(list(JSON.parse(label))[0]);
		const address = text(first.address);
		const created = number(first.created_ms);
		if (address && created) return { address, terminal: String(created), name: text(first.name) };
	} catch {
		// An unreadable label names no predecessor.
	}
}

function resumeOf(records: unknown): Terminal["resume"] {
	const chat = json(json(records)["desktop-chat"]);
	const program = RESUME_PROGRAMS.get(text(chat.app));
	const session = text(program === "pi" ? chat.msg : chat.title);
	return program && session ? { program, session } : undefined;
}

function statusOf(value: unknown): WireTerminal["status"] {
	const { state, app } = json(value);
	return text(state) === "" ? undefined : { word: text(state), app: text(app) };
}

function foregroundOf(value: unknown): WireTerminal["foreground"] {
	const { name, cwd } = json(value);
	return text(name) === "" ? undefined : { name: text(name), folder: text(cwd) };
}
