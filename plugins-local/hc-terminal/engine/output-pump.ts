// What the attach socket delivered, parsed into the page's terminal in time slices: a small idle live chunk (up to
// `OUTPUT_SLICE_BYTES`, after `FAST_COOLDOWN_MS`) parses on the next microtask, and larger or closely spaced bursts
// parse for up to `OUTPUT_BUDGET_MS` per animation frame so a flood (`find /`) never starves the page. A snapshot is
// parsed in the same slices: a large screen and its scrollback would block the page otherwise. Acknowledgements follow
// parsing, each byte once (even when the target paces DOM drawing during a flood), so the server slows down for a busy
// page. A snapshot and another viewer's resize keep their place in the stream.

/** Eligibility of an output chunk for OSC 52 clipboard writes, decided on receipt and preserved across coalescing. */
export type OutputGate = "allowed" | "hidden" | "replay";

/** One thing the socket delivered, in order. */
export type Delivered =
	| { readonly kind: "bytes"; readonly bytes: Uint8Array; readonly gate?: OutputGate; readonly echoKey?: number }
	/** The screen as it is: the terminal starts over at this size with these bytes. */
	| { readonly kind: "snapshot"; readonly cols: number; readonly rows: number; readonly bytes: Uint8Array }
	/** The terminal's size changed (another viewer, the agent, or this page's own resize coming back). */
	| { readonly kind: "size"; readonly cols: number; readonly rows: number }
	/** The server answered this mark: the output before it holds the answers to all input before the mark. */
	| { readonly kind: "marked"; readonly mark: number };

/**
 * One step the pump applies, in order: output, a resize, or a snapshot's parts: its terminal made anew at its size
 * (`reset`), its bytes (as output, in slices), then its end (`restored`: the screen is whole now).
 */
export type Applied =
	| { readonly kind: "bytes"; readonly bytes: Uint8Array; readonly gate?: OutputGate; readonly echoKey?: number }
	| { readonly kind: "reset"; readonly cols: number; readonly rows: number }
	| { readonly kind: "restored" }
	| { readonly kind: "size"; readonly cols: number; readonly rows: number }
	| { readonly kind: "marked"; readonly mark: number };

/** Where a parse turn ran: inside an animation frame (`frame`) or outside one (`layout`: microtask, timer, return). */
export type ParseOrigin = "frame" | "layout";

/** What the pump parses into. */
export type PumpTarget = {
	/** Whether the terminal can take output now (libghostty loaded); the pump waits until `resume`. */
	readonly ready: () => boolean;
	readonly apply: (applied: Applied) => void;
	/** `bytes` of output were parsed (to acknowledge) and the screen is to be drawn now. */
	readonly parsed: (bytes: number, origin: ParseOrigin) => void;
};

/** Main-thread time per animation frame for parsing output. */
const OUTPUT_BUDGET_MS = 8;

/** Main-thread time spent parsing up to the mark synchronously when returning to a kept terminal. */
const RETURN_BUDGET_MS = 50;

/** How often a hidden terminal parses queued output, and its slice per tick (no animation frames while hidden). */
const HIDDEN_MS = 200;
const HIDDEN_BUDGET_MS = 4;

/** The largest piece of output parsed at once: small enough that slow sequences stay near one frame. */
const OUTPUT_SLICE_BYTES = 4 * 1024;

/** Minimum gap (ms) between idle microtask parses so bursts and floods stay batched in animation frames. */
const FAST_COOLDOWN_MS = 12;

/** A snapshot's end: one value. */
const RESTORED: Applied = { kind: "restored" };

type Item = Applied | { readonly kind: "mark" };

/** Marks the place in the queue up to where output must be parsed before the terminal is live. */
const MARK: Item = { kind: "mark" };

/** A queue of delivered output, parsed into `target` frame by frame. */
export class OutputPump {
	readonly #target: PumpTarget;
	#queue: Item[] = [];
	#marked = false;
	#frame = 0;
	#micro = false;
	#hidden = false;
	#timer: ReturnType<typeof setTimeout> | undefined;
	#lastFastAt = Number.NEGATIVE_INFINITY;

	constructor(target: PumpTarget) {
		this.#target = target;
	}

