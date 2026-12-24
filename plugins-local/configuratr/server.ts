// The server side: the setup and the kit's modules, read while an owner's page shows them, and the changes: each is
// reviewed first, and saved once with the ticket of its review. `SetupReads` reads once for all owners' pages, and `Desk`
// saves.

import { randomUUID } from "node:crypto";
import {
	arr,
	awaitWithContext,
	BACKGROUND_CONTEXT,
	defineFacet,
	type EpochMs,
	type FacetHost,
	int,
	invalid,
	isChordError,
	lit,
	method,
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
	AgentSetup,
	Change,
	Copy,
	type Failure,
	KitModules,
	type Modules,
	ModulesRead,
	Review,
	Saved,
	SavedFile,
	type Setup,
	SetupRead,
} from "./own.ts";
import { configuratrPlugin } from "./plugin.ts";
import { SetupFailure } from "./run.ts";
import { type Reviewed, readCopies, readModules, readSetup, review, save } from "./servr.ts";
import { hasHidden } from "./veil.ts";

/**
 * The one value of the readers' parameter. It names nothing: Chord keeps a `local` without parameters as long as the
 * server runs, and one with parameters ends with its last holder. So nothing is read while no page shows it.
 */
const WHILE_HELD = { reads: "while-held" } as const;
const WhileHeld = { reads: oneOf(WHILE_HELD.reads) };

/** The setup, and the reviews of its changes. */
const SetupReads = configuratrPlugin.local("read-setup", {
	version: 1,
	params: WhileHeld,
	members: {
		read: SetupRead,
		refresh: method(),
		review: method(Change, Review),
		copies: method(SavedFile, arr(Copy)),
	},
});

/** How a save ended that did not fail. A refused one never began, so nothing changed. */
const SaveEnd = union([
	obj({ kind: lit("refused"), why: oneOf("busy", "no-review") }),
	obj({ kind: lit("saved"), saved: Saved }),
]);

/** The saves. Without parameters, so a save outlives its page, and the next page's reads do not wait for it. */
const Desk = configuratrPlugin.local("desk", {
	version: 1,
	params: {},
	members: {
		/** How many saves ended, also those that failed, but not the refused ones. The reader follows it. */
		saves: int(),
		save: method(str(), SaveEnd),
	},
});

/** The kit's modules. */
const ModuleReads = configuratrPlugin.local("read-modules", {
	version: 1,
	params: WhileHeld,
	members: { read: ModulesRead, refresh: method() },
});

/** How often what shows is read again: files, and the kit's inventory, which takes seconds of a processor. */
const AGAIN_MS = { setup: 60_000, modules: 600_000 } as const;

