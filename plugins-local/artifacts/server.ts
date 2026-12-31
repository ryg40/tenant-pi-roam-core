// The server side: the stored pages and the waiting Walkr sessions, read while an owner's page shows them, and the routes
// of the sandboxed frame, saved file, and binary thumbnails. `Store` and `Sessions` read once for all owners' pages.

import { createHash } from "node:crypto";
import {
	arr,
	awaitWithContext,
	BACKGROUND_CONTEXT,
	bool,
	bytes,
	type Ctx,
	defineFacet,
	type EpochMs,
	type FacetHost,
	int,
	invalid,
	isChordError,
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
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { ArrivalTracker } from "./arrival-tracker.ts";
import {
	changeStoreBatch,
	contentOf,
	hasStore,
	MARKDOWN_MAX,
	markOpened,
	PAGE_MAX,
	picturesOf,
	type StoreList,
	servrOrigin,
	storeList,
	waitingSessions,
} from "./artifactr.ts";
import { messages } from "./messages.ts";
import { ArtifactsFile, programOf } from "./own.server.ts";
import {
	Arrivals,
	type ChangeOutcome,
	Changes,
	ChangesResult,
	ChangeTarget,
	EntriesQuery,
	EntriesResult,
	type EntryState,
	type Failure,
	type ListQuery,
	NO_ARRIVALS,
	type Opened,
	type PagedList,
	PageList,
	PageSummary,
	PICTURES_MAX,
	RefreshResult,
	SessionList,
	Slug,
	StoredList,
	type StoredPage,
	StoredPageEntry,
	StoredPages,
	SyncWhen,
	sameSlugs,
	sameStoredPage,
	UnopenedPages,
	WalkrSessions,
} from "./own.ts";
import { servePageEntry } from "./page-entry.ts";
import { Copies, servePages, type ThumbRead, ThumbTokens, urlOf } from "./page-route.ts";
import { artifactsPlugin } from "./plugin.ts";
import { StoreFailure } from "./run.ts";
import { serveServrAddress } from "./servr-address.ts";
import { countsOf, listPageData, sameArchive } from "./servr-page.ts";

/**
 * The one value of the readers' parameter. It names nothing: Chord keeps a `local` without parameters as long as the
 * server runs, and one with parameters ends with its last holder. So no store is read while no page of an owner is open.
 */
const WHILE_HELD = { reads: "while-held" } as const;
const WhileHeld = { reads: oneOf(WHILE_HELD.reads) };

/** Freshness gates owned by `Store`: 2 s on opening the list (as servr's `STATE_SECONDS`), 15 s on periodic polls. */
const OPEN_FRESH_MS = 2_000;
const POLL_FRESH_MS = 15_000;

/** Result of reading one thumbnail for the HTTP route. */
const PictureResult = union([
	obj({ kind: lit("hit"), bytes: bytes(), etag: str() }),
	obj({ kind: lit("miss") }),
	obj({ kind: lit("failed") }),
]);

/**
 * The store as its last program left it. The link in the title bar holds it for its count, so the list is there at once
 * when the page opens.
 */
const Store = artifactsPlugin.local("store", {
	version: 3,
	params: WhileHeld,
	members: {
		list: PageList,
		archiveNth: int(),
		summary: PageSummary,
		/** The slugs of the pages that the owner has not opened yet; `null`: servr keeps no marks, or nothing was read. */
		unopened: nullable(arr(str())),
		failed: bool(),
		arrivals: Arrivals,
		refresh: method(undefined, RefreshResult),
		sync: method(SyncWhen, int()),
		/** Looks up current rows by slug against one snapshot of the store. */
		entries: method(EntriesQuery, EntriesResult),
		/** The file of a page of `list` for viewing, with the target to mark opened once the address is ready. */
		openContent: method(
			obj({ slug: str(), version: str() }),
			obj({ type: oneOf("html", "markdown"), name: str(), text: str(), mark: nullable(ChangeTarget) }),
		),
		/** Queues a background seen mark for `target` without waiting for it. */
		markOpened: method(ChangeTarget),
		/** The file of a page of `list` for saving (10 MiB limit): never marks a page as opened. */
		fileContent: method(
			obj({ slug: str(), version: str() }),
			obj({ type: oneOf("html", "markdown"), name: str(), text: str() }),
		),
		/** One binary JPEG thumbnail with its ETag for the HTTP route, coalescing concurrent misses into one store call. */
		picture: method(obj({ slug: Slug, key: str() }), PictureResult),
		changes: method(Changes, ChangesResult),
	},
});

/** The waiting Walkr sessions. */
const Sessions = artifactsPlugin.local("read-sessions", {
	version: 2,
	params: WhileHeld,
	members: { list: SessionList, refresh: method() },
});

export default defineFacet((host: FacetHost<PiRoamPrincipal>, self) => {
	const copies = new Copies();
	const thumbTokens = new ThumbTokens();
	// Reuses `Store`'s `bySlug` map in `StoredPageEntry` without scanning `list.pages` on every update.
	const pagesBySlug = new WeakMap<readonly StoredPage[], ReadonlyMap<string, StoredPage>>();
	const readThumb = async (slug: string, key: string, ctx: Ctx): Promise<ThumbRead> => {
		const store = await ctx.get(Store, WHILE_HELD);
		try {
			return await store.picture({ slug, key }, ctx);
		} finally {
			store.release();
		}
	};
	servePages(host, copies, readThumb);
	self.contribute(ConfigFiles, [ArtifactsFile]);
	serveServrAddress(host, servrOrigin);
	servePageEntry(host, (own) => {
		const settings = own.follow(configFile(own, ArtifactsFile).attach);
		return () => hasStore(programOf(settings.value));
	});

	host.serve(Store, (_params, own) => {
		const settings = own.follow(configFile(own, ArtifactsFile).attach);
		const program = () => programOf(settings.value);
		const snapshot = own.writable<{
			readonly list: PageList;
			readonly archiveNth: number;
			readonly bySlug: ReadonlyMap<string, StoredPage>;
		}>({
			list: { kind: "reading" },
			archiveNth: 0,
			bySlug: new Map(),
		});
		const marks = own.writable<{ readonly slugs: string[] | null; readonly nth: number }>({
			slugs: null,
			nth: 0,
		});
		const arrivals = own.writable<Arrivals>(NO_ARRIVALS);
		const tracker = new ArrivalTracker();
		const inOrder = oneAfterTheOther();
		let lastFreshAt = 0;
		let lastTryAt = 0;

		/** Sets `marks` and advances `marks.nth` only when the unopened slug list actually changed. */
		const setUnopened = (next: string[] | null): void => {
			const cur = marks.value;
			if (!sameSlugs(cur.slugs, next)) {
				marks.set({ slugs: next, nth: Math.max(cur.nth + 1, Date.now()) });
			}
		};

		/** Removes confirmed-seen slugs from `marks` without touching `list` (zero pages broadcast). */
		const dropUnopened = (slugs: readonly string[]): void => {
			const cur = marks.value;
			if (cur.slugs === null || slugs.length === 0) return;
			const dropped = new Set(slugs);
			const after = cur.slugs.filter((slug) => !dropped.has(slug));
			if (after.length !== cur.slugs.length) {
				marks.set({ slugs: after, nth: Math.max(cur.nth + 1, Date.now()) });
			}
		};

		/** Shows `next`, updating `list` and `marks` independently; `nth` starts at `Date.now()` across restarts. */
		const show = ({ retention, pages, unopened: slugs }: StoreList, began: number): number => {
			lastFreshAt = began;
			lastTryAt = began;
			const { list: now, archiveNth } = snapshot.value;
			const before = now.kind === "read" ? now.nth : 0;
			setUnopened(slugs);
			const nextArrivals = tracker.onRead(pages, slugs, began);
			if (nextArrivals !== undefined) arrivals.set(nextArrivals);
			const samePages =
				now.kind === "read" &&
				now.retention === retention &&
				now.pages.length === pages.length &&
				pages.every((page, at) => sameStoredPage(now.pages[at]!, page));
			if (samePages && now.failure === null) return before;
			const next = Math.max(before + 1, Date.now());
			const nextRead = { kind: "read" as const, nth: next, retention, pages, failure: null };
			// Adopt `next` (not `archiveNth + 1`) so `archiveNth` is unique across `Store` restarts after reconnect.
			const nextArchiveNth = now.kind !== "read" || !sameArchive(now, nextRead) ? next : archiveNth;
			const bySlug = new Map<string, StoredPage>();
			for (const page of pages) bySlug.set(page.slug, page);
			pagesBySlug.set(pages, bySlug);
			snapshot.set({ list: nextRead, archiveNth: nextArchiveNth, bySlug });
			return next;
		};

		const lifecycle = new AbortController();
		const stopLifecycle = () => lifecycle.abort();
		const readNow = async () => {
			if (lifecycle.signal.aborted) return;
			const began = Date.now();
			lastTryAt = began;
			try {
				const next = await storeList(program());
				if (lifecycle.signal.aborted) return;
				show(next, began);
			} catch (error) {
				if (lifecycle.signal.aborted || (isChordError(error) && error.code === "released")) return;
				lastTryAt = Date.now();
				arrivals.set(tracker.onFailure());
				const failure = failureOf(error);
				const { list: now, archiveNth, bySlug } = snapshot.value;
				snapshot.set({
					list: now.kind === "read" ? { ...now, failure } : { kind: "failed", failure },
					archiveNth,
					bySlug,
				});
			}
		};
		let reading: Promise<void> | undefined;
		const refreshList = async (): Promise<void> => {
			reading ??= inOrder(readNow).finally(() => {
				reading = undefined;
			});
			await reading;
		};
		const refresh = async (): Promise<RefreshResult> => {
			await refreshList();
			const now = snapshot.value.list;
			const ok = now.kind === "read" && now.failure === null;
			return {
				ok,
				nth: now.kind === "read" ? now.nth : 0,
				marksNth: ok ? marks.value.nth : 0,
				unopened: ok ? marks.value.slugs : null,
				failure: now.kind === "reading" ? null : now.failure,
			};
		};
		const sync = async (when: SyncWhen) => {
			const now = snapshot.value.list;
			if (when === "poll") {
				if (lastTryAt !== 0 && Date.now() - lastTryAt < POLL_FRESH_MS) return now.kind === "read" ? now.nth : 0;
			} else if (
				when === "open" &&
				now.kind === "read" &&
				now.failure === null &&
				Date.now() - lastFreshAt < OPEN_FRESH_MS
			) {
				return now.nth;
			}
			await refreshList();
			const after = snapshot.value.list;
			return after.kind === "read" ? after.nth : 0;
		};
		own.onLive(async (ctx) => {
			// Chord restarts `onLive` after an unexpected error: end `lifecycle` only with the owner's context.
			if (ctx.abortSignal?.aborted) lifecycle.abort();
			else ctx.abortSignal?.addEventListener("abort", stopLifecycle, { once: true });
			try {
				for (;;) {
					const age = Date.now() - lastFreshAt;
					if (lastFreshAt === 0 || age >= AGAIN_MS) {
						await refreshList();
						await sleep(AGAIN_MS, ctx);
					} else {
						await sleep(AGAIN_MS - age, ctx);
					}
				}
			} finally {
				if (ctx.abortSignal?.aborted) lifecycle.abort();
			}
		});
		const pictures = new Pictures((batch) => picturesOf(program(), batch));
		const livePictureStatus = (slug: string, key: string): "ok" | "miss" | "failed" => {
			const { list: now, bySlug } = snapshot.value;
			if (now.kind === "reading") return "miss";
			// Refuse cached pictures after a failed store read so stale snapshots never answer 200/304.
			if (now.kind === "failed" || now.failure !== null) return "failed";
			const page = bySlug.get(slug);
			return page !== undefined && !page.archived && page.thumbnail === key ? "ok" : "miss";
		};
		own.open(
			async () => pictures,
			(active) => active.dispose(),
		);
		const contents = new Contents();
		// Targets `(slug, version, moveId)` whose mark is queued or running: skips only exact duplicates.
		const unmarked = new Set<string>();
		const reportMarkError = (error: unknown) => {
			if (!lifecycle.signal.aborted) unlessReleased(error);
		};
		const markInBackground = (target: ChangeTarget) => {
			const key = `${target.slug}\0${target.version}\0${target.moveId}`;
			if (unmarked.has(key)) return;
			unmarked.add(key);
			void inOrder(async () => {
				if (lifecycle.signal.aborted) return;
				const outcome = await markOpened(program(), target);
				if (lifecycle.signal.aborted) return;
				if (outcome.kind === "done") {
					dropUnopened([target.slug]);
				} else if (outcome.code !== "CHANGED" && outcome.code !== "ARCHIVED" && outcome.code !== "NOT_FOUND") {
					reportMarkError(new StoreFailure("refused", outcome.code));
				}
			})
				.catch(reportMarkError)
				.finally(() => unmarked.delete(key));
		};
		const readContent = async (
			slug: string,
			version: string,
			limit: number,
			ctx: Parameters<typeof awaitWithContext>[1],
		) => {
			const cached = contents.get(slug, version);
			if (cached !== undefined) return cached;
			return await awaitWithContext(
				contents
					.load(slug, version, limit, () => contentOf(slug, limit, version))
					.catch((error: unknown) => {
						if (error instanceof StoreFailure && error.failure.why === "changed")
							void refreshList().catch((err) => unlessReleased(err, "artifacts: list refresh failed"));
						refuse(error);
					}),
				ctx,
			);
		};
		const list = own.derive([snapshot], ([now]) => now.list);
		const archiveNth = own.derive([snapshot], ([now]) => now.archiveNth);
		const summary = own.derive([snapshot], ([now]) => summaryOf(now.list, now.archiveNth));
		return {
			list,
			archiveNth,
			summary,
			// None after a failed read: an old number would look like the one of now.
			unopened: own.derive([snapshot, marks], ([{ list: now }, currentMarks]) =>
				now.kind === "read" && now.failure === null ? currentMarks.slugs : null,
			),
			failed: own.derive(
				[snapshot],
				([{ list: now }]) => now.kind === "failed" || (now.kind === "read" && now.failure !== null),
			),
			arrivals: own.derive([arrivals], ([latest]) => latest),
			refresh,
			sync,
			entries: async ({ slugs, newOnly, expectedNth, expectedMarksNth }) => {
				const { list: now, bySlug } = snapshot.value;
				const currentMarks = marks.value;
				if (now.kind !== "read" || now.failure !== null) return { kind: "unavailable" as const };
				if (newOnly && currentMarks.slugs === null) return { kind: "unavailable" as const };
				if (expectedNth !== null && now.nth !== expectedNth) return { kind: "changed" as const };
				if (expectedMarksNth !== null && currentMarks.nth !== expectedMarksNth) return { kind: "changed" as const };
				const unopenedSet = newOnly ? new Set(currentMarks.slugs!) : undefined;
				const items: StoredPage[] = [];
				const seen = new Set<string>();
				for (const slug of slugs) {
					if (seen.has(slug)) continue;
					seen.add(slug);
					const page = bySlug.get(slug);
					if (page === undefined || (newOnly && (page.archived || !unopenedSet!.has(slug)))) continue;
					items.push(page);
				}
				return { kind: "ok" as const, nth: now.nth, marksNth: currentMarks.nth, items };
			},
			openContent: async ({ slug, version }, ctx) => {
				const { page, type } = readablePage(snapshot.value, slug, version);
				const limit = type === "html" ? PAGE_MAX : MARKDOWN_MAX;
				const loaded = await readContent(slug, page.version, limit, ctx);
				if (loaded.bytes > limit) throw refusal({ why: "too-large", detail: "" });
				const mark =
					!page.archived && marks.value.slugs?.includes(slug) === true
						? { slug, version: page.version, moveId: page.moveId }
						: null;
				return { type, name: page.file, text: loaded.text, mark };
			},
			markOpened: async (target) => {
				markInBackground(target);
				return null;
			},
			fileContent: async ({ slug, version }, ctx) => {
				const { page, type } = readablePage(snapshot.value, slug, version);
				const loaded = await readContent(slug, page.version, PAGE_MAX, ctx);
				return { type, name: page.file, text: loaded.text };
			},
			picture: async ({ slug, key }, ctx): Promise<ThumbRead> => {
				if (snapshot.value.list.kind === "reading" && reading !== undefined) {
					await awaitWithContext(reading, ctx);
				}
				const before = livePictureStatus(slug, key);
				if (before !== "ok") return { kind: before };
				try {
					const found = await awaitWithContext(pictures.get(slug, key), ctx);
					// Recheck membership and store health after awaiting so concurrent changes or failures take effect.
					const after = livePictureStatus(slug, key);
					if (after !== "ok") return { kind: after };
					return found === null ? { kind: "miss" } : { kind: "hit", bytes: found.bytes, etag: found.etag };
				} catch (error) {
					if (error instanceof StoreFailure) return { kind: "failed" };
					throw error;
				}
			},
			changes: async ({ action, items }) =>
				await inOrder(async () => {
					const { list: now, bySlug } = snapshot.value;
					if (now.kind !== "read") {
						return {
							outcomes: items.map((): ChangeOutcome => ({ kind: "refused", code: "STORE_ERROR" })),
							nth: 0,
						};
					}
					const outcomes: ChangeOutcome[] = new Array(items.length);
					const present: { readonly index: number; readonly item: ChangeTarget }[] = [];
					for (const [index, item] of items.entries()) {
						if (bySlug.has(item.slug)) present.push({ index, item });
						else outcomes[index] = { kind: "refused", code: "NOT_FOUND" };
					}
					if (present.length === 0) return { outcomes, nth: now.nth };
					const began = Date.now();
					let done: Awaited<ReturnType<typeof changeStoreBatch>>;
					try {
						done = await changeStoreBatch(
							program(),
							action,
							present.map(({ item }) => item),
						);
					} catch (error) {
						const failure = failureOf(error);
						// Pre-write setup errors definitely changed nothing on the store.
						if (failure.why === "config" || failure.why === "no-program" || failure.why === "no-servr") {
							const code =
								failure.why === "no-servr"
									? "NO_SERVR"
									: failure.why === "config"
										? "CONFIG_ERROR"
										: "NO_PROGRAM";
							for (const { index } of present) outcomes[index] = { kind: "refused", code };
							return { outcomes, nth: now.nth };
						}
						// Unknown outcome (lost reply): force a full read in the same queue before refusing.
						await readNow();
						throw refusal(failure);
					}
					for (const [at, { index }] of present.entries()) {
						outcomes[index] = done.outcomes[at] ?? { kind: "refused", code: "STORE_ERROR" };
					}
					let nth = now.nth;
					if (done.list !== undefined) {
						nth = show(done.list, began);
					} else if (action === "seen") {
						const marked = present
							.filter((_, at) => done.outcomes[at]?.kind === "done")
							.map(({ item }) => item.slug);
						dropUnopened(marked);
					}
					return { outcomes, nth };
				}),
		};
	});
	host.serve(Sessions, (_params, own) => readSessions(own));

	host.serve(
		StoredPages,
		(_params, principal, _admitted, own) => {
			const store = own.get(Store, WHILE_HELD);
			const signIns = own.get(SignIns, {});
			return {
				summary: store.summary,
				refresh: (ctx) => store.refresh(ctx),
				sync: (when, ctx) => store.sync(when, ctx),
				entries: (query, ctx) => store.entries(query, ctx),
				pictures: async ({ items, fresh }, ctx) => {
					const found = await store.entries(
						{ slugs: items.map((i) => i.slug), newOnly: false, expectedNth: null, expectedMarksNth: null },
						ctx,
					);
					if (found.kind !== "ok") return items.map(() => null);
					const bySlug = new Map(found.items.map((page) => [page.slug, page]));
					const caller = callerOf(ctx, principal);
					return await Promise.all(
						items.map(({ slug, key }) => {
							const page = bySlug.get(slug);
							return page !== undefined && !page.archived && page.thumbnail === key
								? thumbTokens.urlFor(caller, signIns, slug, key, fresh === true, ctx)
								: null;
						}),
					);
				},
				open: async ({ slug, version }, ctx) => {
					const { type, text, mark } = await store.openContent({ slug, version }, ctx);
					const frame = { kind: "frame", html: text } as const;
					const opened: Opened =
						type === "markdown"
							? { kind: "markdown", text }
							: { kind: "html", url: await urlOf(frame, copies, signIns, callerOf(ctx, principal), ctx) };
					// Queue the background mark only after the viewer's URL was created.
					if (mark !== null) await store.markOpened(mark, ctx);
					return opened;
				},
				download: async ({ slug, version }, ctx) => {
					const { name, text } = await store.fileContent({ slug, version }, ctx);
					return {
						url: await urlOf(
							{ kind: "file", name: name || slug, text },
							copies,
							signIns,
							callerOf(ctx, principal),
							ctx,
						),
					};
				},
				changes: (batch, ctx) => store.changes(batch, ctx),
			};
		},
		{ admit: admitOwner },
	);
	host.serve(
		StoredList,
		(query, _principal, _admitted, own) => {
			const store = own.get(Store, WHILE_HELD);
			const view =
				query.list === "live" && query.newOnly
					? own.derive([store.list, store.archiveNth, store.unopened], ([list, arch, slugs]) =>
							pagedOf(list, arch, query, slugs),
						)
					: own.derive([store.list, store.archiveNth], ([list, arch]) => pagedOf(list, arch, query, null));
			return { view };
		},
		{ admit: admitOwner },
	);
	host.serve(
		StoredPageEntry,
		({ slug }, _principal, _admitted, own) => {
			const store = own.get(Store, WHILE_HELD);
			const entry = own.derive([store.list], ([list]): EntryState => {
				if (list.kind !== "read") return list;
				return {
					kind: "read",
					nth: list.nth,
					page: pagesBySlug.get(list.pages)?.get(slug) ?? null,
					failure: list.failure,
				};
			});
			return { entry };
		},
		{ admit: admitOwner },
	);
	host.serve(
		UnopenedPages,
		(_params, _principal, _admitted, own) => {
			const store = own.get(Store, WHILE_HELD);
			return { slugs: store.unopened, failed: store.failed, arrivals: store.arrivals };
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

/** Calling browser's principal (its own sign-in), falling back to the object's principal in direct tests. */
function callerOf(ctx: Ctx<PiRoamPrincipal>, fallback: PiRoamPrincipal): PiRoamPrincipal {
	return ctx.principal ?? fallback;
}

function summaryOf(list: PageList, archiveNth: number): PageSummary {
	if (list.kind !== "read") return list;
	return {
		kind: "read",
		nth: list.nth,
		archiveNth,
		retention: list.retention,
		counts: countsOf(list),
		failure: list.failure,
	};
}

function pagedOf(list: PageList, archiveNth: number, query: ListQuery, unopened: readonly string[] | null): PagedList {
	if (list.kind !== "read") return list;
	return {
		kind: "read",
		nth: list.nth,
		archiveNth,
		failure: list.failure,
		page: listPageData(list, list.nth, archiveNth, query, unopened),
	};
}

/** The readable page `slug` at `version` of `snapshot`; a refusal when gone, changed or not HTML/Markdown. */
function readablePage(
	{ list, bySlug }: { readonly list: PageList; readonly bySlug: ReadonlyMap<string, StoredPage> },
	slug: string,
	version: string,
): { readonly page: StoredPage; readonly type: "html" | "markdown" } {
	const page = list.kind === "read" ? bySlug.get(slug) : undefined;
	if (page === undefined) throw refusal({ why: "gone", detail: "" });
	if (page.version !== version) throw refusal({ why: "changed", detail: "" });
	if (page.type === "Other") throw refusal({ why: "unreadable", detail: "" });
	return { page, type: page.type === "HTML" ? "html" : "markdown" };
}

/** Runs what it is given one after the other, so the list of an older program never takes the place of a newer one. */
function oneAfterTheOther(): <T>(work: () => Promise<T>) => Promise<T> {
	let last: Promise<unknown> = Promise.resolve();
	return (work) => {
		const next = last.then(work, work);
		last = next;
		return next;
	};
}

/** The most pictures that are kept, four pages of servr's list. servr's pictures have 256 KiB at most, most about 70. */
const PICTURES_KEPT = 60;

/** Coalescing window for concurrent HTTP thumbnail misses so a cold load runs one store/SSH call instead of many. */
const PICTURES_BATCH_MS = 10;

type CachedPicture = { readonly bytes: Uint8Array; readonly etag: string };
type QueuedPicture = {
	readonly slug: string;
	readonly key: string;
	readonly id: string;
	readonly pending: PromiseWithResolvers<CachedPicture | null>;
};

/** Binary thumbnails + ETag by `(slug, key)`, owned by `Store`, with in-flight dedup and coalesced store batching. */
export class Pictures {
	readonly #fetch: (batch: readonly { readonly slug: string; readonly key: string }[]) => Promise<(string | null)[]>;
	readonly #kept = new Map<string, CachedPicture>();
	readonly #inFlight = new Map<string, Promise<CachedPicture | null>>();
	readonly #queued: QueuedPicture[] = [];
	#flushTimer: ReturnType<typeof setTimeout> | undefined;
	#disposed = false;

	constructor(
		fetch: (batch: readonly { readonly slug: string; readonly key: string }[]) => Promise<(string | null)[]>,
	) {
		this.#fetch = fetch;
	}

	/** One thumbnail by `(slug, key)`: hits LRU, joins an in-flight read, or coalesces with concurrent misses. */
	get(slug: string, key: string): Promise<CachedPicture | null> {
		const id = `${slug}\0${key}`;
		const kept = this.#kept.get(id);
		if (kept !== undefined) {
			this.#keep(id, kept);
			return Promise.resolve(kept);
		}
		const running = this.#inFlight.get(id);
		if (running !== undefined) return running;
		if (this.#disposed) return Promise.resolve(null);
		const pending = Promise.withResolvers<CachedPicture | null>();
		this.#inFlight.set(id, pending.promise);
		this.#queued.push({ slug, key, id, pending });
		if (this.#queued.length >= PICTURES_MAX) {
			this.#flush();
		} else if (this.#flushTimer === undefined) {
			this.#flushTimer = setTimeout(() => this.#flush(), PICTURES_BATCH_MS);
			this.#flushTimer.unref();
		}
		return pending.promise;
	}

	/** Clears any pending batch timer and cache when `Store` ends so nothing lingers across plugin reloads. */
	dispose(): void {
		this.#disposed = true;
		if (this.#flushTimer !== undefined) {
			clearTimeout(this.#flushTimer);
			this.#flushTimer = undefined;
		}
		for (const entry of this.#queued.splice(0)) {
			this.#inFlight.delete(entry.id);
			entry.pending.resolve(null);
		}
		this.#kept.clear();
	}

	#flush(): void {
		if (this.#flushTimer !== undefined) {
			clearTimeout(this.#flushTimer);
			this.#flushTimer = undefined;
		}
		if (this.#queued.length === 0) return;
		const batch = this.#queued.splice(0, PICTURES_MAX);
		if (this.#queued.length > 0) queueMicrotask(() => this.#flush());
		void this.#fetch(batch.map(({ slug, key }) => ({ slug, key }))).then(
			(fetched) => {
				for (const [at, entry] of batch.entries()) {
					const b64 = fetched[at] ?? null;
					let cached: CachedPicture | null = null;
					if (b64 !== null) {
						const raw = Buffer.from(b64, "base64");
						const bytes = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
						const etag = `"${createHash("sha256").update(bytes).digest("hex")}"`;
						cached = { bytes, etag };
						if (!this.#disposed) this.#keep(entry.id, cached);
					}
					this.#inFlight.delete(entry.id);
					entry.pending.resolve(cached);
				}
			},
			(error) => {
				for (const entry of batch) {
					this.#inFlight.delete(entry.id);
					entry.pending.reject(error);
				}
			},
		);
	}

	#keep(key: string, picture: CachedPicture): void {
		this.#kept.delete(key);
		this.#kept.set(key, picture);
		for (const oldest of this.#kept.keys()) {
			if (this.#kept.size <= PICTURES_KEPT) break;
			this.#kept.delete(oldest);
		}
	}
}

/** The most reads of pages' contents at a time: each can be an ssh call, and `sshd` refuses too many. */
const CONTENTS_MAX = 4;

/** Bounded LRU cache of page content on `Store` (released with `WHILE_HELD`): makes "Open again" and Download instant. */
const CONTENTS_KEPT = 8;
const CONTENTS_BYTES_MAX = 16 * 1024 * 1024;

type CachedContent = { readonly text: string; readonly bytes: number };
type RunningContent = { readonly promise: Promise<CachedContent>; readonly limit: number };

/** Version-keyed page content cache with in-flight deduplication and `CONTENTS_MAX` concurrency control. */
class Contents {
	readonly #kept = new Map<string, CachedContent>();
	readonly #running = new Map<string, RunningContent>();
	#bytes = 0;
	#active = 0;
	#waiting: PromiseWithResolvers<void> | undefined;

	get(slug: string, version: string): CachedContent | undefined {
		const id = `${slug}\0${version}`;
		const hit = this.#kept.get(id);
		if (hit === undefined) return undefined;
		this.#kept.delete(id);
		this.#kept.set(id, hit);
		return hit;
	}

	async load(slug: string, version: string, limit: number, read: () => Promise<string>): Promise<CachedContent> {
		const id = `${slug}\0${version}`;
		const shareable = (): Promise<CachedContent> | undefined => {
			const current = this.#running.get(id);
			return current !== undefined && current.limit >= limit ? current.promise : undefined;
		};
		const immediate = shareable();
		if (immediate !== undefined) return immediate;
		while (this.#active >= CONTENTS_MAX) {
			const joined = shareable();
			if (joined !== undefined) return joined;
			this.#waiting?.reject(new StoreFailure("busy"));
			this.#waiting = Promise.withResolvers<void>();
			await this.#waiting.promise;
		}
		const afterWait = shareable();
		if (afterWait !== undefined) return afterWait;
		this.#active++;
		const entry: RunningContent = {
			limit,
			promise: read()
				.then((text) => {
					const cached: CachedContent = { text, bytes: Buffer.byteLength(text, "utf8") };
					this.#keep(id, cached);
					return cached;
				})
				.finally(() => {
					this.#active--;
					if (this.#running.get(id) === entry) this.#running.delete(id);
					const waiter = this.#waiting;
					this.#waiting = undefined;
					waiter?.resolve();
				}),
		};
		const existing = this.#running.get(id);
		if (existing === undefined || existing.limit < entry.limit) this.#running.set(id, entry);
		return entry.promise;
	}

	#drop(id: string): void {
		const old = this.#kept.get(id);
		if (old === undefined) return;
		this.#bytes -= old.bytes;
		this.#kept.delete(id);
	}

	#keep(id: string, cached: CachedContent): void {
		this.#drop(id);
		if (cached.bytes > CONTENTS_BYTES_MAX) return;
		this.#kept.set(id, cached);
		this.#bytes += cached.bytes;
		for (const oldest of this.#kept.keys()) {
			if (this.#kept.size <= CONTENTS_KEPT && this.#bytes <= CONTENTS_BYTES_MAX) break;
			this.#drop(oldest);
		}
	}
}

/** How often a list is read again while it is held. Each read can be an ssh call. */
const AGAIN_MS = 60_000;

/** The waiting sessions: read when `own` starts, then every `AGAIN_MS` and on `refresh`, one read at a time. */
function readSessions(own: Self<PiRoamPrincipal>) {
	const list = own.writable<SessionList>({ kind: "reading" });
	const readNow = async () => {
		try {
			const sessions = await waitingSessions();
			list.set({ kind: "read", at: Date.now() as EpochMs, failure: null, sessions });
		} catch (error) {
			const failure = failureOf(error);
			const now = list.value;
			list.set(now.kind === "read" ? { ...now, failure } : { kind: "failed", failure });
		}
	};
	let reading: Promise<void> | undefined;
	const refresh = async () => {
		reading ??= readNow().finally(() => {
			reading = undefined;
		});
		await reading;
		return null;
	};
	own.onLive(async (ctx) => {
		for (;;) {
			await refresh();
			await sleep(AGAIN_MS, ctx);
		}
	});
	return { list: own.derive([list], ([now]) => now), refresh };
}

/** Reports why a background call failed, unless the server ended meanwhile. */
function unlessReleased(error: unknown, what = "artifacts: a page was not marked as opened"): void {
	if (!(isChordError(error) && error.code === "released")) reportError(what, error, BACKGROUND_CONTEXT);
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
