// Writes the shared layout of each machine, the document `herdr-app` of its core: the changes of the person, and the
// place of each terminal that has none while no Herdr window gives it one. A change is made on the newest document and
// written only over the version that it was made from, as a second Herdr window does it, so a change of another writer
// stays. The newest document that was read or written goes into the view at once. A Herdr window can work in the same
// document, so when it is not sure what is right, nothing is written.

import { CoreRefusal, LinkLost } from "./core-link.ts";
import {
	floatingIn,
	hasKnownTab,
	isDoubled,
	isKnown,
	layoutIn,
	type PanePlace,
	type Placed,
	placesIn,
	withChange,
	withoutTerminals,
	withPlaced,
	withSpaceMoved,
} from "./document.ts";
import { type LayoutDocument, liveOn, machineOf, placedOn, qualified, unqualified } from "./layout.ts";
import type { Arranged, Change, Order, Why } from "./own.ts";
import { type Json, json, type Labels, list, machinesOf, number, terminalOf, text, type WireTerminal } from "./wire.ts";

/** The document in which Herdr keeps its spaces, on the core of each machine. */
const DOCUMENT = "herdr-app";

/** The most tries of a change: each lost one means that somebody else wrote in between. */
const TRIES = 5;

/**
 * How long a terminal waits for its pane, and the pane of an ended one for its end. A Herdr window does both within a
 * second or two, so nothing is left to do here while one runs; hc does not tell whether one does. The exception is a
 * terminal that it closes: that one can run on for much longer without a pane (`Seen`).
 */
const PATIENCE_MS = 5_000;

/**
 * How long a terminal whose pane is gone gets none. A window that closes a tab needs less to end the programs in it. A
 * terminal that was moved back to its old labels looks the same, and it must not stay without a pane for good.
 */
const LEFT_MS = 10 * 60_000;

/** Nothing is left to do. */
const DONE: Arranged = { kind: "arranged" };

/** The refusals of hc that tell nothing about the terminal: a machine or the core itself was too slow or away. */
const NO_ANSWER: ReadonlySet<string> = new Set(["machine_timeout", "unavailable", "internal"]);

/** The document has a form that is not known here, as a newer Herdr can write it. */
const NOT_KNOWN = refused("refused", "the layout in hc has a form that this page does not know");

/** What a change makes of a document: a new one to write, or the answer when there is nothing to write. */
type Next = { readonly kind: "write"; readonly value: Json } | Arranged;

/**
 * A terminal that had a pane in a document that was read here, with its labels from the time in which they and its pane
 * went together. `left`: since when the pane is gone. Herdr takes all panes of a closed tab out at once and then ends one
 * terminal after the other, so such a terminal gets no pane for `LEFT_MS`, unless its labels changed: a move changes
 * them first and then takes the pane out. Herdr itself changes no label when a pane is dragged, so the labels alone do
 * not tell. `created` tells it from a terminal with the same address on another machine that took over the name.
 */
type Seen = { readonly labels: Labels; readonly created: number; readonly left: number | undefined };

/** What waited long enough on a machine, by address: terminals without a pane, and panes without a live terminal. */
type Late = {
	readonly machine: string | undefined;
	readonly waiting: readonly string[];
	readonly ended: readonly string[];
};

/** The live link to the core, and the view that is made of it. */
export type Source = {
	/** The id of the core. */
	readonly core: string;
	/** Calls a method of the core. */
	readonly call: (method: string, params: object) => Promise<unknown>;
	/** The documents that may be written, of the machines whose terminals are known, as they are now. */
	readonly documents: () => readonly LayoutDocument[];
	/** The live terminals of the connected machines, by address. */
	readonly terminals: () => ReadonlyMap<string, WireTerminal>;
	/** The id of a connected machine (`undefined`: the local one): another machine can get its name. */
	readonly idOf: (machine: string | undefined) => string | undefined;
	/** Takes a document into the view, and shows the view. */
	readonly take: (document: LayoutDocument) => void;
};

/** The writer of the layouts, for the plugin's life. */
export class Layouts {
	/** `undefined`: there is no link to the core now. */
	#source: Source | undefined;
	/** The last write on each machine: they go one after the other, so they never refuse each other. */
	readonly #last = new Map<string | undefined, Promise<unknown>>();
	/** Since when each terminal has no pane, or each pane no live terminal. */
	#since = new Map<string, number>();
	/** The machines on which a round goes on. */
	readonly #tending = new Set<string | undefined>();
	/** By address, for the live terminals of the core `#core`. */
	readonly #seen = new Map<string, Seen>();
	#core = "";

