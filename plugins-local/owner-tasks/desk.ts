// The tasks of all producers as one list, and the owner's clicks back to the producer that has the task. It follows the
// producers for the plugin's life, so it knows when each task came, also with no page open.

import { type Context, type EpochMs, reportError, sleep } from "@earendil-works/pi-roam/v1";
import type { Producer } from "./config.ts";
import type { Answered, Coordinator, Overview, Press, Source, Task } from "./own.ts";
import { connected, type Send } from "./producer-link.ts";
import { type Button, pressOf, type Row, type Surface, Surfaces, surfaceOf } from "./surface.ts";

/** Why a click is refused. `unknown`: it went out, and its effect did not show in time. */
export type Refusal = "lost" | "gone" | "changed" | "busy" | "unknown";

/** A click that did not count, or of which nothing is known. */
export class Refused extends Error {
	readonly why: Refusal;

	constructor(why: Refusal) {
		super(`owner-tasks: ${why}`);
		this.why = why;
	}
}

/** What the desk needs of the plugin. */
export type DeskUses = {
	readonly publish: (overview: Overview) => void;
	/** The tasks that were seen before, by their key; the desk adds to it. */
	readonly seen: Map<string, EpochMs>;
	/** Keeps the times of new tasks, then tells of them: `spaces` has the space of each one. */
	readonly fresh: (keys: ReadonlyMap<string, EpochMs>, spaces: readonly string[], ctx: Context) => Promise<void>;
};

/** The wait before a new connection: the first one, and the longest after repeated failures. */
const RETRY_MS = { first: 1_000, most: 10_000 };

/** The frames of this time go to the page as one. */
const GATHER_MS = 100;

/** How long the first frames after a connection may take: the producer sends each surface in a frame of its own. */
const SETTLE_MS = 400;

/** How long the producer may take to show what a click did. It draws a click that counts at once. */
const REACT_MS = 5_000;

/** A producer that is followed. */
type Followed = {
	readonly machine: string;
	link: Source["link"];
	surfaces: Surfaces;
	send: Send | undefined;
	/** The clicks that wait for their effect, by the address of their coordinator. */
	readonly waiting: Map<string, Waiting>;
	/** The keys of the rows of each address by their label: an answered row has no name of its question on the wire. */
	readonly names: Map<string, { readonly revision: string; readonly keys: Map<string, string> }>;
};

/** A click that went out: `drawn` hears each frame of its coordinator, `ended` the end of the connection. */
type Waiting = { readonly drawn: (surface: Surface | undefined) => void; readonly ended: () => void };

/** The list and its clicks; see the head of the file. */
export class Desk {
	readonly #uses: DeskUses;
	#producers: readonly Followed[] = [];

	constructor(uses: DeskUses) {
		this.#uses = uses;
	}

