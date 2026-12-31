// The server side: the setup, the accounts, and the kit's modules, read while an owner's page shows them, and the
// changes: each is reviewed first, and saved once with the ticket of its review. `SetupReads` reads setup and accounts
// independently (a slow account program never holds back the matrix, and a save never re-runs account programs), while
// `Desk` owns the warm Python bridge and serializes saves.

import { randomUUID } from "node:crypto";
import {
	arr,
	awaitWithContext,
	BACKGROUND_CONTEXT,
	bool,
	defineFacet,
	EpochMs,
	type FacetHost,
	int,
	invalid,
	isChordError,
	type JsonValue,
	lit,
	method,
	nullable,
	obj,
	oneOf,
	type PiRoamPrincipal,
	reportError,
	type Self,
	sleep,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { admitOwner, ConfigFiles, configFile } from "@earendil-works/pi-roam/v1/server";
import { readAccounts } from "./accounts.ts";
import { messages } from "./messages.ts";
import { SetupFile, servrOf } from "./own.server.ts";
import {
	AccountsRead,
	AgentSetup,
	Change,
	Copy,
	Explanation,
	type Failure,
	KitModules,
	KnownList,
	ModulesRead,
	RefreshResult,
	Review,
	type Saved,
	SavedFile,
	SetupRead,
} from "./own.ts";
import { servePageEntry } from "./page-entry.ts";
import { configuratrPlugin } from "./plugin.ts";
import { SetupFailure } from "./run.ts";
import { samePlain } from "./same-plain.ts";
import { hasServr, type Reviewed, ServrBridge } from "./servr.ts";
import { originHere, serveServrAddress } from "./servr-address.ts";
import { hasHidden } from "./veil.ts";

/**
 * The one value of the readers' parameter. It names nothing: Chord keeps a `local` without parameters as long as the
 * server runs, and one with parameters ends with its last holder. So nothing is read while no page shows it.
 */
const WHILE_HELD = { reads: "while-held" } as const;
const WhileHeld = { reads: oneOf(WHILE_HELD.reads) };

/** The setup, the accounts, and the reviews of changes. */
const SetupReads = configuratrPlugin.local("read-setup", {
	version: 2,
	params: WhileHeld,
	members: {
		read: SetupRead,
		readAt: nullable(EpochMs),
		accounts: AccountsRead,
		refresh: method(undefined, RefreshResult),
		refreshAfterSave: method(int(), RefreshResult),
		explanation: method(str(), nullable(Explanation)),
		review: method(Change, Review),
		copies: method(SavedFile, arr(Copy)),
	},
});

const SavedRaw = obj({
	path: str(),
	changed: bool(),
	diff: arr(obj({ sign: oneOf("-", "+"), text: str() })),
	backup: nullable(str()),
	notDone: arr(str()),
	failed: arr(str()),
	error: nullable(str()),
});

/** How a save ended that did not fail. A refused one never began, so nothing changed. */
const SaveEnd = union([
	obj({ kind: lit("refused"), why: oneOf("busy", "no-review") }),
	obj({ kind: lit("saved"), saved: SavedRaw, saves: int() }),
]);

/** The saves. Without parameters, so a save outlives its page, and the next page's reads do not wait for it. */
const Desk = configuratrPlugin.local("desk", {
	version: 2,
	params: {},
	members: {
		/** How many saves ended, also those that failed, but not the refused ones. The reader follows it. */
		saves: int(),
		save: method(str(), SaveEnd),
	},
});

/** The kit's modules and the known values of the model fields. */
const ModuleReads = configuratrPlugin.local("read-modules", {
	version: 3,
	params: WhileHeld,
	members: { read: ModulesRead, readAt: nullable(EpochMs), known: nullable(arr(KnownList)), refresh: method() },
});

/** How often what shows is read again: files, and the kit's inventory and model lists, which take seconds of a processor. */
const AGAIN_MS = { setup: 60_000, modules: 600_000 } as const;

/** How many veiled explanations `SetupReads` keeps in memory until the next setup read or release. */
const EXPLAIN_CACHE_MAX = 128;

/** How soon the warm Python worker closes once no page holds `SetupReads`. */
const BRIDGE_LINGER_MS = 5_000;

export default defineFacet((host: FacetHost<PiRoamPrincipal>, self) => {
	const tickets = new Tickets();
	const bridge = new ServrBridge();
	let saving = false;
	self.contribute(ConfigFiles, [SetupFile]);
	// The page shows the setup of this computer, never that of the key `remote`.
	serveServrAddress(host, originHere);
	servePageEntry(host, (own) => {
		const settings = own.follow(configFile(own, SetupFile).attach);
		return () => hasServr(servrOf(settings.value));
	});

	host.serve(SetupReads, (_params, own) => {
		const settings = own.follow(configFile(own, SetupFile).attach);
		const desk = own.get(Desk, {});
		const folder = () => servrOf(settings.value);
		// Bounded cache of veiled explanations for this reader's lifetime; cleared on each setup refresh.
		const explanations = new Map<string, Explanation | null>();
		let explainGen = 0;
		// When the last owner leaves, let the idle bridge worker exit shortly after.
		own.open(
			async () => bridge,
			(active) => active.idleSoon(BRIDGE_LINGER_MS),
		);
		// `desk` is not ready during declaration; `startedSaves`/`finishedSaves` track `desk.saves.value` across each read
		// so a read that began before a save never publishes over it or counts as the post-save good read.
		let startedSaves = -1;
		let finishedSaves = -1;
		const setupReads = readAgain(
			own,
			AGAIN_MS.setup,
			async () => {
				startedSaves = desk.saves.value;
				const next = await bridge.readSetup(folder());
				explanations.clear();
				explainGen += 1;
				return next;
			},
			() => desk.saves.value > startedSaves,
			() => {
				finishedSaves = startedSaves;
			},
		);
		// Accounts run on their own cadence so slow account programs never block the matrix or saves.
		const accountReads = readAgain(own, AGAIN_MS.setup, () => readAccounts());

		// The first call has the saves of before the first read.
		let known: number | undefined;
		own.on(desk.saves, ({ value }) => {
			const before = known;
			known = value;
			// Not awaited: a save during this read must begin another one, and Chord holds the next call until this one ends.
			if (before !== undefined && value > startedSaves) void setupReads.fresh().catch(unlessReleased);
		});

		return {
			read: setupReads.read,
			readAt: setupReads.readAt,
			accounts: accountReads.read,
			refresh: async () => {
				// Manual Reload refreshes setup right away and refreshes accounts in parallel without waiting for them.
				void accountReads.fresh().catch(unlessReleased);
				return setupReads.fresh();
			},
			refreshAfterSave: (targetSaves) =>
				// Guarantee one read that started at or after `targetSaves`, reusing any read `on(saves)` already started.
				finishedSaves >= targetSaves
					? Promise.resolve(setupReads.result())
					: startedSaves >= targetSaves
						? setupReads.refresh()
						: setupReads.fresh(),
			explanation: async (id, ctx) => {
				if (explanations.has(id)) return explanations.get(id) ?? null;
				const gen = explainGen;
				const found = await awaitWithContext(bridge.readExplanation(folder(), id).catch(refuse), ctx);
				if (gen === explainGen) {
					explanations.set(id, found);
					if (explanations.size > EXPLAIN_CACHE_MAX) {
						const oldest = explanations.keys().next().value;
						if (oldest !== undefined) explanations.delete(oldest);
					}
				}
				return found;
			},
			review: async (change, ctx) => {
				if (textsOf(change).some(hasHidden)) throw refusal({ why: "hidden", detail: "" });
				// Who leaves stops waiting, so a review that hangs doesn't hold the reads for the next page.
				const reviewed = await awaitWithContext(bridge.review(folder(), change).catch(refuse), ctx);
				const { path, changed, lines, rest } = reviewed;
				return { ticket: tickets.add(reviewed), path, changed, lines, rest };
			},
			copies: (file, ctx) => awaitWithContext(bridge.readCopies(folder(), file).catch(refuse), ctx),
		};
	});
	host.serve(Desk, (_params, own) => {
		const settings = own.follow(configFile(own, SetupFile).attach);
		const saves = own.writable(0);
		// Host-lifetime ownership: closes the warm Python bridge when the plugin unloads or the server stops.
		own.open(
			async () => bridge,
			(active) => active.close(),
		);
		return {
			saves: own.derive([saves], ([now]) => now),
			save: async (ticket) => {
				// One save at a time: two of them would each hold the file's old bytes.
				if (saving) return { kind: "refused", why: "busy" };
				const reviewed = tickets.take(ticket);
				if (reviewed === undefined) return { kind: "refused", why: "no-review" };
				saving = true;
				let nextSaves = saves.value;
				try {
					const saved = await bridge.save(servrOf(settings.value), reviewed);
					nextSaves = saves.value + 1;
					saves.set(nextSaves);
					return { kind: "saved", saved, saves: nextSaves };
				} catch (error) {
					nextSaves = saves.value + 1;
					saves.set(nextSaves);
					return refuse(error);
				} finally {
					saving = false;
				}
			},
		};
	});
	host.serve(ModuleReads, (_params, own) => {
		const settings = own.follow(configFile(own, SetupFile).attach);
		const { read, readAt, fresh } = readAgain(own, AGAIN_MS.modules, () =>
			bridge.readModules(servrOf(settings.value)),
		);
		// A read of its own: a list that is late or fails holds back neither the modules nor the setup.
		const lists = readAgain(own, AGAIN_MS.modules, () => bridge.readKnown(servrOf(settings.value)));
		return {
			read,
			readAt,
			known: own.derive([lists.read], ([now]) => (now.kind === "read" ? now.value : null)),
			refresh: async () => {
				void lists.fresh().catch(unlessReleased);
				await fresh();
				return null;
			},
		};
	});

	host.serve(
		AgentSetup,
		(_params, _principal, _admitted, own) => {
			const reads = own.get(SetupReads, WHILE_HELD);
			const desk = own.get(Desk, {});
			return {
				read: reads.read,
				readAt: reads.readAt,
				accounts: reads.accounts,
				refresh: (ctx) => reads.refresh(ctx),
				explanation: ({ id }, ctx) => reads.explanation(id, ctx),
				review: (change, ctx) => reads.review(change, ctx),
				copies: ({ file }, ctx) => reads.copies(file, ctx),
				save: async ({ ticket }, ctx) => {
					let began = true;
					let targetSaves = 0;
					let savedRaw: Omit<Saved, "read"> | undefined;
					let done: Saved | undefined;
					try {
						const end = await desk.save(ticket, ctx);
						began = end.kind === "saved";
						if (end.kind === "refused") throw refusal({ why: end.why, detail: "" });
						savedRaw = end.saved;
						targetSaves = end.saves;
					} finally {
						// The page has the new reading when its save answers, also a failed one: this is the one that the save began.
						if (began) {
							if (savedRaw !== undefined) {
								const read = await reads.refreshAfterSave(targetSaves, ctx);
								done = { ...savedRaw, read };
							} else {
								await reads.refreshAfterSave(desk.saves.value, ctx).catch(() => {});
							}
						}
					}
					return done!;
				},
			};
		},
		{ admit: admitOwner },
	);
	host.serve(
		KitModules,
		(_params, _principal, _admitted, own) => {
			const reads = own.get(ModuleReads, WHILE_HELD);
			return { read: reads.read, readAt: reads.readAt, known: reads.known, refresh: (ctx) => reads.refresh(ctx) };
		},
		{ admit: admitOwner },
	);
});

/** The most reviews that wait for their save; the oldest goes first. */
const TICKETS_MAX = 20;

/** The reviewed changes that can be saved, each once. */
class Tickets {
	readonly #reviewed = new Map<string, Reviewed>();

	add(reviewed: Reviewed): string {
		const ticket = randomUUID();
		this.#reviewed.set(ticket, reviewed);
		for (const oldest of this.#reviewed.keys()) {
			if (this.#reviewed.size <= TICKETS_MAX) break;
			this.#reviewed.delete(oldest);
		}
		return ticket;
	}

	take(ticket: string): Reviewed | undefined {
		const reviewed = this.#reviewed.get(ticket);
		this.#reviewed.delete(ticket);
		return reviewed;
	}
}

/** The words of a change that go into a file or name a place in it. */
function textsOf(change: Change): string[] {
	switch (change.kind) {
		case "skill":
			return [change.path];
		case "setting": {
			const value = change.value;
			const parts = typeof value === "string" ? [value] : Array.isArray(value) ? value : [];
			return [change.entry ?? "", ...parts];
		}
		case "role":
		case "slot":
			return [change.value?.model ?? ""];
		case "back":
			return [change.copy];
	}
}

/** A value as its reads leave it: a failed one keeps the value before it; `readAt` holds the last good read time. */
type Read<T> =
	| { readonly kind: "reading" }
	| { readonly kind: "failed"; readonly failure: Failure }
	| {
			readonly kind: "read";
			readonly value: T;
			readonly failure: Failure | null;
	  };

/**
 * What `load` gives: read when `own` starts, then every `againMs` and on `refresh`, one read at a time.
 * Advances `readAt` monotonically on every good read (never on failure) while skipping unchanged large payloads.
 */
function readAgain<T extends JsonValue>(
	own: Self<PiRoamPrincipal>,
	againMs: number,
	load: () => Promise<T>,
	isStale: () => boolean = () => false,
	onDone: () => void = () => {},
) {
	// One writable for read and readAt so each read commits them in one message; identical `read` refs publish no ops.
	const state = own.writable<{ readonly read: Read<T>; readonly readAt: EpochMs | null }>({
		read: { kind: "reading" },
		readAt: null,
	});
	let out: Promise<void> | undefined;
	const readOnce = async () => {
		try {
			const next = await load();
			if (isStale()) {
				again = true;
				return;
			}
			const { read, readAt } = state.value;
			const nextAt = Math.max(Date.now(), (readAt ?? 0) + 1) as EpochMs;
			const nextRead: Read<T> =
				read.kind === "read" && read.failure === null && samePlain(read.value, next)
					? read
					: { kind: "read", value: next, failure: null };
			state.set({ read: nextRead, readAt: nextAt });
			onDone();
		} catch (error) {
			const failure = failureOf(error);
			if (isStale()) {
				again = true;
				return;
			}
			const { read, readAt } = state.value;
			if (read.kind === "read") {
				if (!samePlain(read.failure, failure)) state.set({ read: { ...read, failure }, readAt });
			} else if (read.kind !== "failed" || !samePlain(read.failure, failure)) {
				state.set({ read: { kind: "failed", failure }, readAt });
			}
			onDone();
		}
	};
	let again = false;
	const readNow = async () => {
		do {
			again = false;
			await readOnce();
		} while (again);
	};
	const result = (): { readonly readAt: EpochMs | null; readonly failure: Failure | null } => {
		const { read, readAt } = state.value;
		return { readAt, failure: read.kind === "reading" ? null : read.failure };
	};
	const refresh = async () => {
		out ??= readNow().finally(() => {
			out = undefined;
		});
		await out;
		return result();
	};
	/** A read that began after this call: one that is out can hold what was there before a change. */
	const fresh = () => {
		again = true;
		return refresh();
	};
	own.onLive(async (ctx) => {
		for (;;) {
			await refresh();
			await sleep(againMs, ctx);
		}
	});
	return {
		read: own.derive([state], ([now]) => now.read),
		readAt: own.derive([state], ([now]) => now.readAt),
		result,
		refresh,
		fresh,
	};
}

/** Reports why a read that nobody awaits failed, unless its reader ended meanwhile. */
function unlessReleased(error: unknown): void {
	if (!(isChordError(error) && error.code === "released"))
		reportError("configuratr: a read after a save failed", error, BACKGROUND_CONTEXT);
}

/** What an owner is told of `error`; an error of this plugin's own code goes on. */
function failureOf(error: unknown): Failure {
	if (error instanceof SetupFailure) return error.failure;
	throw error;
}

/** The refusal of a call, with its words for the page. */
function refusal(failure: Failure): Error {
	const message = messages.message("failure", failure.why, failure.detail);
	return invalid("args", `configuratr: ${failure.why}`, { message });
}

function refuse(error: unknown): never {
	throw refusal(failureOf(error));
}
