// What hc's core sends (JSON from another program: each value is checked here, once), as the parts the list uses.

import { seenTurn } from "./status.ts";

/** A live terminal, as far as the list needs it. */
export type Terminal = {
	readonly address: string;
	/** As the core gives it: the machine in it may have another name than in `address`. */
	readonly parent: string | undefined;
	readonly name: string;
	readonly title: string;
	readonly launchFolder: string;
	readonly launchProgram: string;
	readonly foreground: { readonly name: string; readonly folder: string } | undefined;
	readonly labels: Labels;
	readonly turn: number;
	/** `undefined`: a plain shell. */
	readonly status: { readonly word: string; readonly app: string } | undefined;
	readonly since: number | undefined;
};

/** The labels that the list reads. */
export type Labels = {
	readonly seen: number | undefined;
	readonly pinned: boolean;
	/** The role that the herdr skill of tenant-pi gave it (`coordinator`, `worker`, ...), or `""`. */
	readonly role: string;
	/** A coordinator started it for a task of its own. */
	readonly task: boolean;
	/** Herdr shows it in a pane of its own. */
	readonly pane: boolean;
	/** `<space> / <tab>`, written by Herdr. */
	readonly where: string;
};

/** A machine as `machine.list` gives it. Addresses start with `name`; a core may call it by its `id` or `host`. */
export type WireMachine = {
	readonly name: string;
	readonly id: string;
	readonly host: string;
	readonly state: string;
	readonly why: string;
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
	| { readonly kind: "snapshot"; readonly seq: number; readonly terminals: readonly Terminal[] }
	| { readonly kind: "other" };

/** A JSON object whose members are not known. */
export type Json = { readonly [member: string]: unknown };

/** `value` as an object; one without members when it is something else. */
export function json(value: unknown): Json {
	return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Json) : {};
}

/** A message of the event stream. */
export function noticeOf(value: unknown): Notice {
	const { method, params: given } = json(value);
	const params = json(given);
	if (method === "missed") return { kind: "snapshot", ...snapshotOf(params) };
	if (method !== "event") return { kind: "other" };
	return {
		kind: "event",
		seq: number(params.seq) ?? 0,
		type: text(params.type),
		address: text(params.terminal),
		data: json(params.data),
	};
}

/** The live terminals of a snapshot (hc puts the finished ones in too), and the number of its last event. */
export function snapshotOf(value: unknown): { readonly seq: number; readonly terminals: readonly Terminal[] } {
	const { seq, terminals } = json(value);
	return { seq: number(seq) ?? 0, terminals: list(terminals).flatMap((one) => terminalOf(json(one)) ?? []) };
}

/** The machines of a `machine.list` answer. */
export function machinesOf(value: unknown): readonly WireMachine[] {
	return list(json(value).machines).map((one) => {
		const { name, id, host, state, why } = json(one);
		return { name: text(name), id: text(id), host: text(host), state: text(state), why: text(why) };
	});
}

/** A terminal's record; `undefined` for one that is not live. */
export function terminalOf(record: Json): Terminal | undefined {
	const address = text(record.address);
	if (address === "" || record.state !== "live") return undefined;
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
		since: number(record.status_ms) || undefined,
	};
}

/** `terminal` after an event of its own that changes a part of it; the same object for an event of no interest. */
export function changedBy(terminal: Terminal, type: string, data: Json, now: number): Terminal {
	switch (type) {
		case "status": {
			const status = statusOf(data.status);
			// hc leaves the time out of most status events: then it is now, if the word is another one.
			const since = number(data.status_ms) || (status?.word === terminal.status?.word ? terminal.since : now);
			return { ...terminal, status, since };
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
		task: text(labels["skill.coordinator"]) !== "",
		pane: text(labels["herdr.space"]) !== "",
		where: text(labels.where),
	};
}

function statusOf(value: unknown): Terminal["status"] {
	const { state, app } = json(value);
	return text(state) === "" ? undefined : { word: text(state), app: text(app) };
}

function foregroundOf(value: unknown): Terminal["foreground"] {
	const { name, cwd } = json(value);
	return text(name) === "" ? undefined : { name: text(name), folder: text(cwd) };
}

function text(value: unknown): string {
	return typeof value === "string" ? value : "";
}

function number(value: unknown): number | undefined {
	return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function list(value: unknown): readonly unknown[] {
	return Array.isArray(value) ? value : [];
}