	/** A new link, or the end of it. */
	linked(source: Source | undefined): void {
		this.#source = source;
		// A core that just started, or that is read again after a loss, gets the whole time again.
		this.#since.clear();
		if (source === undefined || source.core === this.#core) return;
		// Another core gives the same addresses to other terminals.
		this.#core = source.core;
		this.#seen.clear();
	}

	/** Makes a change of the person. When it answers, the view has the layout as the core has it. */
	arrange(order: Order): Promise<Arranged> {
		// Of a tab by a terminal: the id of a tab is free text, also with a slash.
		const machine = order.kind === "space" ? (order.machine ?? undefined) : machineOf(viewsOf(order.change)[0] ?? "");
		// No id while the terminals of the machine are read again: the page still has those of the one before it.
		const asked = isWritable(this.#source, machine) ? this.#source?.idOf(machine) : undefined;
		return this.#inTurn(machine, async () => {
			const source = this.#source;
			if (source === undefined) return refused("lost");
			if (!isWritable(source, machine)) return refused("refused", "the machine is away or temporary");
			try {
				if (order.kind === "space") return await this.#moveSpace(source, machine, asked, order);
				const { tab, change } = order;
				const id = unqualified(tab, machine);
				const local = changeOn(change, machine);
				return await write(source, machine, asked, async (value) => {
					if (!hasKnownTab(value, id)) return NOT_KNOWN;
					// The pane of an ended terminal goes soon, and of two panes the page shows the first one, wherever it is.
					if (change.kind === "swap") {
						const live = source.terminals();
						if (!viewsOf(change).every((view) => live.has(view))) return refused("gone", "its terminal ended");
						if (viewsOf(local).some((view) => isDoubled(value, id, view)))
							return refused("refused", "a terminal has two views in this tab");
					}
					const running = liveOn(machine, source.terminals().keys());
					const made = withChange(value, id, local, running);
					if (made !== undefined) return { kind: "write", value: made };
					// A view that only labels name so far gets its pane with the first change that names it.
					const there = placesIn(value);
					const missing = new Set(viewsOf(local).filter((view) => !there.has(view)));
					if (missing.size === 0) return refused("gone");
					const floating = floatingIn(value);
					if (!isKnown(value) || [...missing].some((view) => floating.has(view))) return NOT_KNOWN;
					const named = placedOn(machine, source.terminals().values()).filter(({ terminal }) =>
						missing.has(terminal),
					);
					const ready = await Promise.all(
						named.map(({ terminal }) => readinessOf(source, qualified(terminal, machine))),
					);
					const placed = withPlaced(
						value,
						named.filter((_, index) => ready[index] === "ready"),
						running,
					);
					const next = withChange(placed, id, local, running);
					return next === undefined ? refused("gone") : { kind: "write", value: next };
				});
			} catch (error) {
				if (error instanceof LinkLost) return refused(error.why === "silent" ? "unknown" : "lost", error.message);
				if (!(error instanceof CoreRefusal)) throw error;
				return refused(error.kind === "conflict" ? "conflict" : "refused", error.message);
			}
		});
	}

