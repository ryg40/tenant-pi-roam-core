// One attached terminal, over two attachments of one connection:
//
// - The viewer types. It has a size, and hc gives the terminal the size of the viewer that attached, resized, focused
//   or typed last. `resumed` keeps the attaching itself from that while another viewer is there. It gets no credit:
//   hc stops its copy of the output at once.
// - The observer watches. It has no size, and only an observer hears of a new size in its place in the output.
//
// Only a page in use changes the size of the terminal, by `box` when it opens and by `take`. hc gives the terminal the
// size of a viewer that attaches while there is no other one, so without `box` the viewer attaches with the terminal's
// own size. Input also comes without the person (a report of the mouse), so a link whose viewer has another size than the
// terminal tells hc the terminal's own one before.
//
// hc confirms no input. But it reads a connection in order, and so does the machine of the terminal: the answer to a
// question proves that all input which was sent before the question has arrived.

import { CoreLink, FRAME, json, LinkLost, Refused } from "./core-link.ts";
import { type Cells, type Display, type InputKind, PROBE_ANSWER_MS, PROBE_MS } from "./socket-protocol.ts";

/** What a link tells. `onSize` comes first, then in its place in the output. */
export type LinkEvents = {
	readonly onSize: (size: Cells, created?: number) => void;
	readonly onOutput: (bytes: Uint8Array) => void;
	readonly onTitle: (title: string) => void;
	/** hc reported a change in whether the program is blocked on a prompt or permission card. */
	readonly onStatus?: (blocked: boolean) => void;
	/** hc answered a step of the opening. */
	readonly onStep?: (step: "core" | "viewer" | "observer") => void;
};

/** How a link ended for good. */
export type End = { readonly kind: "ended"; readonly exitCode: number | null } | { readonly kind: "gone" };

/** Lines of history that hc paints before the screen. */
const HISTORY = 2_000;

/** How long both attachments may take together, also while hc sends other frames. */
export const OPEN_MS = 10_000;

/**
 * The most that is held of the observer before both attachments are there. Output counts with its bytes, and hc sends at
 * most its first credit of it: 256 KiB (`WINDOW` in `wire.rs` of hc 0.1.22). So only a flood of sizes can get here.
 */
const HELD_MAX = 1024 * 1024;

/** What a held size counts: it needs no credit, and its body is tiny. */
const SIZE_COST = 256;

/** What the page gives for an opening. */
type View = { readonly box: Cells | null; readonly display: Display };

/** What both attachments ask for. */
type AttachAt = Cells & { readonly terminal: string };

/** An attached terminal, until `close`. */
export class TerminalLink {
	readonly #core: CoreLink;
	readonly #address: string;
	readonly #events: LinkEvents;
	readonly #over = Promise.withResolvers<End>();
	#viewer = 0;
	#reports = false;
	#observer = 0;
	/** The terminal's size, as the observer heard it last. */
	#size: Cells | undefined;
	/** The size that hc has for this link's viewer. */
	#claimed: Cells = { cols: 0, rows: 0 };
	/** The sizes asked for whose change was not heard yet. */
	#asked: Cells[] = [];
	#title = "";
	#blocked = false;
	#initialBlocked = false;
	/** When hc started the attached terminal (`created_ms`), if hc told it. */
	#created: number | undefined;
	/** The output and sizes of the observer until both attachments are there and have one start; then none is held. */
	#held: [number, Buffer][] | undefined = [];
	#heldBytes = 0;
	/** Ends the opening as lost; nothing after it. */
	#stopOpening: (error: LinkLost) => void = () => {};
	/** How much typed input was sent, and how much of it is known to have arrived. */
	#sent = 0;
	#arrived = 0;

