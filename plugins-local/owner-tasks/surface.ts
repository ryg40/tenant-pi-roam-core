// Reads the A2UI surfaces of the owner-task producer: which rows are open, and which Buttons the producer drew. The
// shape is the one of `owner-popup/a2ui.ts` in tenant-pi (`buildRawSurfaceLayout`): one surface for each coordinator,
// the open rows in `left`, the answered ones in `right`. Only what the root reaches counts: an update leaves the parts
// of older rows behind. The rules of answers (risk, versions, receipt) stay with the producer.

/** A JSON object whose members are not known (a trust boundary: the producer is another program). */
type Json = { readonly [member: string]: unknown };

/** The parts of one surface by their id. */
export type Parts = ReadonlyMap<string, Json>;

/** A row as the surface draws it. */
export type Row = {
	readonly label: string;
	readonly text: string;
	readonly lines: readonly string[];
	readonly note: string;
	/** The producer's name of the question; an answered row and one that is still written have none. */
	readonly draftKey: string | undefined;
	readonly maxLength: number | undefined;
	readonly choices: readonly { readonly id: string; readonly text: string; readonly chosen: boolean }[];
	readonly confirm: { readonly version: string; readonly text: string } | undefined;
	/** The answer of an answered row. */
	readonly answer: string | undefined;
};

/** One surface as the page needs it. */
export type Surface = {
	readonly name: string;
	readonly space: string;
	readonly revision: string;
	readonly status: readonly string[];
	readonly rows: readonly Row[];
	readonly send: { readonly version: string; readonly text: string } | undefined;
	readonly buttons: readonly Button[];
};

/** A Button that the producer drew. */
export type Button = {
	readonly id: string;
	readonly name: string;
	readonly text: string;
	readonly literals: Readonly<Record<string, string>>;
	/** The context members that take the text of a field (`other_A`). */
	readonly bound: readonly string[];
};

const VERSION = "1.0";
const PREFIX = "owner-tasks:";

/** The title of a surface whose coordinator has no space. */
const NO_SPACE = "Owner tasks";

/** How the producer marks a picked answer that waits for its Confirm. */
const CHOSEN = "Chosen: ";

/** The parts of a surface that hold a line for the owner. */
const STATUS = ["status_line", "pending_text", "more_rows_note", "more_answered_note"];

/** The surfaces of one producer: `apply` takes each of its frames. */
export class Surfaces {
	readonly #parts = new Map<string, Map<string, Json>>();

	/** The surfaces by the address of their coordinator. */
	get all(): ReadonlyMap<string, Parts> {
		return this.#parts;
	}

	/** Applies the messages of one frame; answers the addresses that they name. Throws for what is no frame. */
	apply(frame: string): ReadonlySet<string> {
		const messages: unknown = JSON.parse(frame);
		if (!Array.isArray(messages)) throw new Error("a frame that is no list");
		const named = new Set<string>();
		for (const message of messages.map(json)) {
			if (message.version !== VERSION) throw new Error(`version ${String(message.version)}`);
			const { createSurface, updateComponents, deleteSurface } = message;
			const body = json(createSurface ?? updateComponents ?? deleteSurface);
			const id = text(body.surfaceId);
			if (!id.startsWith(PREFIX)) continue;
			const address = id.slice(PREFIX.length);
			named.add(address);
			if (deleteSurface !== undefined) {
				this.#parts.delete(address);
				continue;
			}
			const parts = createSurface === undefined ? this.#parts.get(address) : new Map<string, Json>();
			if (parts === undefined) continue;
			for (const part of list(body.components).map(json)) parts.set(text(part.id), part);
			this.#parts.set(address, parts);
		}
		return named;
	}
}

/** What the parts of a surface show. */
export function surfaceOf(parts: Parts): Surface {
	const shown = reached(parts);
	const buttons = shown.flatMap((part) => buttonOf(part, parts) ?? []);
	const textOf = (id: string) => text(shown.find((part) => part.id === id)?.text);
	const send = buttons.find(({ name }) => name === "send");
	const version = send?.literals.answerVersion;
	const space = textOf("hdr_title");
	return {
		name: textOf("hdr_coord").split(" · ").slice(0, -1).join(" · "),
		space: space === NO_SPACE ? "" : space,
		revision: buttons.find(({ literals }) => literals.targetRevision)?.literals.targetRevision ?? "",
		status: STATUS.map(textOf).filter((line) => line !== ""),
		rows: shown.flatMap((part) => rowOf(part, parts, buttons) ?? []),
		// The version of no answer is an empty text: then there is nothing to send.
		send: send === undefined || !version ? undefined : { version, text: send.text },
		buttons,
	};
}