	/** Reorders one space inside its machine's document, placing label-only spaces whose order is affected. */
	async #moveSpace(
		source: Source,
		machine: string | undefined,
		asked: string | undefined,
		{ space, before }: Extract<Order, { readonly kind: "space" }>,
	): Promise<Arranged> {
		const id = unqualified(space, machine);
		const target = before === null ? null : unqualified(before, machine);
		if (id === "" || target === "") return refused("refused", "that space is no longer there");
		return write(source, machine, asked, async (value) => {
			if (!isKnown(value)) return NOT_KNOWN;
			const existing = new Set(list(value.spaces).map((one) => text(json(one).id)));
			const there = placesIn(value);
			const terminals = source.terminals();
			const allUnplaced = placedOn(machine, terminals.values()).filter(
				({ terminal, labels }) => !there.has(terminal) && !existing.has(labels.space),
			);
			const unplacedOrder = [...new Set(allUnplaced.map(({ labels }) => labels.space))];
			const missing = missingForSpaceMove(id, target, existing, unplacedOrder);
			if (missing === undefined) return refused("refused", "that space is no longer there");
			if (missing.size === 0) {
				const moved = withSpaceMoved(value, id, target);
				if (moved === undefined) return refused("refused", "that space is no longer there");
				return moved === value ? DONE : { kind: "write", value: moved };
			}
			// A space that only labels name so far gets its panes when a move names it or moves past it.
			const floating = floatingIn(value);
			const allMissing = allUnplaced.filter(({ labels }) => missing.has(labels.space));
			if (allMissing.some(({ terminal }) => floating.has(terminal))) return NOT_KNOWN;
			const named = this.#wanted(machine, floating, terminals).filter(
				({ terminal, labels }) => !there.has(terminal) && missing.has(labels.space),
			);
			const ready = await Promise.all(
				named.map(({ terminal }) => readinessOf(source, qualified(terminal, machine))),
			);
			const placed = withPlaced(
				value,
				named.filter((_, index) => ready[index] === "ready"),
				liveOn(machine, terminals.keys()),
			);
			const placedSpaces = new Set(list(placed.spaces).map((one) => text(json(one).id)));
			const placedTerminals = placesIn(placed);
			for (const one of missing) {
				const inDoc =
					placedSpaces.has(one) ||
					allMissing.some(({ terminal, labels }) => labels.space === one && placedTerminals.has(terminal));
				if (!inDoc) return refused("refused", "that space is no longer there");
			}
			const next = withSpaceMoved(placed, id, target);
			if (next === undefined) return refused("refused", "that space is no longer there");
			return next === placed ? DONE : { kind: "write", value: next };
		});
	}

	/** Gives each terminal its pane, and takes the panes of ended ones out, when nobody else did it in time. */
	async tend(now: number): Promise<void> {
		const source = this.#source;
		if (source === undefined) return;
		const late = this.#late(source, now).filter(({ machine }) => !this.#tending.has(machine));
		await Promise.all(
			late.map(async (one) => {
				this.#tending.add(one.machine);
				try {
					await this.#inTurn(one.machine, () => this.#tendOn(source, one));
				} finally {
					this.#tending.delete(one.machine);
				}
			}),
		);
	}

	#late(source: Source, now: number): Late[] {
		const terminals = source.terminals();
		const since = new Map<string, number>();
		const isLate = (address: string) => {
			const start = this.#since.get(address) ?? now;
			since.set(address, start);
			return now - start >= PATIENCE_MS;
		};
		const late = source.documents().flatMap(({ machine, version, value }) => {
			const layout = version === undefined ? undefined : layoutIn(value);
			if (layout === undefined || !isKnown(layout)) return [];
			const there = placesIn(layout);
			const floating = floatingIn(layout);
			this.#look(machine, there, floating, terminals, now);
			const waiting = this.#wanted(machine, floating, terminals)
				.filter(({ terminal }) => !there.has(terminal))
				.map(({ terminal }) => qualified(terminal, machine))
				.filter(isLate);
			const ended = [...there.keys()]
				.map((terminal) => qualified(terminal, machine))
				.filter((address) => !terminals.has(address))
				.filter(isLate);
			return waiting.length + ended.length === 0 ? [] : [{ machine, waiting, ended }];
		});
		this.#since = since;
		return late;
	}

	/** Notes which terminals of `machine` have a pane now, and which ones had one. */
	#look(
		machine: string | undefined,
		there: ReadonlyMap<string, PanePlace>,
		floating: ReadonlySet<string>,
		terminals: ReadonlyMap<string, WireTerminal>,
		now: number,
	): void {
		for (const address of this.#seen.keys())
			if (machineOf(address) === machine && !terminals.has(address)) this.#seen.delete(address);
		for (const [address, { labels, created }] of terminals) {
			if (machineOf(address) !== machine) continue;
			const terminal = unqualified(address, machine);
			const place = there.get(terminal);
			const seen = this.#seen.get(address);
			const before = seen?.created === created ? seen : undefined;
			if (place === undefined && !floating.has(terminal)) {
				const left = before?.left ?? now;
				if (before === undefined || !samePlacing(before.labels, labels) || now - left >= LEFT_MS)
					this.#seen.delete(address);
				else this.#seen.set(address, { ...before, left });
				continue;
			}
			const fits = labels.space === place?.space && (labels.tab === place.tab || labels.tab === "");
			if (before === undefined || before.left !== undefined || fits)
				this.#seen.set(address, { labels, created, left: undefined });
		}
	}

	/** The terminals of `machine` whose labels ask for a pane: no floating one, and none whose pane somebody took out. */
	#wanted(
		machine: string | undefined,
		floating: ReadonlySet<string>,
		terminals: ReadonlyMap<string, WireTerminal>,
	): Placed[] {
		return placedOn(machine, terminals.values()).filter(({ terminal, labels }) => {
			if (floating.has(terminal)) return false;
			const seen = this.#seen.get(qualified(terminal, machine));
			return seen === undefined || seen.left === undefined || !samePlacing(seen.labels, labels);
		});
	}

	/** Places and removes what is late on one machine, as far as that is still so in its newest document. */
	async #tendOn(source: Source, { machine, waiting, ended }: Late): Promise<void> {
		const id = source.idOf(machine);
		try {
			const standings = await Promise.all(
				waiting.map((address) => readinessOf(source, address).catch(withoutAnswer)),
			);
			const ready = new Set(waiting.filter((_, index) => standings[index] === "ready"));
			const never = new Set(waiting.filter((_, index) => standings[index] === "not"));
			const gone = await endedOf(source, ended);
			if (ready.size + gone.length === 0) return;
			await write(source, machine, id, (value) => {
				if (!isKnown(value)) return DONE;
				// By the labels of now: they can have changed since the wait began.
				const wanted = this.#wanted(machine, floatingIn(value), source.terminals());
				const placed = withPlaced(
					value,
					wanted.filter(({ terminal }) => ready.has(qualified(terminal, machine))),
					liveOn(machine, source.terminals().keys()),
				);
				const there = placesIn(placed);
				// The ready ones have their pane now. One that is surely not ready may never be; one without a sure answer is
				// asked again in the next round.
				const waits = wanted.filter(
					({ terminal }) => !there.has(terminal) && !never.has(qualified(terminal, machine)),
				);
				// A space and a tab go with their last pane, and their names too. So the pane of an ended terminal stays
				// until each one that is to come there has its own.
				const panes = gone
					.map((address) => unqualified(address, machine))
					.filter((terminal) => {
						const at = there.get(terminal);
						if (at === undefined) return false;
						return !waits.some(({ labels }) => labels.space === at.space || labels.tab === at.tab);
					});
				const next = withoutTerminals(placed, new Set(panes));
				return next === value ? DONE : { kind: "write", value: next };
			});
		} catch (error) {
			// The next round tries again: a lost link, a machine that is away, or a core that takes no write now.
			if (!isOfCore(error)) throw error;
		}
	}

	#inTurn<T>(machine: string | undefined, work: () => Promise<T>): Promise<T> {
		const done = (this.#last.get(machine) ?? Promise.resolve()).then(work);
		this.#last.set(
			machine,
			done.catch(() => {}),
		);
		return done;
	}
}