export default defineFacet((host: FacetHost<PiRoamPrincipal>, self) => {
	const tickets = new Tickets();
	let saving = false;
	self.contribute(ConfigFiles, [SetupFile]);

	host.serve(SetupReads, (_params, own) => {
		const settings = own.follow(configFile(own, SetupFile).attach);
		const folder = () => servrOf(settings.value);
		const { read, refresh, fresh } = readAgain(own, AGAIN_MS.setup, async () => {
			const [setup, accounts] = await Promise.all([readSetup(folder()), readAccounts()]);
			return { ...setup, accounts };
		});
		// The first call has the saves of before the first read.
		let known: number | undefined;
		own.on(own.get(Desk, {}).saves, ({ value }) => {
			const before = known;
			known = value;
			// Not awaited: a save during this read must begin another one, and Chord holds the next call until this one ends.
			if (before !== undefined) void fresh().catch(unlessReleased);
		});
		return {
			read,
			refresh,
			review: async (change, ctx) => {
				if (textsOf(change).some(hasHidden)) throw refusal({ why: "hidden", detail: "" });
				const now = read.value;
				const setting =
					change.kind === "setting" && now.kind === "read"
						? now.value.files
								.find(({ harness }) => harness === change.harness)
								?.settings.find(({ key }) => key === change.key)
						: undefined;
				// Who leaves stops waiting, so a review that hangs doesn't hold the reads for the next page.
				const reviewed = await awaitWithContext(review(folder(), change, setting).catch(refuse), ctx);
				const { path, changed, lines, rest } = reviewed;
				return { ticket: tickets.add(reviewed), path, changed, lines, rest };
			},
			copies: (file, ctx) => awaitWithContext(readCopies(folder(), file).catch(refuse), ctx),
		};
	});
	host.serve(Desk, (_params, own) => {
		const settings = own.follow(configFile(own, SetupFile).attach);
		const saves = own.writable(0);
		return {
			saves: own.derive([saves], ([now]) => now),
			save: async (ticket) => {
				// One save at a time: two of them would each hold the file's old bytes.
				if (saving) return { kind: "refused", why: "busy" };
				const reviewed = tickets.take(ticket);
				if (reviewed === undefined) return { kind: "refused", why: "no-review" };
				saving = true;
				try {
					return { kind: "saved", saved: await save(servrOf(settings.value), reviewed) };
				} catch (error) {
					return refuse(error);
				} finally {
					saving = false;
					saves.set(saves.value + 1);
				}
			},
		};
	});
	host.serve(ModuleReads, (_params, own) => {
		const settings = own.follow(configFile(own, SetupFile).attach);
		const { read, refresh } = readAgain(own, AGAIN_MS.modules, () => readModules(servrOf(settings.value)));
		return { read, refresh };
	});

	host.serve(
		AgentSetup,
		(_params, _principal, _admitted, own) => {
			const reads = own.get(SetupReads, WHILE_HELD);
			const desk = own.get(Desk, {});
			return {
				read: reads.read,
				refresh: (ctx) => reads.refresh(ctx),
				review: (change, ctx) => reads.review(change, ctx),
				copies: ({ file }, ctx) => reads.copies(file, ctx),
				save: async ({ ticket }, ctx) => {
					let began = true;
					try {
						const end = await desk.save(ticket, ctx);
						began = end.kind === "saved";
						if (end.kind === "refused") throw refusal({ why: end.why, detail: "" });
						return end.saved;
					} finally {
						// The page has the new reading when its save answers, also a failed one: this is the one that the save began.
						if (began) await reads.refresh(ctx);
					}
				},
			};
		},
		{ admit: admitOwner },
	);
	host.serve(
		KitModules,
		(_params, _principal, _admitted, own) => {
			const reads = own.get(ModuleReads, WHILE_HELD);
			return { read: reads.read, refresh: (ctx) => reads.refresh(ctx) };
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
		case "setting":
			return [change.entry ?? "", change.value ?? ""];
		case "role":
		case "slot":
			return [change.value?.model ?? ""];
		case "back":
			return [change.copy];
	}
}

/** A value as its reads leave it: a failed one keeps the value before it, with its time. */
type Read<T> =
	| { readonly kind: "reading" }
	| { readonly kind: "failed"; readonly failure: Failure }
	| { readonly kind: "read"; readonly value: T; readonly at: EpochMs; readonly failure: Failure | null };

/** What `load` gives: read when `own` starts, then every `againMs` and on `refresh`, one read at a time. */
function readAgain<T extends Setup | Modules>(own: Self<PiRoamPrincipal>, againMs: number, load: () => Promise<T>) {
	const state = own.writable<Read<T>>({ kind: "reading" });
	let out: Promise<void> | undefined;
	const readOnce = async () => {
		try {
			state.set({ kind: "read", value: await load(), at: Date.now() as EpochMs, failure: null });
		} catch (error) {
			const failure = failureOf(error);
			const now = state.value;
			state.set(now.kind === "read" ? { ...now, failure } : { kind: "failed", failure });
		}
	};
	let again = false;
	const readNow = async () => {
		do {
			again = false;
			await readOnce();
		} while (again);
	};
	const refresh = async () => {
		out ??= readNow().finally(() => {
			out = undefined;
		});
		await out;
		return null;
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
	return { read: own.derive([state], ([now]) => now), refresh, fresh };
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