/** The message that presses `button`; `own` is the text of its field. */
export function pressOf(address: string, button: Button, own: string): string {
	const context = { ...button.literals, ...Object.fromEntries(button.bound.map((key) => [key, own])) };
	return JSON.stringify({
		version: VERSION,
		action: {
			name: button.name,
			surfaceId: `${PREFIX}${address}`,
			sourceComponentId: button.id,
			timestamp: new Date().toISOString(),
			context,
		},
	});
}

/** The parts that the root reaches, in the order in which they show. */
function reached(parts: Parts): readonly Json[] {
	const found = new Map<string, Json>();
	const walk = (id: string) => {
		const part = parts.get(id);
		if (part === undefined || found.has(id)) return;
		found.set(id, part);
		if (typeof part.child === "string") walk(part.child);
		for (const child of list(part.children)) walk(text(child));
	};
	walk("root");
	return [...found.values()];
}

const ROW = "open_text_";

/** The row whose text `part` is. */
function rowOf(part: Json, parts: Parts, buttons: readonly Button[]): Row | undefined {
	const id = text(part.id);
	if (!id.startsWith(ROW)) return undefined;
	const label = id.slice(ROW.length);
	const own = buttons.filter(({ literals }) => literals.targetLabel === label);
	const field = json(parts.get(`other_${label}`));
	const answered = own.some(({ name }) => name === "toggle");
	const extensions = json(json(field["@metadata"]).extensions);
	const confirm = own.find(({ name }) => name === "confirm");
	return {
		label,
		...wordsOf(text(part.text), label),
		draftKey: text(extensions.walkr_draftKey) || undefined,
		maxLength: own.some(({ name }) => name === "other") ? Number(extensions.walkr_maxLength) || 1_000 : undefined,
		choices: own.flatMap(({ name, literals, text: words, id: button }) =>
			name === "choose" && literals.optionId !== undefined
				? {
						id: literals.optionId,
						text: words.startsWith(CHOSEN) ? words.slice(CHOSEN.length) : words,
						chosen: parts.get(button)?.variant === "primary",
					}
				: [],
		),
		confirm:
			confirm === undefined
				? undefined
				: {
						version: confirm.literals.answerVersion ?? "",
						text: text(parts.get(confirm.id.replace("confirm_", "confirm_msg_"))?.text),
					},
		answer: answered ? text(field.text) : undefined,
	};
}

/** `[A] · risk · confirm — Decide: ...`, then a line `    - ...` for each line of context. */
function wordsOf(all: string, label: string): Pick<Row, "text" | "lines" | "note"> {
	const [first = "", ...lines] = all.split("\n");
	const words = first.startsWith(`[${label}]`) ? first.slice(label.length + 2) : first;
	const tagged = /^ · (.+?) — (.*)$/.exec(words);
	return {
		text: (tagged?.[2] ?? words).trim(),
		note: tagged?.[1] ?? "",
		lines: lines.map((line) => line.replace(/^\s*- /, "")),
	};
}

function buttonOf(part: Json, parts: Parts): Button | undefined {
	if (part.component !== "Button") return undefined;
	const { name, context } = json(json(part.action).event);
	const members = Object.entries(json(context));
	return {
		id: text(part.id),
		name: text(name),
		text: text(parts.get(text(part.child))?.text),
		literals: Object.fromEntries(
			members.flatMap(([key, value]) => (typeof value === "string" ? [[key, value]] : [])),
		),
		bound: members.flatMap(([key, value]) => (typeof value === "string" ? [] : key)),
	};
}

function json(value: unknown): Json {
	return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Json) : {};
}

function text(value: unknown): string {
	return typeof value === "string" ? value : "";
}

function list(value: unknown): readonly unknown[] {
	return Array.isArray(value) ? value : [];
}
