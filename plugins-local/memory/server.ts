// The server side: the catalogue and the state of OpenViking, read once for all owners' pages, and the reads and the
// searches of a page. Nothing here writes to OpenViking, and nothing reads it by a timer or because the link of a page
// came back.

import {
	awaitWithContext,
	BACKGROUND_CONTEXT,
	type Context,
	defineFacet,
	type EpochMs,
	type FacetHost,
	invalid,
	type PiRoamPrincipal,
	reportError,
} from "@earendil-works/pi-roam/v1";
import { admitOwner, ConfigFiles, configFile } from "@earendil-works/pi-roam/v1/server";
import { type Connection, connectionFileOf, isSameConnection, MemoryFile } from "./connection.ts";
import { MemoryFailure } from "./failure.ts";
import { messages } from "./messages.ts";
import { OpenViking } from "./openviking.ts";
import { Catalogue, Memories, type MemoryRow, type Project, reads, ServerState, type Why } from "./own.ts";
import { placeOf } from "./path.ts";
import { memoryPlugin } from "./plugin.ts";
import { originHere, serveServrAddress } from "./servr-address.ts";

/**
 * What was read last, for all pages. Without parameters it lives as long as the server, so a page whose link was lost
 * finds the same list again. It reads only when it is called.
 */
const Reader = memoryPlugin.local("reader", {
	version: 1,
	params: {},
	members: { catalogue: Catalogue, server: ServerState, ...reads },
});

/** How long after a read that went well an opened page starts no other one. */
const RECENT_MS = 60_000;

/** The most rows that one call of `rows` gives. */
const ROWS_MAX = 100;

const NOT_CHECKED: ServerState = {
	at: null,
	host: null,
	reachable: false,
	version: null,
	user: null,
	notReady: [],
	lastError: null,
};

/** The failures in which the server did not answer. */
const NO_ANSWER: ReadonlySet<Why> = new Set(["config", "unreachable", "timeout", "busy"]);