	/** Follows `producers` until `ctx` ends. */
	async follow(producers: readonly Producer[], ctx: Context): Promise<void> {
		const followed = producers.map(({ url, machine = "" }) => ({
			url,
			producer: {
				machine,
				link: { kind: "connecting" },
				surfaces: new Surfaces(),
				send: undefined,
				waiting: new Map(),
				names: new Map(),
			} satisfies Followed as Followed,
		}));
		this.#producers = followed.map(({ producer }) => producer);
		this.#show(ctx);
		await Promise.all(followed.map(({ url, producer }) => this.#followOne(url, producer, ctx)));
	}

	/** Hands `press` to its producer when it fits the current state; resolves once a frame shows what it did. */
	async press(press: Press): Promise<void> {
		for (const producer of this.#producers) {
			const address = press.address.slice(prefixOf(producer).length);
			if (press.address !== prefixOf(producer) + address || address.includes("/")) continue;
			if (producer.link.kind !== "live" || producer.send === undefined) throw new Refused("lost");
			const parts = producer.surfaces.all.get(address);
			if (parts === undefined) throw new Refused("gone");
			const before = surfaceOf(parts);
			const button = this.#buttonFor(press, producer, before);
			if (button === undefined) throw new Refused("changed");
			if (producer.waiting.has(address)) throw new Refused("busy");
			const message = pressOf(address, button, press.kind === "own" ? press.text : "");
			const effect = Promise.withResolvers<"done" | Refusal>();
			producer.waiting.set(address, {
				drawn: (after) => {
					if (isDone(press, button, before, after)) effect.resolve("done");
					// Without its Button the producer refuses the click. Any other frame has another cause: the effect can follow.
					else if (!after?.buttons.some((one) => isSame(one, button))) effect.resolve("changed");
				},
				ended: () => effect.resolve("unknown"),
			});
			const late = setTimeout(() => effect.resolve("unknown"), REACT_MS);
			try {
				if (!producer.send(message)) throw new Refused("lost");
				const what = await effect.promise;
				if (what !== "done") throw new Refused(what);
			} finally {
				clearTimeout(late);
				producer.waiting.delete(address);
			}
			return;
		}
		throw new Refused("gone");
	}

	/** The Button for `press`, if the surface still shows what the owner saw. */
	#buttonFor(press: Press, producer: Followed, surface: Surface): Button | undefined {
		if (surface.revision !== press.revision) return undefined;
		const named = (name: string, literals: Readonly<Record<string, string>>) =>
			surface.buttons.find(
				(button) =>
					button.name === name && Object.entries(literals).every(([key, value]) => button.literals[key] === value),
			);
		switch (press.kind) {
			case "send":
				return named("send", { answerVersion: press.version });
			case "close":
				return named("close", {});
			default: {
				const row = surface.rows.find((one) => this.#keyOf(producer, press.address, surface, one) === press.key);
				if (row === undefined) return undefined;
				const target = { targetLabel: row.label };
				switch (press.kind) {
					case "choose":
						return row.choices.some(({ id, text }) => id === press.choice && text === press.text)
							? named("choose", { ...target, optionId: press.choice })
							: undefined;
					case "own":
						return named("other", target);
					case "confirm":
						return named("confirm", { ...target, answerVersion: press.version });
					case "undo":
						return row.answer === press.answer ? named("toggle", target) : undefined;
				}
			}
		}
	}

	async #followOne(url: string, producer: Followed, ctx: Context): Promise<void> {
		let wait = RETRY_MS.first;
		let since: EpochMs | undefined;
		for (;;) {
			let gathering: ReturnType<typeof setTimeout> | undefined;
			const showIn = (ms: number) => {
				gathering ??= setTimeout(() => {
					gathering = undefined;
					producer.link = { kind: "live" };
					this.#show(ctx);
				}, ms);
			};
			producer.surfaces = new Surfaces();
			const why = await connected(
				url,
				{
					opened: (send) => {
						producer.send = send;
						showIn(SETTLE_MS);
					},
					frame: (text) => {
						const named = producer.surfaces.apply(text);
						// Only now: a producer whose frames cannot be read opens each link as well.
						wait = RETRY_MS.first;
						since = undefined;
						for (const address of named) {
							const parts = producer.surfaces.all.get(address);
							if (parts === undefined) producer.names.delete(prefixOf(producer) + address);
							producer.waiting.get(address)?.drawn(parts && surfaceOf(parts));
						}
						showIn(GATHER_MS);
					},
				},
				ctx,
			);
			clearTimeout(gathering);
			producer.send = undefined;
			for (const { ended } of producer.waiting.values()) ended();
			ctx.abortSignal?.throwIfAborted();
			since ??= Date.now() as EpochMs;
			producer.link = { kind: "lost", why, since };
			this.#show(ctx);
			await sleep(wait, ctx);
			wait = Math.min(wait * 2, RETRY_MS.most);
		}
	}

	/** Publishes the list, and tells of the tasks that were never seen before. */
	#show(ctx: Context): void {
		const now = Date.now() as EpochMs;
		const keys = new Map<string, EpochMs>();
		const spaces: string[] = [];
		const coordinators = this.#producers.flatMap((producer) => {
			if (producer.link.kind !== "live") return [];
			return [...producer.surfaces.all].map(([own, parts]) => {
				const address = prefixOf(producer) + own;
				const surface = surfaceOf(parts);
				for (const row of surface.rows) {
					const key = this.#keyOf(producer, address, surface, row);
					if (row.answer !== undefined || this.#uses.seen.has(key)) continue;
					this.#uses.seen.set(key, now);
					// While its choices are still written, a row has no name yet: it counts as new once it has one.
					if (row.draftKey === undefined) continue;
					keys.set(key, now);
					spaces.push(surface.space);
				}
				return this.#coordinatorOf(producer, address, surface, now);
			});
		});
		const oldest = ({ tasks }: Coordinator) => tasks[0]?.since ?? now;
		this.#uses.publish({
			kind: "list",
			sources: this.#producers.map(({ machine, link }) => ({ machine, link })),
			coordinators: coordinators.sort((a, b) => oldest(a) - oldest(b)),
		});
		if (keys.size === 0) return;
		this.#uses.fresh(keys, spaces, ctx).catch((error) => {
			if (!ctx.abortSignal?.aborted) reportError("owner-tasks: new tasks", error, ctx);
		});
	}

	#coordinatorOf(producer: Followed, address: string, surface: Surface, now: EpochMs): Coordinator {
		const tasks: Task[] = [];
		const answered: Answered[] = [];
		for (const row of surface.rows) {
			const key = this.#keyOf(producer, address, surface, row);
			const { label, text, note, choices, answer } = row;
			const lines = [...row.lines];
			if (answer !== undefined) answered.push({ key, label, text, lines, answer });
			else
				tasks.push({
					key,
					label,
					text,
					lines,
					note,
					since: this.#uses.seen.get(key) ?? now,
					choices: [...choices],
					ownAnswer: row.maxLength ?? null,
					confirm: row.confirm ?? null,
				});
		}
		return {
			address,
			name: surface.name,
			space: surface.space,
			revision: surface.revision,
			status: [...surface.status],
			tasks: tasks.sort((a, b) => a.since - b.since),
			answered,
			send: surface.send ?? null,
			canClose: surface.buttons.some(({ name }) => name === "close"),
		};
	}

	/** The key of a row: the producer's name of the question, also once the row has an answer. */
	#keyOf({ names }: Followed, address: string, { revision }: Surface, { label, draftKey }: Row): string {
		let known = names.get(address);
		if (known?.revision !== revision) {
			known = { revision, keys: new Map() };
			names.set(address, known);
		}
		if (draftKey !== undefined) known.keys.set(label, `${address} ${draftKey}`);
		return known.keys.get(label) ?? `${address} ${revision} ${label}`;
	}
}

