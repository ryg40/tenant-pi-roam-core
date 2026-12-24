// The previews and the starts. A preview is good for one start, and only this server run knows it, so a start that is
// sent again (a double click, a lost link, a reload, a server that began anew) never runs the helper a second time.

import { randomUUID } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { normalize } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { BACKGROUND_CONTEXT, type Context, type EpochMs, reportError } from "@earendil-works/pi-roam/v1";
import { CoreLost, CoreRefusal, type Json, json, text, withCore } from "./core.ts";
import { startsUnasked } from "./harnesses.ts";
import { answerOf, lineOf, type Ran, runHelper } from "./helper.ts";
import { machineOf, nameHere } from "./machines.ts";
import {
	type KeptSet,
	type Launch,
	openUntil,
	type Previewed,
	type RefusedWhy,
	RUN_MS,
	type Run,
	type Started,
} from "./own.ts";
import { type Plan, planFor, samePlan, setArgs } from "./plan.ts";
import { Turns } from "./turns.ts";

/** What a start needs of the store. */
export type StoreCalls = {
	set(space: string, ctx: Context): Promise<KeptSet>;
	begin(args: { readonly revision: number; readonly run: Run }, ctx: Context): Promise<boolean>;
	note(run: Run, ctx: Context): Promise<unknown>;
	allRuns(ctx: Context): Promise<readonly Run[]>;
	forget(ctx: Context): Promise<unknown>;
};

/** A preview that a start can still name, with its start once there is one. `last`: the last run of the space before it. */
type Kept = {
	readonly space: string;
	readonly revision: number;
	readonly plan: Plan;
	readonly last: Run | undefined;
	start?: Promise<Started>;
};

/** What a start would do now, with the arguments for it. `changed`: the set is no longer the one that was named. */
type Asked =
	| { readonly kind: "ready"; readonly plan: Plan; readonly args: readonly string[] }
	| { readonly kind: "changed" }
	| { readonly kind: "failed"; readonly detail: string };

/** How many of the last previews are known. */
const PREVIEWS = 100;

const refused = (why: RefusedWhy, detail = ""): Started => ({ kind: "refused", why, detail });

/** The previews and starts of this server run. */
export class Starts {
	readonly #store: StoreCalls;
	readonly #previews = new Map<string, Kept>();
	/** The machines on which the helper changes something: two runs there could plan the same empty terminal. */
	readonly #busy: Set<string>;
	/** The dry runs: one at a time on each machine. */
	readonly #turns = new Turns<Asked>();
	#ready: Promise<void> | undefined;

	constructor(store: StoreCalls, busy: Set<string>) {
		this.#store = store;
		this.#busy = busy;
	}