function refused(why: Why, detail = ""): Arranged {
	return { kind: "refused", why, detail };
}

/** Whether the layout of `machine` may be written now. */
function isWritable(source: Source | undefined, machine: string | undefined): boolean {
	return source?.documents().some((one) => one.machine === machine) ?? false;
}

/**
 * Unplaced label-only spaces that must enter the document before moving `id` before `target` (`null`: at the end),
 * so no unplaced space jumps out of place; `undefined` when `id` or `target` exists nowhere on this machine.
 */
function missingForSpaceMove(
	id: string,
	target: string | null,
	existing: ReadonlySet<string>,
	unplacedOrder: readonly string[],
): ReadonlySet<string> | undefined {
	if (!existing.has(id) && !unplacedOrder.includes(id)) return undefined;
	if (target === null) return new Set(unplacedOrder);
	if (existing.has(target)) return existing.has(id) ? new Set() : new Set([id]);
	const at = unplacedOrder.indexOf(target);
	if (at < 0) return undefined;
	const missing = new Set(unplacedOrder.slice(0, at + 1));
	if (!existing.has(id)) missing.add(id);
	return missing;
}

/** Whether `error` is an answer of the core or the loss of it, and no fault of this plugin. */
function isOfCore(error: unknown): boolean {
	return error instanceof LinkLost || error instanceof CoreRefusal;
}

/** Whether two sets of labels put a terminal at the same place. */
function samePlacing(a: Labels, b: Labels): boolean {
	return a.space === b.space && a.tab === b.tab && a.tabName === b.tabName && a.split === b.split;
}

/** Writes what `change` makes of the newest document of `machine`, while the one with the id `id` has that name. */
async function write(
	source: Source,
	machine: string | undefined,
	id: string | undefined,
	change: (value: Json) => Next | Promise<Next>,
): Promise<Arranged> {
	const checkSame = () => {
		if (source.idOf(machine) !== id) throw new LinkLost("ended", "the machine went away");
	};
	const on = machine === undefined ? {} : { on: machine };
	for (let left = TRIES; ; left--) {
		const document = await readLayout(source.call, machine);
		checkSame();
		source.take(document);
		const layout = layoutIn(document.value);
		if (layout === undefined) return NOT_KNOWN;
		const next = await change(layout);
		if (next.kind !== "write") return next;
		const { value } = next;
		// `source` reads the machines from time to time only, and the layout of another one can have the same version.
		if (machine !== undefined) {
			const machines = machinesOf(await source.call("machine.list", {}));
			const now = machines.find(({ name, state }) => name === machine && state === "connected");
			if (!id || now?.id !== id) throw new LinkLost("ended", "the machine went away");
		}
		checkSame();
		try {
			const answer = await source.call("doc.set", { name: DOCUMENT, ...on, version: document.version, value });
			checkSame();
			source.take({ machine, version: number(json(answer).version), value });
			return DONE;
		} catch (error) {
			// The document was on its way: nobody told whether it arrived.
			const unanswered =
				error instanceof LinkLost || (error instanceof CoreRefusal && error.kind === "machine_timeout");
			if (unanswered) return refused("unknown", error.message);
			if (!(error instanceof CoreRefusal && error.kind === "conflict") || left === 1) throw error;
		}
	}
}

