// The owner's commands to the bridge of one thread. Each one names what the owner saw, is checked against what the thread
// shows now, and goes out in the same step as that check. It is written once: a command whose answer got lost counts as
// not known, and nothing here sends it again.

import type { Outcome, Request, RequestAnswer, Sent, Stopped } from "./own.ts";
import { type Fields, textOf, wordOf } from "./wire.ts";

/** The longest wait for the bridge's answer: several questions take one key after the other, and each key its time. */
const ANSWER_MS = 120_000;

/** The longest command in bytes, as the contract gives it. */
const LINE_MAX = 65_536;

/** The longest answer to a request in bytes. */
const RESPOND_MAX = 16_384;

/** What a thread shows now, as far as a command depends on it. */
export type Shown = {
	/** The session's name. */
	readonly session: string;
	/** The newest turn, or -1. */
	readonly turn: number;
	/** The turn counter of hc, or `null` when it is not known. */
	readonly coreTurn: number | null;
	/** Whether the bridge takes text and a stop for this session. */
	readonly canSend: boolean;
	/** Whether nothing proves that the session is the one of the terminal. */
	readonly guessed: boolean;
	readonly requests: readonly Request[];
};

type Refusal = Extract<Outcome, { result: "refused" }>["why"];

const refused = (why: Refusal): Outcome => ({ result: "refused", why, reason: "" });

/** The commands of one thread, over all its connections. */
export class Commands {
	/** The thread now; `undefined` while no whole one is shown. */
	readonly #shown: () => Shown | undefined;
	/** Hears when the first command starts to wait, and when none waits any more. */
	readonly #onBusy: (busy: boolean) => void;
	/** The commands of the thread before this one, while one of them still waits at its own bridge. */
	#earlier: Commands | undefined;
	/** Writes one line to the bridge that runs. */
	#write: ((line: string) => void) | undefined;
	readonly #waiting = new Map<string, (outcome: Outcome) => void>();
	/** Who waits for the last answer. */
	readonly #settled: (() => void)[] = [];
	#count = 0;

	/** `earlier`: the commands of the last thread of the same terminal, which can outlive it. */
	constructor(shown: () => Shown | undefined, onBusy: (busy: boolean) => void, earlier: Commands | undefined) {
		this.#shown = shown;
		this.#onBusy = onBusy;
		this.#earlier = earlier;
		void earlier?.settled().then(() => {
			this.#earlier = undefined;
			this.#quiet();
		});
	}

	/** Whether a command waits for its answer at this thread's own bridge. */
	get busy(): boolean {
		return this.#waiting.size > 0;
	}

	/** Whether a command of this thread or of the one before it waits for its answer. */
	get waits(): boolean {
		return this.busy || this.#earlier !== undefined;
	}

	/** Resolves once no command of this thread or of the one before it waits. */
	settled(): Promise<void> {
		if (!this.waits) return Promise.resolve();
		return new Promise((resolve) => this.#settled.push(resolve));
	}

	/** Types `text` into the agent and submits it. */
	async send(sent: Sent): Promise<Outcome> {
		const now = this.#now(sent.session);
		if (typeof now === "string") return refused(now);
		return now.canSend ? this.#run({ type: "prompt.send", ...sent }) : refused("read_only");
	}

	/** Presses the agent's stop key, only while the turn that the owner saw is still the newest one and still runs. */
	async stop({ session, turn, coreTurn }: Stopped): Promise<Outcome> {
		const now = this.#now(session);
		if (typeof now === "string") return refused(now);
		if (!now.canSend) return refused("read_only");
		const same = now.turn === turn && now.coreTurn === coreTurn;
		return same ? this.#run({ type: "turn.stop", session }) : refused("other_turn");
	}

	/** Answers one request, only while it is open and as the owner saw it (`rev`). */
	async answer({ session, request, rev, decision, answers }: RequestAnswer): Promise<Outcome> {
		const now = this.#now(session);
		if (typeof now === "string") return refused(now);
		const open = now.requests.find((each) => each.id === request && each.rev === rev);
		if (open === undefined || !open.decisions.includes(decision)) return refused("gone");
		const given = answers.map(({ question, selected, text }) => ({
			question_index: question,
			selected,
			custom_text: text,
		}));
		const fields = { type: "request.respond", request_id: request, digest: open.digest, session, decision };
		return this.#run(open.kind === "question" ? { ...fields, answers: given } : fields, RESPOND_MAX);
	}

	/** A new bridge runs. */
	connect(write: (line: string) => void): void {
		this.#write = write;
	}

	/** Takes a `command.result` line. */
	take(line: Fields): void {
		const result = wordOf(line.result, ["accepted", "refused"], "unconfirmed");
		const way = line.way === "record" || line.way === "hook" || line.way === "keys" ? line.way : undefined;
		const settle = this.#waiting.get(textOf(line.id));
		const reason = textOf(line.reason);
		if (result === "refused" && reason === "other_turn") settle?.(refused("other_turn"));
		else if (result === "accepted" && way !== undefined) settle?.({ result, why: "bridge", reason, way });
		else settle?.({ result, why: "bridge", reason });
	}

	/** The bridge is gone: what waits may have taken effect. */
	lost(): void {
		this.#write = undefined;
		for (const settle of this.#waiting.values()) settle({ result: "unconfirmed", why: "lost", reason: "" });
	}

	/** Tells it when nothing waits any more. */
	#quiet(): void {
		if (this.waits) return;
		this.#onBusy(false);
		for (const resolve of this.#settled.splice(0)) resolve();
	}

	/** What the thread shows, or why no command of an owner who saw `session` goes out. */
	#now(session: string): Shown | "waits" | "not_live" | "guessed" | "other_session" {
		// The page of that command is gone. What this page shows can be from before it, so the same one could go twice.
		if (this.#earlier !== undefined) return "waits";
		const now = this.#shown();
		if (now === undefined || this.#write === undefined) return "not_live";
		if (now.guessed) return "guessed";
		return now.session === session ? now : "other_session";
	}

	/** Writes one command, and waits for its answer. */
	#run(fields: Fields, max = LINE_MAX): Promise<Outcome> {
		const id = `c${++this.#count}`;
		const line = JSON.stringify({ id, ...fields });
		if (Buffer.byteLength(line) > max) return Promise.resolve(refused("too_long"));
		return new Promise((resolve) => {
			const settle = (outcome: Outcome) => {
				clearTimeout(timer);
				this.#waiting.delete(id);
				resolve(outcome);
				this.#quiet();
			};
			const timer = setTimeout(() => settle({ result: "unconfirmed", why: "silent", reason: "" }), ANSWER_MS);
			this.#waiting.set(id, settle);
			if (this.#waiting.size === 1) this.#onBusy(true);
			this.#write?.(`${line}\n`);
		});
	}
}
