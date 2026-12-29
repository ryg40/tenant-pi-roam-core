// The prompts of a terminal's session, from the lines of the chat engine: one row for each turn that has a prompt. A
// snapshot is gathered and shown as one, and a lost stream starts again by itself.

import { type Context, sleep } from "@earendil-works/pi-roam/v1";
import { BridgeError, bridgeError, stream } from "./bridge.ts";
import type { Problem, Prompt, Timeline } from "./own.ts";
import { countOf, type Fields, fieldsOf, textOf, timeOf } from "./wire.ts";

/** The waits before a new stream after a lost one: longer each time, the last one from then on. */
const WAITS_MS = [1000, 2000, 5000, 10_000, 30_000];

/** Only a stream that worked this long sets the waits back. */
const STEADY_MS = 10_000;

/** The turns that are kept: as many as a snapshot of the bridge has. */
const TURNS = 30;

/** The most characters of a prompt and of a reply that a row shows. */
const TEXT_MAX = 400;

/** The timeline before anything is read. */
export const UNREAD: Timeline = {
	link: "connecting",
	problem: null,
	none: false,
	guessed: false,
	earlier: 0,
	prompts: [],
};

/** Follows the session of `address` until `ctx` ends. */
export async function followTimeline(address: string, show: (timeline: Timeline) => void, ctx: Context): Promise<void> {
	let now = UNREAD;
	const change = (part: Partial<Timeline>) => {
		now = { ...now, ...part };
		show(now);
	};
	for (let lost = 0; !ctx.abortSignal?.aborted; lost++) {
		const started = performance.now();
		let ended = false;
		let problem: Problem = { code: "ended", text: "" };
		try {
			const session = new Session();
			for await (const line of stream(["stream", address], ctx)) {
				if (line.type === "exit") ended = line.reason === "terminal_ended";
				// Only the whole snapshot of a new stream is current after a failed read: the bridge does not say its end.
				else if (line.type === "error" && line.code !== "no_session") throw bridgeError(line);
				else if (session.take(line)) change({ ...session.shown(), link: "live", problem: null });
			}
		} catch (error) {
			if (!(error instanceof BridgeError)) throw error;
			problem = error.problem;
		}
		if (ctx.abortSignal?.aborted) return;
		if (ended) return change({ link: "ended", problem: null });
		change({ link: "lost", problem });
		if (performance.now() - started >= STEADY_MS) lost = 0;
		await sleep(WAITS_MS[Math.min(lost, WAITS_MS.length - 1)] ?? 0, ctx).catch(() => {});
	}
}

/** The turns that one stream gives. */
class Session {
	/** The rows by turn; `undefined` for a turn that is no prompt. */
	readonly #turns = new Map<number, Prompt | undefined>();
	#earlier = 0;
	#guessed = false;
	#unnamed = false;
	#none = false;
	/** Whether a snapshot is still coming in. */
	#coming = true;

	/** Takes one line; whether there is something new to show. */
	take(line: Fields): boolean {
		switch (line.type) {
			case "hello":
				this.#guessed = line.read_only_reason === "guessed" || line.read_only_reason === "no_session_file";
				return !this.#coming;
			case "error":
				this.#none = true;
				return true;
			case "session.changed":
				this.#coming = true;
				this.#turns.clear();
				return false;
			case "session.snapshot":
				this.#coming = true;
				this.#turns.clear();
				this.#earlier = Math.max(0, (countOf(line.turns_total) ?? 0) - (countOf(line.turns_sent) ?? 0));
				this.#unnamed = textOf(line.session) === "";
				return false;
			case "session.ready":
				this.#coming = false;
				return true;
			default:
				return this.#item(line) && !this.#coming;
		}
	}

	shown(): Pick<Timeline, "none" | "guessed" | "earlier" | "prompts"> {
		const prompts = [...this.#turns.values()].filter((prompt) => prompt !== undefined).reverse();
		return {
			none: this.#none && prompts.length === 0,
			guessed: this.#guessed || this.#unnamed,
			earlier: this.#earlier,
			prompts,
		};
	}

	#item(line: Fields): boolean {
		const turn = countOf(line.turn);
		if (turn === null) return false;
		if (line.type === "turn.start") {
			this.#start(turn, line);
			return true;
		}
		const row = this.#turns.get(turn);
		if (row === undefined) return false;
		switch (line.type) {
			case "message":
				this.#turns.set(turn, { ...row, state: "running", end: null, reply: startOf(textOf(line.text)) });
				return true;
			case "tool.start":
				this.#turns.set(turn, { ...row, state: "running", end: null, tools: row.tools + 1 });
				return true;
			case "turn.end": {
				const state = line.reason === "interrupted" ? "interrupted" : "done";
				this.#turns.set(turn, { ...row, state, end: timeOf(line.at) });
				return true;
			}
			default:
				return false;
		}
	}

	#start(turn: number, line: Fields): void {
		const user = line.user === null ? undefined : fieldsOf(line.user);
		this.#turns.set(
			turn,
			user === undefined
				? undefined
				: {
						turn,
						at: timeOf(line.at),
						text: startOf(textOf(user.text)),
						from: user.from === "hc" ? textOf(user.hc_from) || "hc" : "",
						end: null,
						state: "running",
						tools: 0,
						reply: "",
					},
		);
		const [oldest] = this.#turns.keys();
		if (this.#turns.size > TURNS && oldest !== undefined) {
			this.#turns.delete(oldest);
			this.#earlier++;
		}
	}
}

/** The start of `text`, on one line. */
function startOf(text: string): string {
	return text
		.slice(0, TEXT_MAX * 2)
		.replace(/\s+/g, " ")
		.trim()
		.slice(0, TEXT_MAX)
		.toWellFormed();
}
