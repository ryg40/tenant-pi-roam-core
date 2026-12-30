// Follows the chat of one terminal: one stream of the bridge at a time, a new one after a lost one, and the text of the
// screen where there is no chat.

import { type Context, type EpochMs, sleep } from "@earendil-works/pi-roam/v1";
import { ask, BridgeError, bridgeError, stream } from "./bridge.ts";
import type { Commands } from "./commands.ts";
import type { Head, Problem } from "./own.ts";
import type { Thread } from "./thread.ts";
import { textOf } from "./wire.ts";

/** The waits before a new stream after a lost one: longer each time, the last one from then on. */
const WAITS_MS = [1000, 2000, 5000, 10_000];

/** Only a stream that worked this long sets the waits back: one that fails right after its snapshot may do so each time. */
const STEADY_MS = 10_000;

/** The problems that a new stream does not mend: the reader asks for it. */
const FINAL: ReadonlySet<Problem["code"]> = new Set([
	"no_terminal",
	"unsupported_agent",
	"other_machine",
	"no_hc",
	"unsupported",
]);

/** What a lost link leaves of the agent's state: what it did last is not what it does now. */
const PAST: Partial<Head> = { state: "unknown", waitsFor: "", requests: [] };

/** What the follower needs. */
export type Following = {
	readonly address: string;
	readonly thread: Thread;
	readonly commands: Commands;
	readonly head: (change: Partial<Head>) => void;
};

/** The start of a thread, before anything is read. */
export const UNREAD: Head = {
	link: "connecting",
	problem: null,
	program: "",
	terminal: "",
	model: "",
	level: "",
	session: "",
	turn: -1,
	coreTurn: null,
	commandWaits: false,
	write: "unknown",
	state: "unknown",
	waitsFor: "",
	note: "",
	guessed: false,
	confirmed: false,
	earlierTurns: 0,
	hasParent: false,
	requests: [],
	screen: null,
};

/** One thread's follower. */
export class Follower {
	readonly #to: Following;
	/** Ends the wait of `run`, while it waits. */
	#wake: (() => void) | undefined;
	#readingScreen = false;
	/** Whether the screen stands in for a chat that is not there. */
	#screenShown = false;

	constructor(to: Following) {
		this.#to = to;
	}

	/** Follows until `ctx` ends. */
	async run(ctx: Context): Promise<void> {
		const over = ended(ctx);
		for (let lost = 0; !ctx.abortSignal?.aborted; ) {
			// A stream whose last page is gone can still wait for the answer of a command. The next page does not wait for it.
			const read = await Promise.race([this.#stream(ctx), over]);
			if (read === undefined || ctx.abortSignal?.aborted) return;
			const { problem, steady } = read;
			if (problem === undefined) this.#to.head({ ...PAST, link: "ended", problem: null });
			else if (FINAL.has(problem.code)) {
				this.#to.head({ ...PAST, link: "refused", problem });
				if (problem.code === "unsupported_agent") await this.#readScreen(ctx);
			} else {
				this.#to.head({ ...PAST, link: "lost", problem });
				lost = steady ? 0 : lost + 1;
				await this.#wait(ctx, WAITS_MS[Math.min(lost, WAITS_MS.length - 1)]);
				continue;
			}
			lost = 0;
			await this.#wait(ctx);
			if (!ctx.abortSignal?.aborted) this.#to.head({ link: "connecting", problem: null });
		}
	}

	/** The reader asks for a new read: of the screen while a live chat has nothing to show, else a new stream. */
	again(ctx: Context): void {
		if (this.#wake !== undefined) this.#wake();
		else if (this.#screenShown) void this.#readScreen(ctx);
	}

	/** Reads one stream to its end. No `problem`: the terminal ended. `steady`: its first whole snapshot is `STEADY_MS` old. */
	async #stream(ctx: Context): Promise<{ readonly problem: Problem | undefined; readonly steady: boolean }> {
		const { thread, commands } = this.#to;
		let problem: Problem | undefined;
		let ended = false;
		let live = false;
		let firstLive: number | undefined;
		try {
			thread.connect();
			for await (const line of stream(["stream", this.#to.address], ctx, commands)) {
				if (line.type === "command.result") commands.take(line);
				// The last page is gone: only the answer of a command that is on its way still counts.
				if (ctx.abortSignal?.aborted) {
					if (commands.busy) continue;
					break;
				}
				if (line.type === "error") {
					// The bridge does not say when a failed read works again (`read_failed`), so that stream is lost too:
					// only the whole snapshot of a new one is current.
					if (line.code !== "no_session") throw bridgeError(line);
					this.#standIn(ctx);
				} else if (line.type === "exit") ended = line.reason === "terminal_ended";
				else {
					thread.take(line);
					if (line.type === "session.ready") {
						live = true;
						firstLive ??= performance.now();
					} else if (line.type === "session.changed") live = false;
					if (!live) continue;
					if (thread.rows.length === 0) this.#standIn(ctx);
					else if (this.#screenShown) {
						this.#screenShown = false;
						this.#to.head({ screen: null });
					}
				}
			}
		} catch (error) {
			if (!(error instanceof BridgeError)) throw error;
			problem = error.problem;
		}
		return {
			problem: problem ?? (ended ? undefined : { code: "ended", text: "" }),
			steady: firstLive !== undefined && performance.now() - firstLive >= STEADY_MS,
		};
	}

	/** Shows the screen in place of a chat with nothing in it. */
	#standIn(ctx: Context): void {
		if (!this.#screenShown) void this.#readScreen(ctx);
	}

	async #readScreen(ctx: Context): Promise<void> {
		if (this.#readingScreen) return;
		this.#readingScreen = true;
		this.#screenShown = true;
		try {
			const { text, cut } = await ask(["screen", this.#to.address], ctx);
			if (this.#screenShown)
				this.#to.head({
					screen: { kind: "text", at: Date.now() as EpochMs, text: textOf(text), cut: cut === true },
				});
		} catch (error) {
			if (!(error instanceof BridgeError)) throw error;
			if (!ctx.abortSignal?.aborted && this.#screenShown)
				this.#to.head({ screen: { kind: "failed", problem: error.problem } });
		} finally {
			this.#readingScreen = false;
		}
	}

	/** Waits for `again`, and at most `ms` when given. */
	async #wait(ctx: Context, ms?: number): Promise<void> {
		const woken = new Promise<void>((resolve) => {
			this.#wake = resolve;
			ctx.abortSignal?.addEventListener("abort", () => resolve(), { once: true });
		});
		await (ms === undefined ? woken : Promise.race([woken, sleep(ms, ctx).catch(() => {})]));
		this.#wake = undefined;
	}
}

/** Resolves when `ctx` ends. */
function ended(ctx: Context): Promise<undefined> {
	return new Promise((resolve) => {
		if (ctx.abortSignal?.aborted) resolve(undefined);
		else ctx.abortSignal?.addEventListener("abort", () => resolve(undefined), { once: true });
	});
}
