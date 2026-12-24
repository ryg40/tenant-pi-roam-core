// The server side: the stored pages and the waiting Walkr sessions, read while an owner's page shows them, and the route
// of the sandboxed frame. `Pages`, `Unopened` and `Sessions` read once for all owners' pages, and `Desk` archives, restores
// and marks a page as opened.

import {
	arr,
	awaitWithContext,
	BACKGROUND_CONTEXT,
	bool,
	defineFacet,
	type EpochMs,
	type FacetHost,
	int,
	invalid,
	isChordError,
	method,
	nullable,
	obj,
	oneOf,
	type PiRoamPrincipal,
	reportError,
	type Self,
	type Static,
	sleep,
	str,
} from "@earendil-works/pi-roam/v1";
import { admitOwner, ConfigFiles, configFile } from "@earendil-works/pi-roam/v1/server";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { contentOf, markOpened, setArchived, storedPages, unopenedPages, waitingSessions } from "./artifactr.ts";
import { messages } from "./messages.ts";
import { ArtifactsFile, programOf } from "./own.server.ts";
import {
	type Failure,
	type Opened,
	PageList,
	SessionList,
	SetArchived,
	type StoredPage,
	StoredPages,
	UnopenedPages,
	WalkrSessions,
} from "./own.ts";
import { Copies, frameUrl, servePages } from "./page-route.ts";
import { artifactsPlugin } from "./plugin.ts";
import { StoreFailure } from "./run.ts";

/**
 * The one value of the readers' parameter. It names nothing: Chord keeps a `local` without parameters as long as the
 * server runs, and one with parameters ends with its last holder. So no store is read while no page shows it.
 */
const WHILE_HELD = { reads: "while-held" } as const;
const WhileHeld = { reads: oneOf(WHILE_HELD.reads) };

/** The stored pages as artifactr gives them. */
const Pages = artifactsPlugin.local("read-pages", {
	version: 1,
	params: WhileHeld,
	members: {
		list: PageList,
		refresh: method(),
		/** The content of a page of `list`: a slug that isn't in it goes nowhere. */
		content: method(str(), obj({ type: oneOf("html", "markdown"), text: str() })),
	},
});

/** A page that the store archived or restored; `nth` counts them. */
const Moved = obj({ nth: int(), change: SetArchived });

/** The slugs of the pages that the owner has not opened yet; `null`: servr keeps no count. */
const Slugs = nullable(arr(str()));

/** The pages that the owner has not opened yet, as servr counts them. */
const Unopened = artifactsPlugin.local("read-unopened", {
	version: 1,
	params: WhileHeld,
	members: { slugs: Slugs, failed: bool(), refresh: method() },
});

/** What the owner does with a page. Without parameters, so a call outlives its page, and the next list does not wait for it. */
const Desk = artifactsPlugin.local("desk", {
	version: 1,
	params: {},
	members: {
		/** The last ones, oldest first. The list's reader follows them. */
		moved: arr(Moved),
		setArchived: method(SetArchived),
		/** What was unopened after the last mark; `nth` counts the marks. The count's reader follows it. */
		marked: nullable(obj({ nth: int(), slugs: Slugs })),
		/** Marks a page as opened in servr; answers at once. */
		opened: method(str()),
	},
});

/** The most of them that are kept: a reader takes each at once. */
const MOVED_MAX = 20;

/** The waiting Walkr sessions. */
const Sessions = artifactsPlugin.local("read-sessions", {
	version: 1,
	params: WhileHeld,
	members: { list: SessionList, refresh: method() },
});