/** Whether `after`, drawn after the click on `button`, shows what `press` does. `undefined`: the surface is gone. */
function isDone(press: Press, button: Button, before: Surface, after: Surface | undefined): boolean {
	if (press.kind === "send" || press.kind === "close") {
		return !after?.buttons.some(({ name }) => name === press.kind);
	}
	if (after?.revision !== press.revision) return false;
	// By its label: in one report it names one task, and the key of an answer from an older report changes with an undo.
	const rowIn = ({ rows }: Surface) => rows.find(({ label }) => label === button.literals.targetLabel);
	const row = rowIn(after);
	if (row === undefined) return false;
	switch (press.kind) {
		case "choose":
		case "own":
			// The answer can also be the one of a click in the rail or in servr.
			if (row.answer !== undefined) return isAnswer(row.answer, press.text);
			return row.confirm !== undefined && row.confirm.version !== rowIn(before)?.confirm?.version;
		case "confirm":
			return row.answer !== undefined;
		case "undo":
			return row.answer === undefined;
	}
}

/** Whether two drawings have the same Button: its name and all that it sends. Its words can change. */
function isSame(a: Button, b: Button): boolean {
	return a.name === b.name && Object.entries(b.literals).every(([key, value]) => a.literals[key] === value);
}

/** Whether the producer shows `sent` as `answer`: it cuts a long one with "...", and a choice can have a rank behind it. */
function isAnswer(answer: string, sent: string): boolean {
	const plain = (words: string) => words.replace(/[\s\p{Cc}\p{Cf}]+/gu, " ").trim();
	return plain(sent).startsWith(plain(answer.replace(/\.\.\.$/, "")));
}

/** What stands before an address of the producer's machine, as hc writes it. */
function prefixOf({ machine }: Followed): string {
	return machine === "" ? "" : `${machine}/`;
}
