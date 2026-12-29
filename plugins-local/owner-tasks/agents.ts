// Watches hc for agents that become blocked or done, while a device wants to know. One plain call on the socket of the local
// core, not the `hc` program: `hc ls` starts a core when none runs.

import { existsSync, readFileSync } from "node:fs";
import { createConnection } from "node:net";
import { homedir } from "node:os";
import { type Context, reportWarning, sleep } from "@earendil-works/pi-roam/v1";

/** How often hc is asked. An agent that is blocked, or rests between two turns, for a shorter time gives no notice. */
const EVERY_MS = 10_000;

/** The shortest time between two notices for one blocked agent. A done agent has none: each turn gives its notice. */
const REST_MS = 60_000;

const ANSWER_MS = 10_000;
const ANSWER_MAX = 64 * 1024 * 1024;

/** An agent of hc as this file needs it. */
type Agent = {
	readonly address: string;
	readonly space: string;
	readonly coordinator: boolean;
	readonly blocked: boolean;
	/** Whether it has a status that is neither work nor a need of the owner. */
	readonly rests: boolean;
	/** The count of the turns that ended. */
	readonly turn: number;
	/** Whether somebody looked at that turn in Herdr, or nobody can: a sub-agent without a pane of its own. */
	readonly seen: boolean;
};

/** An agent that ended a turn. */
export type Done = Pick<Agent, "address" | "space" | "coordinator">;

/** Who hears of the agents: `blocked` with the space of each one, `done` with each one. */
export type Hears = {
	readonly blocked: (spaces: readonly string[]) => Promise<void>;
	readonly done: (agents: readonly Done[]) => Promise<void>;
};

/** Where the core of this account listens, by hc's own variables. */
function corePath(): string {
	const { HC_SOCKET, HC_SESSION, XDG_RUNTIME_DIR, XDG_STATE_HOME } = process.env;
	if (HC_SOCKET) return HC_SOCKET;
	const session = HC_SESSION || "default";
	if (XDG_RUNTIME_DIR) return `${XDG_RUNTIME_DIR}/herdr-core/${session}.sock`;
	// Without a runtime folder, as on macOS, hc listens in its state folder. It stays there when the runtime folder comes
	// later, and core.lock says so. Any other place in that file can belong to another hc by now.
	const state = `${XDG_STATE_HOME || `${homedir()}/.local/state`}/herdr-core/${session}`;
	const own = `${state}/${session}.sock`;
	const stayed = existsSync(`${state}/core.lock`) && readFileSync(`${state}/core.lock`, "utf8") === own;
	const runtime = `/run/user/${process.getuid?.() ?? 0}`;
	return stayed || !existsSync(runtime) ? own : `${runtime}/herdr-core/${session}.sock`;
}

/** Tells `hears` of each agent that becomes blocked or done, until `ctx` ends. What is so at first is no news. */
export async function watchAgents(hears: Hears, ctx: Context, everyMs = EVERY_MS, restMs = REST_MS): Promise<void> {
	// The agents that were blocked: when the last notice was, and whether the agent went on since then.
	let known: Map<string, { readonly at: number; readonly wentOn: boolean }> | undefined;
	// The turn of each agent at the last answer. Without that answer, what ended in between is no news.
	let turns: ReadonlyMap<string, number> | undefined;
	let failing = false;
	for (;;) {
		try {
			const agents = await agentsOf(corePath(), ctx);
			failing = false;
			const now = Date.now();
			const first = known === undefined;
			known ??= new Map();
			const spaces: string[] = [];
			for (const { address, blocked: isBlocked, space } of agents) {
				const last = known.get(address);
				if (!isBlocked) {
					if (last !== undefined) known.set(address, { at: last.at, wentOn: true });
				} else if (last === undefined || (last.wentOn && now - last.at >= restMs)) {
					known.set(address, { at: now, wentOn: false });
					if (!first) spaces.push(space);
				}
			}
			const before = turns;
			turns = new Map(agents.map(({ address, turn }) => [address, turn]));
			// By the count and not by the last status: work that begins and ends between two answers is a turn too.
			const done = agents.filter(
				({ address, rests, seen, turn }) => rests && !seen && turn > (before?.get(address) ?? turn),
			);
			if (spaces.length > 0) await hears.blocked(spaces);
			if (done.length > 0) await hears.done(done);
		} catch (error) {
			ctx.abortSignal?.throwIfAborted();
			// Once for each time that hc is away.
			if (!failing) reportWarning(`owner-tasks: no list of agents from hc (${String(error)})`, ctx);
			failing = true;
			turns = undefined;
		}
		await sleep(everyMs, ctx);
	}
}

/** The live agents of the core at `path`, with the ones of its machines. */
async function agentsOf(path: string, ctx: Context): Promise<readonly Agent[]> {
	const answer = json(JSON.parse(await lineOf(path, ctx)));
	const { terminals } = json(answer.result);
	if (!Array.isArray(terminals)) throw new Error("an answer without terminals");
	return terminals.map(json).flatMap((terminal) => {
		if (terminal.state !== "live") return [];
		const labels = json(terminal.labels);
		const where = text(labels.where);
		const end = where.lastIndexOf(" / ");
		const state = text(json(terminal.status).state);
		const turn = typeof terminal.turn === "number" ? terminal.turn : 0;
		const nested = text(terminal.parent) !== "" && text(labels["herdr.space"]) === "";
		return {
			address: text(terminal.address),
			coordinator: labels["skill.role"] === "coordinator",
			blocked: state === "blocked",
			rests: !["", "working", "blocked", "error"].includes(state),
			turn,
			// `herdr.seen` is the last turn that somebody looked at. Without it, none.
			seen: nested || turn <= Number.parseInt(text(labels["herdr.seen"]), 10),
			// Without a space, the label is another text, which a notice must not carry.
			space: end < 0 ? "" : where.slice(0, end),
		};
	});
}

/** The first line that the core answers to `terminal.list`. */
function lineOf(path: string, ctx: Context): Promise<string> {
	const { promise, resolve, reject } = Promise.withResolvers<string>();
	const socket = createConnection(path);
	const stop = () => reject(new Error("stopped"));
	const late = setTimeout(() => reject(new Error("no answer in time")), ANSWER_MS);
	const chunks: Buffer[] = [];
	let length = 0;
	ctx.abortSignal?.addEventListener("abort", stop, { once: true });
	socket.on("error", reject);
	socket.on("close", () => reject(new Error("the connection ended")));
	socket.on("data", (chunk) => {
		const end = chunk.indexOf(10);
		chunks.push(end < 0 ? chunk : chunk.subarray(0, end));
		length += chunk.length;
		if (end >= 0) resolve(Buffer.concat(chunks).toString());
		else if (length > ANSWER_MAX) reject(new Error("a too long answer"));
	});
	socket.write(`${JSON.stringify({ jsonrpc: "2.0", id: 1, method: "terminal.list", params: {} })}\n`);
	return promise.finally(() => {
		clearTimeout(late);
		ctx.abortSignal?.removeEventListener("abort", stop);
		socket.destroy();
	});
}

/** A JSON object whose members are not known (a trust boundary: the core is another program). */
type Json = { readonly [member: string]: unknown };

function json(value: unknown): Json {
	return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Json) : {};
}

function text(value: unknown): string {
	return typeof value === "string" ? value : "";
}