export default defineFacet((host: FacetHost<PiRoamPrincipal>, self) => {
	const copies = new Copies();
	const content = sharedContent();
	servePages(host, copies);
	self.contribute(ConfigFiles, [ArtifactsFile]);

	host.serve(Pages, (_params, own) => {
		const settings = own.follow(configFile(own, ArtifactsFile).attach);
		const program = () => programOf(settings.value);
		const { list, refresh, change } = readAgain(own, async () => ({ pages: await storedPages(program()) }));
		// The first call has those of before the first read.
		let known: number | undefined;
		own.on(own.get(Desk, {}).moved, ({ value }) => {
			const before = known;
			known = value.at(-1)?.nth ?? 0;
			if (before === undefined) return;
			for (const { nth, change: moved } of value)
				if (nth > before)
					change(({ pages }) => ({
						pages: pages.map((page) => (page.slug === moved.slug ? { ...page, archived: moved.archived } : page)),
					}));
		});
		return {
			list,
			refresh,
			content: async (slug, ctx) => {
				const { type } = pageOf(list.value, slug);
				if (type === "unknown") throw refusal({ why: "unreadable", detail: "" });
				// Who leaves stops waiting, so a read that hangs doesn't hold the list for the next page.
				return { type, text: await awaitWithContext(content(slug, type).catch(refuse), ctx) };
			},
		};
	});
	host.serve(Unopened, (_params, own) => {
		const { list, refresh, change } = readAgain(own, async () => ({ slugs: await unopenedPages() }));
		let first = true;
		own.on(own.get(Desk, {}).marked, ({ value }) => {
			// The first call has the one of before the first read.
			if (!first && value !== null) change(() => ({ slugs: value.slugs }));
			first = false;
		});
		return {
			// None after a failed read: an old number would look like the one of now.
			slugs: own.derive([list], ([now]) => (now.kind === "read" && now.failure === null ? now.slugs : null)),
			failed: own.derive([list], ([now]) => now.kind !== "reading" && now.failure !== null),
			refresh,
		};
	});
	host.serve(Desk, (_params, own) => {
		const settings = own.follow(configFile(own, ArtifactsFile).attach);
		const moved = own.writable<Static<typeof Moved>[]>([]);
		const marked = own.writable<{ readonly nth: number; readonly slugs: string[] | null } | null>(null);
		// One after the other: two at a time would each write the file without the mark of the other.
		let marking = Promise.resolve();
		// The slugs whose mark waits or runs: a page that is opened again meanwhile needs no second one.
		const unmarked = new Set<string>();
		return {
			moved: own.derive([moved], ([now]) => now),
			setArchived: async (change) => {
				await setArchived(programOf(settings.value), change.slug, change.archived).catch(refuse);
				const nth = (moved.value.at(-1)?.nth ?? 0) + 1;
				moved.set([...moved.value, { nth, change }].slice(-MOVED_MAX));
				return null;
			},
			marked: own.derive([marked], ([now]) => now),
			opened: async (slug) => {
				if (unmarked.has(slug)) return null;
				unmarked.add(slug);
				marking = marking
					.then(async () => {
						const slugs = await markOpened(slug);
						marked.set({ nth: (marked.value?.nth ?? 0) + 1, slugs });
					})
					.catch(unlessReleased)
					.finally(() => unmarked.delete(slug));
				return null;
			},
		};
	});
	host.serve(Sessions, (_params, own) => {
		const { list, refresh } = readAgain(own, async () => ({ sessions: await waitingSessions() }));
		return { list, refresh };
	});

	host.serve(
		StoredPages,
		(_params, principal, _admitted, own) => {
			const pages = own.get(Pages, WHILE_HELD);
			const unopened = own.get(Unopened, WHILE_HELD);
			const desk = own.get(Desk, {});
			const signIns = own.get(SignIns, {});
			return {
				list: pages.list,
				refresh: async (ctx) => {
					// The count too: else a new page shows in the list without "New".
					await Promise.all([pages.refresh(ctx), unopened.refresh(ctx)]);
					return null;
				},
				open: async ({ slug, scripts }, ctx) => {
					const { type, text } = await pages.content(slug, ctx);
					const opened: Opened =
						type === "markdown"
							? { kind: "markdown", text }
							: {
									kind: "html",
									url: await frameUrl(signIns, principal, copies.add({ html: text, scripts }), ctx),
								};
					// Last: a page that could not be shown stays "New".
					await desk.opened(slug, ctx);
					return opened;
				},
				setArchived: async (change, ctx) => {
					// A slug that isn't in the list goes nowhere.
					pageOf(pages.list.value, change.slug);
					return await desk.setArchived(change, ctx);
				},
			};
		},
		{ admit: admitOwner },
	);
	host.serve(
		UnopenedPages,
		(_params, _principal, _admitted, own) => {
			const unopened = own.get(Unopened, WHILE_HELD);
			return { slugs: unopened.slugs, failed: unopened.failed };
		},
		{ admit: admitOwner },
	);
	host.serve(
		WalkrSessions,
		(_params, _principal, _admitted, own) => {
			const sessions = own.get(Sessions, WHILE_HELD);
			return { list: sessions.list, refresh: (ctx) => sessions.refresh(ctx) };
		},
		{ admit: admitOwner },
	);
});