export default defineFacet((host: FacetHost<PiRoamPrincipal>, self) => {
	self.contribute(ConfigFiles, [MemoryFile]);
	serveServrAddress(host, originHere);
	host.serve(Reader, (_params, own) => {
		const settings = own.follow(configFile(own, MemoryFile).attach);
		const catalogue = own.writable<Catalogue>({ kind: "unread" });
		const server = own.writable<ServerState>(NOT_CHECKED);
		const openViking = new OpenViking(
			() => connectionFileOf(settings.value),
			({ why }) => {
				server.set({ ...server.value, lastError: { at: now(), why } });
			},
		);
		/** What all of the below, the catalogue and the server's state were read with. It holds the key: no page gets it. */
		let readWith: Connection | undefined;
		let rows: readonly MemoryRow[] = [];
		let times: ReadonlyMap<string, EpochMs | null> = new Map();
		let running: Promise<unknown> | undefined;
		let began = 0;

		const readCatalogue = async (on: Connection) => {
			if (catalogue.value.kind === "unread") catalogue.set({ kind: "reading" });
			try {
				const read = await openViking.memories(on);
				if (readWith !== on) return;
				rows = read.rows;
				times = new Map(rows.map(({ path, modified }) => [path, modified]));
				catalogue.set({
					kind: "read",
					at: now(),
					failure: null,
					projects: projectsOf(rows),
					partial: read.partial,
				});
			} catch (error) {
				const failure = whyOf(error);
				if (readWith !== on) return;
				const last = catalogue.value;
				catalogue.set(last.kind === "read" ? { ...last, failure } : { kind: "failed", failure });
			}
		};
		const checkServer = async (on: Connection) => {
			let state: ServerState = { ...NOT_CHECKED, at: now(), host: new URL(on.url).host };
			try {
				state = { ...state, ...(await openViking.health(on)), reachable: true };
				state = { ...state, notReady: await openViking.notReady(on) };
			} catch (error) {
				const why = whyOf(error);
				// A refusal is an answer too.
				state = { ...state, reachable: state.reachable || !NO_ANSWER.has(why) };
			}
			if (readWith === on) server.set({ ...state, lastError: server.value.lastError });
		};
		const read = async (on: Connection) => {
			if (running === undefined) {
				began = now();
				const started = Promise.all([readCatalogue(on), checkServer(on)]).finally(() => {
					if (running === started) running = undefined;
				});
				running = started;
			}
			await running;
		};
		// Not waited for: the state shows how it goes, and a failed request is a part of that state.
		const startRead = (on: Connection) => {
			void read(on).catch((error: unknown) => reportError("memory: a read failed", error, BACKGROUND_CONTEXT));
		};
		/** Drops what was read, for `next`. A read that still runs ends without a trace. */
		const drop = (next: Connection | undefined) => {
			readWith = next;
			rows = [];
			times = new Map();
			running = undefined;
		};
		/**
		 * The valid connection; `undefined`: there is none, and the state says so. When it is another one than that of the
		 * list, the list goes and a read starts: another key can have another user.
		 */
		const follow = async (): Promise<Connection | undefined> => {
			try {
				const valid = await openViking.connection();
				if (readWith !== undefined && isSameConnection(readWith, valid)) return readWith;
				const changed = readWith !== undefined;
				drop(valid);
				if (changed) {
					catalogue.set({ kind: "unread" });
					server.set({ ...NOT_CHECKED, lastError: server.value.lastError });
					startRead(valid);
				}
				return valid;
			} catch (error) {
				const failure = whyOf(error);
				drop(undefined);
				catalogue.set({ kind: "failed", failure });
				server.set({ ...NOT_CHECKED, at: now(), lastError: server.value.lastError });
				return undefined;
			}
		};

		return {
			catalogue: own.derive([catalogue], ([value]) => value),
			server: own.derive([server], ([value]) => value),
			begin: async () => {
				const on = await follow();
				const last = catalogue.value;
				const recent = last.kind === "read" && last.failure === null && now() - began < RECENT_MS;
				if (on !== undefined && !recent) startRead(on);
				return null;
			},
			refresh: async () => {
				const on = await follow();
				if (on !== undefined) await read(on);
				return null;
			},
			rows: async ({ project, kind, from }) => {
				await follow();
				const found = rows.filter(({ path }) => {
					const place = placeOf(path);
					return (project === null || place?.project === project) && (kind === null || place?.kind === kind);
				});
				return { rows: found.slice(from, from + ROWS_MAX), total: found.length };
			},
			open: async ({ path }, ctx) => {
				if (placeOf(path) === undefined) throw refusal("not-found");
				return await answered(openViking.memory(path), ctx);
			},
			search: async ({ text, by }, ctx) => {
				// The times come from the list, so that must be of the same key.
				await follow();
				const { hits, more } = await answered(openViking.search(text, by), ctx);
				return { hits: hits.map((hit) => ({ ...hit, modified: times.get(hit.path) ?? null })), more };
			},
		};
	});

	host.serve(
		Memories,
		(_params, _principal, _admitted, own) => {
			const reader = own.get(Reader, {});
			return {
				catalogue: reader.catalogue,
				server: reader.server,
				begin: (ctx) => reader.begin(ctx),
				refresh: (ctx) => reader.refresh(ctx),
				rows: (which, ctx) => reader.rows(which, ctx),
				open: (which, ctx) => reader.open(which, ctx),
				search: (what, ctx) => reader.search(what, ctx),
			};
		},
		{ admit: admitOwner },
	);
});

const now = () => Date.now() as EpochMs;

/** The projects of `rows` with their kinds, each in the order in which its first row comes. */
function projectsOf(rows: readonly MemoryRow[]): Project[] {
	const projects = new Map<string, Map<string, number>>();
	for (const { path } of rows) {
		const { project = "", kind = "" } = placeOf(path) ?? {};
		const kinds = projects.get(project) ?? new Map<string, number>();
		projects.set(project, kinds.set(kind, (kinds.get(kind) ?? 0) + 1));
	}
	return Array.from(projects, ([project, kinds]) => ({
		project,
		total: [...kinds.values()].reduce((sum, count) => sum + count, 0),
		kinds: Array.from(kinds, ([kind, total]) => ({ kind, total })),
	}));
}

/** The answer of `asked` for a caller, who stops waiting when it leaves; a failure as a refusal with its words. */
async function answered<T>(asked: Promise<T>, ctx: Context): Promise<T> {
	const refused = asked.catch((error: unknown) => {
		throw refusal(whyOf(error));
	});
	return await awaitWithContext(refused, ctx);
}

/** Why a request failed; an error of this plugin's own code goes on. */
function whyOf(error: unknown): Why {
	if (error instanceof MemoryFailure) return error.why;
	throw error;
}

function refusal(why: Why): Error {
	return invalid("args", `memory: ${why}`, { message: messages.message("failure", why) });
}
