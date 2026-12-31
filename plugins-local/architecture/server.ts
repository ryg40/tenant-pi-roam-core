// The server side, for owners only: the open database while a page or another plugin holds it, its reads, and the
// changes of a person. Each call to SQLite is short and runs at once.

import { join } from "node:path";
import {
	defineFacet,
	type FacetHost,
	int,
	method,
	obj,
	oneOf,
	type PiRoamPrincipal,
	type Static,
	sleep,
	str,
} from "@earendil-works/pi-roam/v1";
import { admitOwner, ConfigFiles, configFile, ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { ArchitectureFile, databaseIn, keepConfig } from "./config.ts";
import { Architecture, Id, Mark, READS, Shape } from "./contract.ts";
import { CoreError } from "./core/errors.ts";
import { ImportError, parseImport, previewImport } from "./core/exchange.ts";
import type { Author } from "./core/log.ts";
import { changedSince, historyOf, linksOf, markOf, recordsAfter, shapeOf, undoStateOf } from "./core/read.ts";
import type { Store } from "./core/store.ts";
import { FILE } from "./database.ts";
import { OpenFile } from "./open-file.ts";
import { carryOut, takeImport } from "./orders.ts";
import { Desk, Done, History, Imported, Order, PARTS_MAX, type Refused, Undo } from "./own.ts";
import { architecturePlugin } from "./plugin.ts";
import { wire } from "./wire.ts";

/**
 * The one value of the parameter. It names nothing: Chord keeps a `local` without parameters as long as the server runs,
 * and one with parameters ends with its last holder. So the file is closed while nobody looks at it.
 */
const WHILE_HELD = { open: "while-held" } as const;

const Who = str({ max: 1_000 });

/** The open database, one for all pages. */
const Keeper = architecturePlugin.local("keeper", {
	version: 1,
	params: { open: oneOf(WHILE_HELD.open) },
	members: {
		mark: Mark,
		shape: Shape,
		undo: Undo,
		path: str(),
		...READS,
		history: method(obj({ record: Id }), History),
		change: method(obj({ who: Who, database: str(), order: Order }), Done),
		preview: method(obj({ who: Who, database: str(), text: str() }), Imported),
		take: method(obj({ who: Who, database: str(), text: str(), change: int() }), Imported),
	},
});

/** How often the file is asked whether another program changed it. */
const LOOK_MS = 700;

const NOTHING: Static<typeof Shape> = { tables: [], fields: [], views: [] };
const NO_UNDO: Static<typeof Undo> = { undo: null, redo: null };

export default defineFacet((host: FacetHost<PiRoamPrincipal>, self) => {
	self.contribute(ConfigFiles, [ArchitectureFile]);
	keepConfig(host);
	const known = new Set<string>();

	host.serve(Keeper, (_params, own) => {
		const runtime = own.registry(ServerRuntime);
		const config = own.follow(configFile(own, ArchitectureFile).attach);
		const mark = own.writable<Mark>({ kind: "opening" });
		const shape = own.writable(NOTHING);
		const undo = own.writable(NO_UNDO);
		const path = own.writable("");
		const file = new OpenFile(() => {
			const named = databaseIn(config.value);
			if (named === "unreadable") throw new CoreError("unreadable", "tenant.architecture.json");
			return named ?? join(runtime.value.dataDir, architecturePlugin.name, FILE);
		}, known);
		/** The version of the structure that `shape` has, with the file that it is of. */
		let shown = "";
		const look = () => {
			try {
				const store = file.store();
				const { base, change, shape: version } = markOf(store);
				const database = file.identity;
				const now = mark.value;
				if (now.kind === "open" && now.database === database && now.base === base && now.change === change) return;
				const structure = `${database} ${base} ${version}`;
				if (shown !== structure) shape.set(wire(shapeOf(store)));
				shown = structure;
				undo.set(wire(undoStateOf(store)));
				path.set(store.path);
				mark.set({ kind: "open", base, change, database });
			} catch (error) {
				if (!(error instanceof CoreError)) throw error;
				// Another program writes: the next look finds the end of it.
				if (error.code === "busy" && mark.value.kind === "open") return;
				const before = mark.value;
				if (before.kind === "failed" && before.code === error.code && before.detail === error.detail) return;
				mark.set({ kind: "failed", code: error.code, detail: error.detail });
			}
		};
		own.onLive(async (ctx) => {
			try {
				for (;;) {
					if (file.isStale() || mark.value.kind !== "open") look();
					await sleep(LOOK_MS, ctx);
				}
			} finally {
				file.end();
			}
		});
		/** Runs a write, and shows its end before the caller has the answer. */
		const written = async <T>(act: () => T) => {
			try {
				return act();
			} finally {
				look();
			}
		};
		const part = (read: (store: Store) => ReturnType<typeof changedSince>) => {
			const store = file.store();
			const { base, change } = markOf(store);
			return wire({ base, change, ...read(store) });
		};
		return {
			mark: own.derive([mark], ([now]) => now),
			shape: own.derive([shape], ([now]) => now),
			undo: own.derive([undo], ([now]) => now),
			path: own.derive([path], ([now]) => now),
			records: async ({ after }) => part((store) => ({ ...recordsAfter(store, after), gone: [] })),
			changed: async ({ since, after }) => part((store) => changedSince(store, since, after)),
			links: async ({ record }) => wire(linksOf(file.store(), record)),
			history: async ({ record }) => wire(historyOf(file.store(), record)),
			change: ({ who, database, order }) =>
				written(() => decided(() => carryOut(file.storeOf(database), by(who), order))),
			preview: async ({ who, database, text }) =>
				read(() => {
					const store = file.storeOf(database);
					const { change } = markOf(store);
					return wire({ kind: "done", change, result: previewImport(store, by(who), parseImport(text)) } as const);
				}),
			take: ({ who, database, text, change }) =>
				written(() => read(() => takeImport(file.storeOf(database), by(who), text, change))),
		};
	});

	host.serve(
		Architecture,
		(_params, _principal, _admitted, own) => {
			const { mark, shape, records, changed, links } = own.get(Keeper, WHILE_HELD);
			return { mark, shape, records, changed, links };
		},
		{ admit: admitOwner },
	);

	host.serve(
		Desk,
		(_params, principal, _admitted, own) => {
			const keeper = own.get(Keeper, WHILE_HELD);
			const who = principal.kind === "person" ? principal.name : principal.kind;
			/** The parts of the one file that this page wants to import. */
			let sent: { readonly file: string; readonly parts: string[] } | undefined;
			const textOf = (file: string) => (sent?.file === file ? sent.parts.join("") : undefined);
			return {
				undo: keeper.undo,
				path: keeper.path,
				change: ({ database, order }, ctx) => keeper.change({ who, database, order }, ctx),
				history: (order, ctx) => keeper.history(order, ctx),
				send: async ({ file, index, text }) => {
					if (index === 0) sent = { file, parts: [] };
					// A part that comes twice, after a lost connection, counts once.
					if (sent?.file === file && index <= sent.parts.length && index < PARTS_MAX) sent.parts[index] = text;
					return null;
				},
				preview: async ({ database, file }, ctx) => {
					const text = textOf(file);
					return text === undefined ? { kind: "lost" } : await keeper.preview({ who, database, text }, ctx);
				},
				take: async ({ database, file, change }, ctx) => {
					const text = textOf(file);
					if (text === undefined) return { kind: "lost" };
					const ended = await keeper.take({ who, database, text, change }, ctx);
					if (ended.kind === "done") sent = undefined;
					return ended;
				},
			};
		},
		{ admit: admitOwner },
	);
});

const by = (who: string): Author => ({ who, at: new Date() });

/** What `act` answers, or why nothing happened. */
function decided<T>(act: () => T): T | Refused {
	try {
		return act();
	} catch (error) {
		if (error instanceof CoreError) return { kind: "refused", code: error.code, detail: error.detail };
		throw error;
	}
}

/** What the import of a file answers, or what is wrong with the file. */
function read(act: () => Imported): Imported {
	return decided(() => {
		try {
			return act();
		} catch (error) {
			if (error instanceof ImportError) return wire({ kind: "problems", problems: error.problems } as const);
			throw error;
		}
	});
}