	/** Queues `delivered` (a snapshot as its parts). */
	push(delivered: Delivered): void {
		let fast = false;
		if (delivered.kind === "snapshot") {
			const { cols, rows, bytes } = delivered;
			this.#queue.push({ kind: "reset", cols, rows });
			if (bytes.length > 0) this.#queue.push({ kind: "bytes", bytes, gate: "replay" });
			this.#queue.push(RESTORED);
		} else if (delivered.kind === "bytes") {
			if (delivered.bytes.length === 0) return;
			fast =
				!this.#hidden &&
				!this.#marked &&
				this.#queue.length === 0 &&
				this.#frame === 0 &&
				!this.#micro &&
				delivered.bytes.length <= OUTPUT_SLICE_BYTES &&
				performance.now() - this.#lastFastAt >= FAST_COOLDOWN_MS &&
				this.#target.ready();
			this.#queue.push(delivered);
		} else {
			this.#queue.push(delivered);
		}
		if (fast) {
			this.#micro = true;
			this.#lastFastAt = performance.now();
			queueMicrotask(() => {
				if (!this.#micro) return;
				this.#micro = false;
				if (!this.#hidden && this.#queue.length > 0) this.#parse(OUTPUT_BUDGET_MS, false, "layout");
			});
			return;
		}
		this.resume();
	}

	/** Places the ready mark at the end of what is queued now; output pushed later sits behind it. */
	mark(): void {
		this.#clearMark();
		if (this.#queue.length === 0) return;
		this.#queue.push(MARK);
		this.#marked = true;
	}

	/** Drops what is queued (a snapshot or a new socket replaces it), answering the bytes dropped. */
	drop(): number {
		this.#micro = false;
		let bytes = 0;
		for (const item of this.#queue) if (item.kind === "bytes") bytes += item.bytes.length;
		this.#queue = [];
		this.#marked = false;
		return bytes;
	}

	/** Parses at the next frame (or on a slower timer while hidden), if anything is queued. */
	resume(): void {
		if (this.#queue.length === 0) return;
		if (this.#hidden) {
			if (this.#timer !== undefined) return;
			this.#timer = setTimeout(() => {
				this.#timer = undefined;
				this.#parse(HIDDEN_BUDGET_MS, false, "layout");
			}, HIDDEN_MS);
			return;
		}
		if (this.#frame !== 0 || this.#micro) return;
		this.#frame = requestAnimationFrame(() => {
			this.#frame = 0;
			this.#parse(OUTPUT_BUDGET_MS, false, "frame");
		});
	}

	/** Switches to low-frequency background parsing with no animation frames while the terminal is hidden. */
	hide(): void {
		if (this.#hidden) return;
		this.#hidden = true;
		this.#micro = false;
		this.#clearMark();
		cancelAnimationFrame(this.#frame);
		this.#frame = 0;
		this.resume();
	}

	/** Returns to animation-frame parsing, marks what is queued now, and parses up to the mark until 50 ms pass (the slice that crosses 50 ms finishes). */
	show(): void {
		if (!this.#hidden) return;
		this.#hidden = false;
		clearTimeout(this.#timer);
		this.#timer = undefined;
		if (this.#queue.length === 0) return;
		this.mark();
		this.#parse(RETURN_BUDGET_MS, true, "layout");
	}

	/** Whether output or a resize before the ready mark is still queued. */
	get marked(): boolean {
		return this.#marked;
	}

	/** Whether any queued output, resize or snapshot step still waits to be parsed. */
	get pending(): boolean {
		return this.#queue.length > 0;
	}

	/** Parses one budget slice immediately when visible and not restoring (e.g. when a blocked prompt arrives). */
	flush(): void {
		if (this.#hidden || this.#marked || this.#queue.length === 0 || !this.#target.ready()) return;
		this.#micro = false;
		cancelAnimationFrame(this.#frame);
		this.#frame = 0;
		this.#parse(OUTPUT_BUDGET_MS, false, "layout");
	}

	/** Stops parsing. */
	stop(): void {
		cancelAnimationFrame(this.#frame);
		this.#frame = 0;
		this.#micro = false;
		clearTimeout(this.#timer);
		this.#timer = undefined;
		this.#queue = [];
		this.#marked = false;
	}

	#clearMark(): void {
		if (!this.#marked) return;
		const at = this.#queue.indexOf(MARK);
		if (at >= 0) this.#queue.splice(at, 1);
		this.#marked = false;
	}

	/** Parses for up to `budget` ms, tells the target, and goes on later while output is queued. */
	#parse(budget: number, upToMark: boolean, origin: ParseOrigin): void {
		if (!this.#target.ready()) return;
		const deadline = performance.now() + budget;
		let parsed = 0;
		while (this.#queue.length > 0 && performance.now() < deadline) {
			const next = this.#queue[0]!;
			if (next.kind === "mark") {
				this.#queue.shift();
				this.#marked = false;
				if (upToMark) break;
				continue;
			}
			if (next.kind === "bytes") {
				const slice = this.#takeBytes();
				this.#target.apply(slice);
				parsed += slice.bytes.length;
				continue;
			}
			this.#queue.shift();
			this.#target.apply(next);
		}
		if (this.#queue[0]?.kind === "mark") {
			this.#queue.shift();
			this.#marked = false;
		}
		this.#target.parsed(parsed, origin);
		this.resume();
	}

	/** Takes up to `OUTPUT_SLICE_BYTES` of leading bytes chunks with the same `gate`, coalescing small chunks. */
	#takeBytes(): Extract<Applied, { readonly kind: "bytes" }> {
		const first = this.#queue[0] as Extract<Applied, { readonly kind: "bytes" }>;
		const gate: OutputGate = first.gate ?? "allowed";
		if (first.bytes.length > OUTPUT_SLICE_BYTES) {
			const key = first.echoKey === undefined ? {} : { echoKey: first.echoKey };
			this.#queue[0] = { kind: "bytes", bytes: first.bytes.subarray(OUTPUT_SLICE_BYTES), gate, ...key };
			return { kind: "bytes", bytes: first.bytes.subarray(0, OUTPUT_SLICE_BYTES), gate, ...key };
		}
		const second = this.#queue[1];
		if (
			second?.kind !== "bytes" ||
			(second.gate ?? "allowed") !== gate ||
			first.bytes.length + second.bytes.length > OUTPUT_SLICE_BYTES
		) {
			this.#queue.shift();
			return first;
		}
		let total = 0;
		let count = 0;
		while (count < this.#queue.length) {
			const item = this.#queue[count]!;
			if (
				item.kind !== "bytes" ||
				(item.gate ?? "allowed") !== gate ||
				total + item.bytes.length > OUTPUT_SLICE_BYTES
			)
				break;
			total += item.bytes.length;
			count += 1;
		}
		const joined = new Uint8Array(total);
		let at = 0;
		let echoKey: number | undefined;
		for (let index = 0; index < count; index++) {
			const piece = this.#queue[index] as Extract<Applied, { readonly kind: "bytes" }>;
			joined.set(piece.bytes, at);
			at += piece.bytes.length;
			if (piece.echoKey !== undefined) echoKey = piece.echoKey;
		}
		this.#queue.splice(0, count);
		return { kind: "bytes", bytes: joined, gate, ...(echoKey === undefined ? {} : { echoKey }) };
	}
}