	/** Settles what a server run before this one left open. */
	ready(): Promise<void> {
		this.#ready ??= this.#store.forget(BACKGROUND_CONTEXT).then(
			() => {},
			(error) => {
				// The next start tries it again.
				this.#ready = undefined;
				throw error;
			},
		);
		return this.#ready;
	}

	/** Asks the helper what a start of `space` with its kept set would do. */
	async preview(space: string, revision: number): Promise<Previewed> {
		// Read before the question: a run that ends during it can be missing in the answer.
		const last = runOf(space, await this.#store.allRuns(BACKGROUND_CONTEXT));
		const asked = await this.#ask(space, revision, `${space} ${revision}`);
		if (asked.kind !== "ready") return asked;
		const { plan } = asked;
		const id = randomUUID();
		this.#previews.set(id, { space, revision, plan, last });
		for (const old of this.#previews.keys()) if (this.#previews.size > PREVIEWS) this.#previews.delete(old);
		const { target: _target, launches, ...shown } = plan;
		return {
			kind: "ready",
			preview: {
				...shown,
				id,
				space,
				revision,
				at: Date.now() as EpochMs,
				launches: launches.map(({ created: _created, ...launch }) => launch),
			},
		};
	}

	/** Asks the helper in the turn of the space's machine. Calls with one `key` share the answer that all still wait for. */
	#ask(space: string, revision: number, key: string): Promise<Asked> {
		return this.#turns.take(machineOf(space), key, async () => {
			// Read in the turn: a set that was changed meanwhile needs no run. Not the context of one of the callers.
			const set = await this.#store.set(space, BACKGROUND_CONTEXT);
			if (set.revision !== revision) return { kind: "changed" };
			const plan = await planned(space, set.roles);
			if (typeof plan === "string") return { kind: "failed", detail: plan };
			return { kind: "ready", plan, args: setArgs(space, set.roles) };
		});
	}

	/** Starts what the preview `id` showed. Each later call with `id` gets the answer of the first. */
	async start(id: string, ctx: Context): Promise<Started> {
		const kept = this.#previews.get(id);
		// Of a server run before this one: its start is in the store, or there was none and the owner looks again.
		if (kept === undefined)
			return (await this.#store.allRuns(ctx)).some((run) => run.preview === id)
				? { kind: "running" }
				: refused("used");
		kept.start ??= this.#begin(id, kept);
		return await kept.start;
	}

	async #begin(id: string, { space, revision, plan, last }: Kept): Promise<Started> {
		const machine = machineOf(space);
		if (this.#busy.has(machine)) return refused("busy");
		this.#busy.add(machine);
		let runs = false;
		try {
			// Not the caller's context: a page that goes away must not leave half a start.
			const ctx = BACKGROUND_CONTEXT;
			await this.ready();
			const kept = await this.#store.allRuns(ctx);
			if (openUntil(kept, machine, Date.now()) !== undefined) return refused("open");
			// Another preview was started since this one was made. The helper plans a handoff or a message again as if
			// nothing was sent, so `samePlan` does not see it.
			const latest = runOf(space, kept);
			if (latest?.preview !== last?.preview || latest?.state !== last?.state) return refused("used");
			if (plan.refusal !== "") return refused("refusal", plan.refusal);
			const now = await this.#ask(space, revision, id);
			if (now.kind === "changed") return refused("set");
			if (now.kind === "failed") return refused("failed", now.detail);
			if (!samePlan(plan, now.plan)) return refused("space");
			const run: Run = {
				space,
				preview: id,
				at: Date.now() as EpochMs,
				state: "running",
				detail: "",
				started: [],
				missed: [],
				staged: "",
				notice: null,
			};
			if (!(await this.#store.begin({ revision, run }, ctx))) return refused("set");
			runs = true;
			void this.#run(run, plan, now.args).catch((error) =>
				reportError("hc-roles: the end of a start could not be kept", error, ctx),
			);
			return { kind: "running" };
		} finally {
			if (!runs) this.#busy.delete(machine);
		}
	}

	async #run(run: Run, plan: Plan, args: readonly string[]): Promise<void> {
		const machine = machineOf(run.space);
		let end: ReturnType<typeof endOf>;
		try {
			end = endOf(run, plan, await runHelper(args, RUN_MS, machine));
			await this.#store.note(end.ended, BACKGROUND_CONTEXT);
		} finally {
			// Only now: a start before the end is kept would not see that this one ran since its preview was made.
			this.#busy.delete(machine);
		}
		const { ended, result } = end;
		if (ended.notice?.state !== "sending") return;
		const notice = { ...ended.notice, ...(await noticeEnd(result, machine)) };
		await this.#store.note({ ...ended, notice }, BACKGROUND_CONTEXT);
	}
}

const runOf = (space: string, runs: readonly Run[]) => runs.find((run) => run.space === space);

/** The plan now, or why there is none. */
async function planned(space: string, roles: Parameters<typeof planFor>[1]): Promise<Plan | string> {
	try {
		return await planFor(space, roles);
	} catch (error) {
		if (error instanceof CoreLost || error instanceof CoreRefusal) return `hc gave no list: ${error.message}`;
		throw error;
	}
}

