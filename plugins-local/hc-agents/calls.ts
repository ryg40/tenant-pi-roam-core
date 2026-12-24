// Which changes of the list are worth a sound or a notice, decided once for all windows, as in Herdr: an agent that
// begins to need the person, or ends its work. What was so before the plugin saw it is no news.

import type { Agent, Call, Overview } from "./own.ts";

/** How long an agent must stay so: one that goes on at once (a queued message, a quick answer) makes no noise. */
export const WAIT_MS = 3_000;

type Live = Extract<Overview, { kind: "live" }>;

/** Finds the news in each new state of the list, and gives it to `call` after the wait. */
export class Caller {
	readonly #call: (call: Call) => void;
	#before: Live | undefined;
	#agents: ReadonlyMap<string, Agent> = new Map();
	#waiting = new Map<string, ReturnType<typeof setTimeout>>();
	/** The last call for each agent of the list. */
	#told = new Map<string, Call>();

	constructor(call: (call: Call) => void) {
		this.#call = call;
	}

	/** The list as it is now. After a lost link the first list has no news, as at the start. */
	next(overview: Overview): void {
		if (overview.kind !== "live") {
			this.end();
			return;
		}
		const before = this.#before;
		const old = this.#agents;
		this.#before = overview;
		this.#agents = new Map(overview.agents.map((agent) => [agent.address, agent]));
		if (before === undefined) return;
		for (const agent of overview.agents) {
			const was = old.get(agent.address);
			// An unchanged row is the same object (`Mirror.overview`).
			if (was === agent) continue;
			if (whyOf(agent) === undefined) this.#drop(agent.address);
			else if (isNews(agent, was, before)) this.#wait(agent.address);
		}
		for (const address of this.#waiting.keys()) if (!this.#agents.has(address)) this.#drop(address);
		for (const address of this.#told.keys()) if (!this.#agents.has(address)) this.#told.delete(address);
	}

	/** Forgets the list, what waits and what was told: the next core can count its turns from 0 again. */
	end(): void {
		for (const timer of this.#waiting.values()) clearTimeout(timer);
		this.#waiting.clear();
		this.#told.clear();
		this.#before = undefined;
		this.#agents = new Map();
	}

	#wait(address: string): void {
		this.#drop(address);
		this.#waiting.set(
			address,
			setTimeout(() => {
				this.#waiting.delete(address);
				this.#tell(address);
			}, WAIT_MS),
		);
	}

	#drop(address: string): void {
		clearTimeout(this.#waiting.get(address));
		this.#waiting.delete(address);
	}

	#tell(address: string): void {
		const agent = this.#agents.get(address);
		const why = agent && whyOf(agent);
		if (agent === undefined || why === undefined) return;
		const { turn, title, space } = agent;
		const told = this.#told.get(address);
		// A blocked agent that stops without more work keeps its turn: the person knows of that one already.
		if (told?.turn === turn && (told.why === why || why === "done")) return;
		const call: Call = { address, turn, why, title, space };
		this.#told.set(address, call);
		this.#call(call);
	}
}

/** What an agent wants of the person now; `undefined`: nothing, or it is a quiet one. */
function whyOf({ quiet, group }: Agent): Call["why"] | undefined {
	return !quiet && (group === "needs-you" || group === "done") ? group : undefined;
}

/** Whether `agent`, which wants something of the person, did not want it in the list `before`, where it was `was`. */
function isNews(agent: Agent, was: Agent | undefined, before: Live): boolean {
	if (was === undefined) {
		// A new agent can need the person at once. The agents of a machine that came back are no news.
		const machine = before.machines.find(({ name }) => name === agent.machine);
		return agent.group === "needs-you" && (machine === undefined || machine.state === "connected");
	}
	if (agent.turn > was.turn) return true;
	// From idle to done in the same turn is "mark unread", which a person did.
	return agent.group !== was.group && (agent.group === "needs-you" || was.group !== "idle");
}