/** Reads the document of `machine`. */
export async function readLayout(call: Source["call"], machine: string | undefined): Promise<LayoutDocument> {
	const on = machine === undefined ? {} : { on: machine };
	const { version, value } = json(await call("doc.get", { name: DOCUMENT, ...on }));
	return { machine, version: number(version) ?? 0, value };
}

/** The views that `change` names, the one that it is about first. */
function viewsOf(change: Change): readonly string[] {
	switch (change.kind) {
		case "split":
			return [change.view, change.beside];
		case "swap":
			return [change.view, change.other];
		case "stack":
			return [change.view, change.onto, ...(change.before === null ? [] : [change.before])];
		case "resize":
			return [change.first, change.second];
		case "close":
		case "open":
			return change.views;
	}
}

/** `change` with the terminals as `machine` names them. */
function changeOn(change: Change, machine: string | undefined): Change {
	const own = (address: string) => unqualified(address, machine);
	switch (change.kind) {
		case "split":
			return { ...change, view: own(change.view), beside: own(change.beside) };
		case "swap":
			return { ...change, view: own(change.view), other: own(change.other) };
		case "stack": {
			const { view, onto, before } = change;
			return { ...change, view: own(view), onto: own(onto), before: before === null ? null : own(before) };
		}
		case "resize":
			return { ...change, first: own(change.first), second: own(change.second) };
		case "close":
		case "open":
			return { ...change, views: change.views.map(own) };
	}
}

/** Whether a terminal can have its pane now. `not`: hc said so. `unsure`: a later answer can be another one. */
type Readiness = "ready" | "not" | "unsure";

/**
 * Whether a terminal still runs and wants the pane that the list says, by its own record: a list can be older. As Herdr
 * does it with each pane, hc is told to keep the terminal: after a crash of its program or its machine it comes back as
 * a shell.
 */
async function readinessOf({ call, terminals }: Source, terminal: string): Promise<Readiness> {
	const record = await recordOf(call, terminal);
	const now = record && terminalOf(record)?.labels;
	const listed = terminals().get(terminal)?.labels;
	if (now === undefined || listed === undefined || now.space === "") return "not";
	// The list or the record is older. Both are the same in a moment, and the terminal can still come to this place.
	if (!samePlacing(now, listed)) return "unsure";
	if (record?.keep !== true) await call("terminal.keep", { terminal, keep: true });
	return "ready";
}

/** What a failed question about a terminal says: only a refusal that is about the terminal itself is an answer. */
function withoutAnswer(error: unknown): Readiness {
	if (!isOfCore(error)) throw error;
	return error instanceof CoreRefusal && !NO_ANSWER.has(error.kind) ? "not" : "unsure";
}

/** Whether a terminal ended for good, by the rule of Herdr's `checked_closed`: one that was lost can come back. */
async function hasEnded({ call }: Source, terminal: string): Promise<boolean> {
	const record = await recordOf(call, terminal);
	if (record === undefined) return true;
	// A terminal that runs again keeps the reason of its last end.
	return record.state !== "live" && (record.reason === "exited" || record.reason === "killed");
}

/** The record of a terminal; `undefined`: hc has none. */
async function recordOf(call: Source["call"], terminal: string): Promise<Json | undefined> {
	try {
		return json(await call("terminal.get", { terminal }));
	} catch (error) {
		if (error instanceof CoreRefusal && error.kind === "not_found") return undefined;
		throw error;
	}
}

/** Those of `addresses` that ended for good. One that the core gives no answer for did not, and holds no other one back. */
async function endedOf(source: Source, addresses: readonly string[]): Promise<readonly string[]> {
	const ended = await Promise.all(
		addresses.map((address) =>
			hasEnded(source, address).catch((error: unknown) => {
				if (isOfCore(error)) return false;
				throw error;
			}),
		),
	);
	return addresses.filter((_, index) => ended[index]);
}
