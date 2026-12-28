// The server side: the stored pages and the waiting Walkr sessions, read while an owner's page shows them, and the routes
// of the sandboxed frame and of a saved file. `Store` and `Sessions` read once for all owners' pages.

import {
	arr,
	awaitWithContext,
	BACKGROUND_CONTEXT,
	bool,
	defineFacet,
	type EpochMs,
	type FacetHost,
	invalid,
	isChordError,
	method,
	nullable,
	obj,
	oneOf,
	type PiRoamPrincipal,
	reportError,
	type Self,
	sleep,
	str,
} from "@earendil-works/pi-roam/v1";
import { admitOwner, ConfigFiles, configFile } from "@earendil-works/pi-roam/v1/server";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { ArrivalTracker } from "./arrival-tracker.ts";
import {
	changeStoreBatch,
	contentOf,
	MARKDOWN_MAX,
	markOpened,
	PAGE_MAX,
	picturesOf,
	type StoreList,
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
	type Failure,
	NO_ARRIVALS,
	type Opened,
	PageList,
	PictureRequest,
	RefreshResult,
	SessionList,
	type StoredPage,
	StoredPages,
	SyncWhen,
	sameSlugs,
	sameStoredPage,
	UnopenedPages,
	WalkrSessions,
} from "./own.ts";
import { Copies, servePages, urlOf } from "./page-route.ts";
import { artifactsPlugin } from "./plugin.ts";
import { StoreFailure } from "./run.ts";

/**
 * The one value of the readers' parameter. It names nothing: Chord keeps a `local` without parameters as long as the
 * server runs, and one with parameters ends with its last holder. So no store is read while no page of an owner is open.
 */
const WHILE_HELD = { reads: "while-held" } as const;
const WhileHeld = { reads: oneOf(WHILE_HELD.reads) };

/** Freshness gates owned by `Store`: 2 s on opening the list (as servr's `STATE_SECONDS`), 15 s on periodic polls. */
const OPEN_FRESH_MS = 2_000;
const POLL_FRESH_MS = 15_000;

/**
 * The store as its last program left it. The link in the title bar holds it for its count, so the list is there at once
 * when the page opens.
 */