	/**
	 * Attaches to `address`. The terminal takes the size `box` when no other viewer took one; `null`: it keeps its own.
	 * Nothing of the observer gets out before both attachments are there. An abort of `signal` (the page is gone) ends it.
	 */
	static async open(
		path: string,
		address: string,
		view: View,
		events: LinkEvents,
		signal: AbortSignal,
	): Promise<TerminalLink> {
		const core = await CoreLink.open(path);
		const link = new TerminalLink(core, address, events);
		const stop = Promise.withResolvers<never>();
		link.#stopOpening = stop.reject;
		const leave = () => stop.reject(new LinkLost("ended", "the page is gone"));
		// Frames of the observer count as a sign of life, so the limit of a call alone can go on for ever.
		const late = setTimeout(() => stop.reject(new LinkLost("silent", "no answer to terminal.attach")), OPEN_MS);
		try {
			// Even one attachment would change the size of the terminal.
			if (signal.aborted) throw new LinkLost("ended", "the page is gone");
			signal.addEventListener("abort", leave, { once: true });
			events.onStep?.("core");
			// A loss that came in one chunk with the last answer is in `stop` or `ended` before `#attach` goes on.
			await Promise.race([stop.promise, core.ended, link.#attach(view)]);
			const held = link.#held!;
			link.#held = undefined;
			for (const [kind, body] of held) link.#observed(kind, body);
			if (link.#initialBlocked) link.#emitBlocked(true);
			return link;
		} catch (error) {
			core.close();
			throw error;
		} finally {
			clearTimeout(late);
			signal.removeEventListener("abort", leave);
		}
	}

	/** Attaches viewer and observer at the same time: one trip to the machine of the terminal, not two. */
	async #attach({ box, display }: View): Promise<void> {
		this.#claimed = box ?? (await sizeOf(this.#core, this.#address));
		const at = { terminal: this.#address, ...this.#claimed };
		const [viewer, observer] = await Promise.all([
			this.#attachViewer({ ...at, display: displayOf(display) }),
			this.#attachObserver(at),
		]);
		if (viewer !== observer) throw new Refused("not_found", "terminal replaced");
		this.#created = viewer;
	}

	/** Attaches the viewer; answers the start of its terminal. */
	async #attachViewer(at: AttachAt & { readonly display: object }): Promise<number> {
		const { channel, result } = await this.#core.attach({ ...at, resumed: true }, (kind, body) =>
			this.#closed(kind, body),
		);
		this.#events.onStep?.("viewer");
		const terminal = json(result.terminal);
		// hc takes the name of a terminal too, and a name can go to another one.
		if (terminal.address !== this.#address) throw new Refused("not_found", "no address");
		this.#viewer = channel;
		this.#reports = result.automatic_input === true;
		this.#initialBlocked = isBlockedOf(terminal);
		return startOf(terminal);
	}

	/** Attaches the observer; answers the start of its terminal. */
	async #attachObserver(at: AttachAt): Promise<number> {
		const { channel, result } = await this.#core.attach(
			{ ...at, observe: true, resize_notifications: true, history: HISTORY },
			(kind, body) => this.#observed(kind, body),
		);
		this.#events.onStep?.("observer");
		const observed = json(result.terminal);
		if (observed.address !== this.#address) throw new Refused("not_found", "no address");
		if (result.resize_notifications !== true)
			throw new LinkLost("protocol", "the hc of this machine is too old: it tells no sizes");
		this.#observer = channel;
		return startOf(observed);
	}

	private constructor(core: CoreLink, address: string, events: LinkEvents) {
		this.#core = core;
		this.#address = address;
		this.#events = events;
		// The stream can close before `follow` waits for it.
		this.#over.promise.catch(() => {});
	}

	/** Follows the link to its end: answers the program's, and rejects with a `LinkLost` when only the link is over. */
	async follow(): Promise<End> {
		let timer: ReturnType<typeof setTimeout> | undefined;
		const probe = async (): Promise<never> => {
			for (;;) {
				const now = await this.#ask();
				const created = createdOf(now.created_ms);
				if (this.#created !== undefined && created !== undefined && created !== this.#created)
					this.#over.resolve({ kind: "gone" });
				else if (now.state === "finished") this.#over.resolve(endOf(now));
				const title = String(now.title || now.name || "");
				if (title !== this.#title) this.#events.onTitle(title);
				this.#title = title;
				this.#emitBlocked(isBlockedOf(now));
				await new Promise((resolve) => {
					timer = setTimeout(resolve, PROBE_MS);
				});
			}
		};
		try {
			return await Promise.race([this.#over.promise, this.#core.ended, probe()]);
		} finally {
			clearTimeout(timer);
			this.close();
		}
	}

	/** Detaches, behind all input. The program runs on. */
	close(): void {
		this.#core.close();
	}

	/** When hc started this attached terminal (`created_ms`), if told. */
	get created(): number | undefined {
		return this.#created;
	}

	/** Whether all typed input is known to have arrived. */
	get isWhole(): boolean {
		return this.#arrived === this.#sent;
	}

	/** Asks hc whether all typed input arrived, when that is not known. */
	async whole(): Promise<boolean> {
		if (!this.isWhole) await this.#ask().catch(() => {});
		return this.isWhole;
	}

	/** Sends input of the page to the program. */
	input(kind: InputKind, bytes: Uint8Array): void {
		if (kind === "typed") this.#sent += 1;
		if (this.#size !== undefined && this.#asked.length === 0 && !same(this.#claimed, this.#size))
			this.#claim(this.#size);
		this.#core.send(this.#viewer, FRAME.data, bytes);
	}

	/** The terminal takes the size `box` of the page, from whoever has it. */
	take(box: Cells): void {
		if (this.#size !== undefined && !same(this.#size, box)) this.#asked.push(box);
		this.#claim(box);
	}

	/**
	 * Passes on the size report of the page's terminal. hc leaves this one answer to its viewers, and takes it from the
	 * one whose size the terminal has. It is no typing: as such it would take the size.
	 */
	report(report: string): void {
		if (this.#reports) this.#core.send(this.#viewer, FRAME.automatic, Buffer.from(report));
	}

	/** The page has another look. */
	display(display: Display): void {
		this.#core.send(this.#viewer, FRAME.facts, Buffer.from(JSON.stringify(displayOf(display))));
	}

	/** The page has parsed `bytes` of output: hc may send as many more. */
	credit(bytes: number): void {
		const body = Buffer.alloc(4);
		body.writeUInt32LE(bytes);
		this.#core.send(this.#observer, FRAME.credit, body);
	}

	/** What hc knows of the terminal now. */
	async #ask() {
		const sent = this.#sent;
		const now = await this.#core.call("terminal.get", { terminal: this.#address }, PROBE_ANSWER_MS);
		this.#arrived = Math.max(this.#arrived, sent);
		return now;
	}

	#claim(size: Cells): void {
		this.#claimed = size;
		const body = Buffer.alloc(4);
		body.writeUInt16LE(size.cols, 0);
		body.writeUInt16LE(size.rows, 2);
		this.#core.send(this.#viewer, FRAME.resize, body);
	}

	#emitBlocked(next: boolean): void {
		if (next === this.#blocked) return;
		this.#blocked = next;
		this.#events.onStatus?.(next);
	}

	#observed(kind: number, body: Buffer): void {
		// A close never waits: it changes what the frames before it mean.
		if (this.#held !== undefined && kind !== FRAME.close) {
			this.#held.push([kind, body]);
			this.#heldBytes += kind === FRAME.data ? body.length : SIZE_COST;
			if (this.#heldBytes > HELD_MAX) this.#stopOpening(new LinkLost("silent", "output before terminal.attach"));
			return;
		}
		if (kind === FRAME.data) this.#events.onOutput(body);
		else if (kind === FRAME.resize) {
			const size = { cols: body.readUInt16LE(0), rows: body.readUInt16LE(2) };
			// The last size asked for may be the only one heard of; a size that nobody here asked for is another viewer's.
			const at = this.#asked.findLastIndex((asked) => same(asked, size));
			this.#asked = at < 0 ? [] : this.#asked.slice(at + 1);
			this.#size = size;
			this.#events.onSize(size, this.#created);
		} else this.#closed(kind, body);
	}

	/**
	 * hc closed a stream: with the facts of the end, or for another reason (a kept program that is replaced). An opening
	 * goes on after the end, so that the page gets the last screen; for another reason it is over.
	 */
	#closed(kind: number, body: Buffer): void {
		if (kind !== FRAME.close) return;
		const facts = json(body.length === 0 ? undefined : JSON.parse(body.toString()));
		if (typeof facts.finished_ms === "number") this.#over.resolve(endOf(facts));
		else {
			const lost = new LinkLost("ended", "hc closed the stream");
			this.#over.reject(lost);
			this.#stopOpening(lost);
		}
	}
}

/** The size that hc has for a terminal. */
async function sizeOf(core: CoreLink, address: string): Promise<Cells> {
	const { cols, rows } = await core.call("terminal.get", { terminal: address });
	return { cols: Number(cols), rows: Number(rows) };
}

/** Why an attempt or a link is over: the program's end, or a loss after which another attempt makes sense. */
export function whyOver(error: unknown): End | LinkLost {
	if (error instanceof LinkLost) return error;
	if (!(error instanceof Refused)) return new LinkLost("protocol", String(error));
	switch (error.kind) {
		case "finished":
			return { kind: "ended", exitCode: null };
		case "not_found":
		case "machine_unknown":
			return { kind: "gone" };
		case "unavailable":
			return new LinkLost("machine", error.message);
		default:
			return new LinkLost("protocol", error.message);
	}
}

/** The end as hc's facts of a terminal tell it. */
function endOf(facts: Readonly<Record<string, unknown>>): End {
	return { kind: "ended", exitCode: typeof facts.exit_code === "number" ? facts.exit_code : null };
}

/** The page's look in hc's form. */
function displayOf({ fg, bg, cell }: Display): object {
	return { fg, bg, cursor: fg, cell: [cell.width, cell.height] };
}

function same(a: Cells, b: Cells): boolean {
	return a.cols === b.cols && a.rows === b.rows;
}

/** The start of the terminal that an attachment names: only with it is it known that both have the same one. */
function startOf(terminal: Readonly<Record<string, unknown>>): number {
	const created = createdOf(terminal.created_ms);
	if (created === undefined)
		throw new LinkLost("protocol", "the hc of this machine is too old: it names no start of a terminal");
	return created;
}

/** A terminal's `created_ms` from hc, when present as a positive finite number. */
function createdOf(value: unknown): number | undefined {
	return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : undefined;
}

/** Whether a wire terminal record from hc reports the program as blocked. */
function isBlockedOf(record: Readonly<Record<string, unknown>>): boolean {
	const raw = record.status;
	return typeof raw === "object" && raw !== null && (raw as Readonly<Record<string, unknown>>).state === "blocked";
}