/** The page `slug` of `list`; a refusal when it isn't in it. */
function pageOf(list: PageList, slug: string): StoredPage {
	const page = list.kind === "read" ? list.pages.find((each) => each.slug === slug) : undefined;
	if (page === undefined) throw refusal({ why: "gone", detail: "" });
	return page;
}

/** The most reads of pages' contents at a time: each can be an ssh call, and `sshd` refuses too many. */
const CONTENTS_MAX = 4;

/**
 * `contentOf` with one read at a time for each page, shared by all who ask meanwhile, and no more than `CONTENTS_MAX`.
 * Past that the newest ask waits for a place, and the one that waited gets `busy`: who goes quickly from page to page
 * gets the last one, and not a refusal because of the pages before it.
 */
function sharedContent(): typeof contentOf {
	const running = new Map<string, Promise<string>>();
	let waiting: PromiseWithResolvers<void> | undefined;
	return async (slug, type) => {
		while (running.size >= CONTENTS_MAX && !running.has(slug)) {
			waiting?.reject(new StoreFailure("busy"));
			waiting = Promise.withResolvers<void>();
			await waiting.promise;
		}
		const shared = running.get(slug);
		if (shared !== undefined) return shared;
		const reading = contentOf(slug, type).finally(() => {
			running.delete(slug);
			waiting?.resolve();
			waiting = undefined;
		});
		running.set(slug, reading);
		return reading;
	};
}

/** How often a list that shows is read again. Each read can be an ssh call. */
const AGAIN_MS = 60_000;

/** A list as its reads leave it: a failed one keeps the rows before it, with their time. */
type ReadList<Rows> =
	| { readonly kind: "reading" }
	| { readonly kind: "failed"; readonly failure: Failure }
	| ({ readonly kind: "read"; readonly at: EpochMs; readonly failure: Failure | null } & Rows);

/** A list that `read` gives: read when `own` starts, then every `AGAIN_MS` and on `refresh`, one read at a time. */
function readAgain<Rows extends object>(own: Self<PiRoamPrincipal>, read: () => Promise<Rows>) {
	const list = own.writable<ReadList<Rows>>({ kind: "reading" });
	let changes = 0;
	let out: Promise<void> | undefined;
	const readOnce = async () => {
		const before = changes;
		try {
			const rows = await read();
			// A change since this read began is newer than what it read.
			if (changes === before) list.set({ kind: "read", at: Date.now() as EpochMs, failure: null, ...rows });
		} catch (error) {
			const failure = failureOf(error);
			const now = list.value;
			list.set(now.kind === "read" ? { ...now, failure } : { kind: "failed", failure });
		}
	};
	const readNow = async () => {
		let before: number;
		do {
			before = changes;
			await readOnce();
			// What a read left out because of a change comes from the next one: a new list has no rows until then.
		} while (changes !== before);
	};
	const refresh = async () => {
		out ??= readNow().finally(() => {
			out = undefined;
		});
		await out;
		return null;
	};
	own.onLive(async (ctx) => {
		for (;;) {
			await refresh();
			await sleep(AGAIN_MS, ctx);
		}
	});
	/** Changes the rows that show, after the store confirmed it. */
	const change = (to: (rows: Rows) => Rows) => {
		changes += 1;
		const now = list.value;
		if (now.kind === "read") list.set({ ...now, ...to(now) });
	};
	return { list: own.derive([list], ([now]) => now), refresh, change };
}

/** Reports why a mark that nobody awaits failed, unless the server ended meanwhile. */
function unlessReleased(error: unknown): void {
	if (!(isChordError(error) && error.code === "released"))
		reportError("artifacts: a page was not marked as opened", error, BACKGROUND_CONTEXT);
}

/** What an owner is told of `error`; an error of this plugin's own code goes on. */
function failureOf(error: unknown): Failure {
	if (error instanceof StoreFailure) return error.failure;
	throw error;
}

/** The refusal of a call, with its words for the page. */
function refusal(failure: Failure): Error {
	const message = messages.message("failure", failure.why, failure.detail);
	return invalid("args", `artifacts: ${failure.why}`, { message });
}

function refuse(error: unknown): never {
	throw refusal(failureOf(error));
}