const Store = artifactsPlugin.local("store", {
	version: 2,
	params: WhileHeld,
	members: {
		list: PageList,
		/** The slugs of the pages that the owner has not opened yet; `null`: servr keeps no marks, or nothing was read. */
		unopened: nullable(arr(str())),
		failed: bool(),
		arrivals: Arrivals,
		refresh: method(undefined, RefreshResult),
		sync: method(SyncWhen),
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
		pictures: method(arr(PictureRequest), arr(nullable(str()))),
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
	servePages(host, copies);
	self.contribute(ConfigFiles, [ArtifactsFile]);

	host.serve(Store, (_params, own) => {
		const settings = own.follow(configFile(own, ArtifactsFile).attach);
		const program = () => programOf(settings.value);
		const list = own.writable<PageList>({ kind: "reading" });
		const unopened = own.writable<string[] | null>(null);
		const arrivals = own.writable<Arrivals>(NO_ARRIVALS);
		const tracker = new ArrivalTracker();
		const inOrder = oneAfterTheOther();
		let lastFreshAt = 0;
		let lastTryAt = 0;

		/** Sets `unopened` only when the slug list actually changed. */
		const setUnopened = (next: string[] | null): void => {
			if (!sameSlugs(unopened.value, next)) unopened.set(next);
		};

		/** Removes confirmed-seen slugs from `unopened` without touching `list` (zero pages broadcast). */
		const dropUnopened = (slugs: readonly string[]): void => {
			const before = unopened.value;
			if (before === null || slugs.length === 0) return;
			const dropped = new Set(slugs);
			const after = before.filter((slug) => !dropped.has(slug));
			if (after.length !== before.length) unopened.set(after);
		};

		/** Shows `next`, updating `list` and `unopened` independently; `nth` starts at `Date.now()` across restarts. */
		const show = ({ retention, pages, unopened: slugs }: StoreList, began: number): number => {
			lastFreshAt = began;
			lastTryAt = began;
			const now = list.value;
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
			list.set({ kind: "read", nth: next, retention, pages, failure: null });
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
				const now = list.value;
				list.set(now.kind === "read" ? { ...now, failure } : { kind: "failed", failure });
			}
		};
		let reading: Promise<void> | undefined;
		const refresh = async (): Promise<RefreshResult> => {
			reading ??= inOrder(readNow).finally(() => {
				reading = undefined;
			});
			await reading;
			const now = list.value;
			const ok = now.kind === "read" && now.failure === null;
			return { ok, nth: now.kind === "read" ? now.nth : 0, unopened: ok ? unopened.value : null };
		};
		const sync = async (when: SyncWhen) => {
			const now = list.value;
			if (when === "poll") {
				if (lastTryAt !== 0 && Date.now() - lastTryAt < POLL_FRESH_MS) return null;
			} else if (now.kind === "read" && now.failure === null && Date.now() - lastFreshAt < OPEN_FRESH_MS) {
				return null;
			}
			await refresh();
			return null;
		};
		own.onLive(async (ctx) => {
			// Chord restarts `onLive` after an unexpected error: end `lifecycle` only with the owner's context.
			if (ctx.abortSignal?.aborted) lifecycle.abort();
			else ctx.abortSignal?.addEventListener("abort", stopLifecycle, { once: true });
			try {
				for (;;) {
					const age = Date.now() - lastFreshAt;
					if (lastFreshAt === 0 || age >= AGAIN_MS) {
						await refresh();
						await sleep(AGAIN_MS, ctx);
					} else {
						await sleep(AGAIN_MS - age, ctx);
					}
				}
			} finally {
				if (ctx.abortSignal?.aborted) lifecycle.abort();
			}
		});
		const pictures = new Pictures(program);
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
							void refresh().catch((err) => unlessReleased(err, "artifacts: list refresh failed"));
						refuse(error);
					}),
				ctx,
			);
		};
		return {
			list: own.derive([list], ([now]) => now),
			// None after a failed read: an old number would look like the one of now.
			unopened: own.derive([list, unopened], ([now, slugs]) =>
				now.kind === "read" && now.failure === null ? slugs : null,
			),
			failed: own.derive([list], ([now]) => now.kind === "failed" || (now.kind === "read" && now.failure !== null)),
			arrivals: own.derive([arrivals], ([latest]) => latest),
			refresh,
			sync,
			openContent: async ({ slug, version }, ctx) => {
				const { page, type } = readablePage(list.value, slug, version);
				const limit = type === "html" ? PAGE_MAX : MARKDOWN_MAX;
				const loaded = await readContent(slug, page.version, limit, ctx);
				if (loaded.bytes > limit) throw refusal({ why: "too-large", detail: "" });
				const mark =
					!page.archived && unopened.value?.includes(slug) === true
						? { slug, version: page.version, moveId: page.moveId }
						: null;
				return { type, name: page.file, text: loaded.text, mark };
			},
			markOpened: async (target) => {
				markInBackground(target);
				return null;
			},
			fileContent: async ({ slug, version }, ctx) => {
				const { page, type } = readablePage(list.value, slug, version);
				const loaded = await readContent(slug, page.version, PAGE_MAX, ctx);
				return { type, name: page.file, text: loaded.text };
			},
			pictures: async (requests, ctx) => {
				const now = list.value;
				const bySlug = now.kind === "read" ? new Map(now.pages.map((page) => [page.slug, page])) : undefined;
				const keys = requests.map(({ slug, key }) => {
					const page = bySlug?.get(slug);
					return { slug, key: page !== undefined && page.thumbnail === key ? page.thumbnail : null };
				});
				return await awaitWithContext(pictures.of(keys).catch(refuse), ctx);
			},
			changes: async ({ action, items }) =>
				await inOrder(async () => {
					const now = list.value;
					if (now.kind !== "read") {
						return {
							outcomes: items.map((): ChangeOutcome => ({ kind: "refused", code: "STORE_ERROR" })),
							nth: 0,
						};
					}
					const presentSlugs = new Set(now.pages.map((page) => page.slug));
					const outcomes: ChangeOutcome[] = new Array(items.length);
					const present: { readonly index: number; readonly item: ChangeTarget }[] = [];
					for (const [index, item] of items.entries()) {
						if (presentSlugs.has(item.slug)) present.push({ index, item });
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
				list: store.list,
				refresh: (ctx) => store.refresh(ctx),
				sync: (when, ctx) => store.sync(when, ctx),
				open: async ({ slug, version, scripts }, ctx) => {
					const { type, text, mark } = await store.openContent({ slug, version }, ctx);
					const frame = { kind: "frame", html: text, scripts } as const;
					const opened: Opened =
						type === "markdown"
							? { kind: "markdown", text }
							: { kind: "html", url: await urlOf(frame, copies, signIns, principal, ctx) };
					// Queue the background mark only after the viewer's URL was created.
					if (mark !== null) await store.markOpened(mark, ctx);
					return opened;
				},
				download: async ({ slug, version }, ctx) => {
					const { name, text } = await store.fileContent({ slug, version }, ctx);
					return { url: await urlOf({ kind: "file", name: name || slug, text }, copies, signIns, principal, ctx) };
				},
				changes: (batch, ctx) => store.changes(batch, ctx),
				pictures: (requests, ctx) => store.pictures(requests, ctx),
			};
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

/** The readable page `slug` at `version` of `list`; a refusal when gone, changed or not HTML/Markdown. */
function readablePage(
	list: PageList,
	slug: string,
	version: string,
): { readonly page: StoredPage; readonly type: "html" | "markdown" } {
	const page = list.kind === "read" ? list.pages.find((each) => each.slug === slug) : undefined;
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

/** Pictures by `(slug, key)`, owned by `Store` (released with `WHILE_HELD`), with in-flight deduplication. */
class Pictures {
	readonly #program: () => string | undefined;
	/** In base64, the one that was asked for last at the end. */
	readonly #kept = new Map<string, string>();
	readonly #inFlight = new Map<string, Promise<string | null>>();

	constructor(program: () => string | undefined) {
		this.#program = program;
	}

	/** The pictures of `pages`, in their order: uncached and not-in-flight ones come from the store with one program. */
	async of(pages: readonly { readonly slug: string; readonly key: string | null }[]): Promise<(string | null)[]> {
		const idOf = (slug: string, key: string) => `${slug}\0${key}`;
		const missing: { readonly slug: string; readonly key: string; readonly id: string }[] = [];
		const resolvers = new Map<string, PromiseWithResolvers<string | null>>();
		const promises = new Map<string, Promise<string | null>>();

		for (const { slug, key } of pages) {
			if (key === null) continue;
			const id = idOf(slug, key);
			if (promises.has(id)) continue;
			const kept = this.#kept.get(id);
			if (kept !== undefined) {
				this.#keep(id, kept);
				promises.set(id, Promise.resolve(kept));
				continue;
			}
			const running = this.#inFlight.get(id);
			if (running !== undefined) {
				promises.set(id, running);
				continue;
			}
			const pending = Promise.withResolvers<string | null>();
			this.#inFlight.set(id, pending.promise);
			resolvers.set(id, pending);
			promises.set(id, pending.promise);
			missing.push({ slug, key, id });
		}

		if (missing.length > 0) {
			const batch = picturesOf(this.#program(), missing).then(
				(fetched) => {
					for (const [at, entry] of missing.entries()) {
						const picture = fetched[at] ?? null;
						if (picture !== null) this.#keep(entry.id, picture);
						this.#inFlight.delete(entry.id);
						resolvers.get(entry.id)?.resolve(picture);
					}
				},
				(error) => {
					for (const entry of missing) {
						this.#inFlight.delete(entry.id);
						resolvers.get(entry.id)?.reject(error);
					}
				},
			);
			await batch;
		}

		return await Promise.all(
			pages.map(({ slug, key }) => (key === null ? Promise.resolve(null) : (promises.get(idOf(slug, key)) ?? null))),
		);
	}

	#keep(key: string, picture: string): void {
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

/** Bounded LRU cache of page content on `Store` (released with `WHILE_HELD`): makes "Run its scripts" and Download instant. */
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