/** What the output of a start says; `result` is the file in which the end of the notice will be. */
function endOf(run: Run, plan: Plan, ran: Ran): { readonly ended: Run; readonly result: string } {
	if (ran.kind === "missing") return { ended: { ...run, state: "failed", detail: lineOf(ran.why) }, result: "" };
	const did = (action: string) => ran.lines.filter((line) => line.action === action && line.ok === true);
	const terminalOf = (line: Json | undefined) =>
		/^t[0-9a-z]+$/.test(text(line?.terminal)) ? nameHere(machineOf(run.space), text(line?.terminal)) : "";
	const sent = did("role_models")[0];
	const seen = {
		...run,
		started: did("launch").flatMap((line) => {
			const terminal = terminalOf(line);
			const role = plan.launches.find((launch) => launch.terminal === terminal)?.role ?? "";
			const silent = line.first_message !== undefined && line.first_message !== "sent";
			const problem = silent ? lineOf(line.first_message_error) || lineOf(line.first_message) || "?" : "";
			// The helper reads its switch once more at the launch, after the last check. A word that is no answer warns too.
			const unasked = startsUnasked(line) !== false;
			return terminal === "" ? [] : [{ role, terminal, problem, unasked }];
		}),
		staged: terminalOf(did("handoff_staged")[0]),
		notice:
			sent === undefined
				? null
				: {
						terminal: terminalOf(sent),
						state: sent.pending === true ? ("sending" as const) : ("sent" as const),
						detail: "",
					},
	};
	const result = text(sent?.result);
	const other = { ...seen, missed: elsewhereOf(plan, seen) };
	if (ran.kind === "stopped") return { ended: { ...other, state: "unknown", detail: lineOf(ran.why) }, result };
	const said = answerOf(ran);
	if (said.kind === "answer") return { ended: { ...seen, state: "done", missed: missedOf(plan, seen) }, result };
	// Its own word for a failure is a last line with `ok: false`. Any other end tells nothing.
	const state = json(ran.lines.at(-1)).ok === false ? "failed" : "unknown";
	return { ended: { ...other, state, detail: said.why }, result };
}

/** What a run did, as its lines say. */
type Did = Pick<Run, "started" | "staged" | "notice">;

const missedAs = (what: Run["missed"][number]["what"], { role, terminal }: Launch) => ({ what, role, terminal });

/** What of `plan` a run did not do: the helper leaves out a terminal that changed, and still ends well. */
function missedOf(plan: Plan, did: Did): Run["missed"] {
	const started = new Set(did.started.map(({ terminal }) => terminal));
	return [
		...plan.launches.filter(({ terminal }) => !started.has(terminal)).map((launch) => missedAs("launch", launch)),
		...(plan.handoff !== null && did.staged === "" ? [missedAs("handoff", plan.handoff)] : []),
		...(did.notice === null ? plan.notice.slice(0, 1).map((launch) => missedAs("notice", launch)) : []),
		...elsewhereOf(plan, did),
	];
}

/** The writes of `plan` that went to another coordinator: the helper puts its own record before the label. */
function elsewhereOf(plan: Plan, { staged, notice }: Did): Run["missed"] {
	const isOther = (launch: Launch | undefined, terminal = "") => terminal !== "" && terminal !== launch?.terminal;
	const [named] = plan.notice;
	return [
		...(plan.handoff !== null && isOther(plan.handoff, staged) ? [missedAs("handoff", plan.handoff)] : []),
		...(named !== undefined && isOther(named, notice?.terminal) ? [missedAs("notice", named)] : []),
	];
}

/** How long the end of a notice is waited for, and how often its file is read, as in Herdr. */
const NOTICE = { tries: 40, everyMs: 3_000 };

/** The files in which the helper keeps the end of a notice. */
const RESULT_FILE = /^\/.*\/herdr-skill\/role-set\/(?:notice|handoff)-send-[A-Za-z0-9._-]+\.json$/;

/** Reads a small file of a machine. */
async function readSmall(path: string, on: string): Promise<string> {
	if (on === "") {
		if ((await stat(path)).size > 64 * 1024) throw new Error("too large");
		return await readFile(path, "utf8");
	}
	const argv = ["head", "-c", String(64 * 1024), path];
	const { stdout } = await withCore((call) => call("machine.exec", { argv, on, timeout: 5 }));
	return Buffer.from(text(stdout), "base64").toString("utf8");
}

async function noticeEnd(
	path: string,
	machine: string,
): Promise<{ state: "sent" | "failed" | "unknown"; detail: string }> {
	if (!RESULT_FILE.test(path) || normalize(path) !== path) return { state: "unknown", detail: "" };
	for (let left = NOTICE.tries; left > 0; left--) {
		try {
			const { ok, error, outcome } = json(JSON.parse(await readSmall(path, machine)));
			if (ok === true) return { state: "sent", detail: "" };
			// Only this word is sure: `error` stands also for a message that can have arrived.
			return { state: outcome === "not_delivered" ? "failed" : "unknown", detail: lineOf(error) || lineOf(outcome) };
		} catch {
			// Not there yet.
		}
		await delay(NOTICE.everyMs, undefined, { ref: false });
	}
	return { state: "unknown", detail: "" };
}
