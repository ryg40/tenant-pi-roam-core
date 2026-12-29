// Answers what servr's page asks, from the held `StoredList` view and the calls of `StoredPages`.

import type { Hold } from "@earendil-works/pi-roam/v1/web";
import {
	CHANGES_MAX,
	type ChangeAction,
	type Changes,
	type ChangesResult,
	ENTRIES_MAX,
	type EntriesQuery,
	type EntriesResult,
	type ListPageData,
	type ListQuery,
	type PageSummary,
	PICTURES_MAX,
	type PictureAddress,
	type PicturesQuery,
	type RefreshResult,
	SLUG_PATTERN,
	type StoredList,
	type StoredPage,
	type SyncWhen,
	sameListQuery,
	sameSlugs,
	THUMB_KEY_PATTERN,
} from "./own.ts";
import { type FreshStore, leaveList } from "./result-state.ts";
import { listState } from "./servr-page.ts";
import type { Answer, ListPage, ResultSlot, Source } from "./servr-ui/artifactr-ui.d.ts";

/** A store summary that was read at least once. */
export type ReadSummary = Extract<PageSummary, { readonly kind: "read" }>;

/** The single `StoredList` hold passed down from `ListShown`. */
export type ListHold = Hold<typeof StoredList, readonly ["view"]>;

/** What the Pi's page does for it. A call that fails answers with the words for the reader. */
export type Calls = {
	readonly parseQuery: (archived: boolean, query: string) => ListQuery | null;
	readonly select: (query: ListQuery) => void;
	readonly online: () => boolean;
	readonly changes: (batch: Changes) => Promise<ChangesCalled>;
	readonly entries: (query: EntriesQuery) => Promise<Called<EntriesResult>>;
	readonly pictures: (query: PicturesQuery) => Promise<Called<readonly (PictureAddress | null)[]>>;
	readonly download: (slug: string, version: string) => Promise<Called<{ readonly url: string }>>;
	readonly refresh: () => Promise<Called<RefreshResult>>;
	readonly sync: (when: SyncWhen) => Promise<Called<number>>;
	/** Whether the reader sees the page now: a panel can keep it while it is hidden. */
	readonly shows: () => boolean;
} & Pick<Source, "addressOf" | "listAddress" | "walkrAddress" | "kept" | "keep">;

type Called<Value> =
	| { readonly kind: "done"; readonly value: Value }
	| { readonly kind: "failed"; readonly error: string };

type ChangesCalled =
	| { readonly kind: "done"; readonly value: ChangesResult }
	| { readonly kind: "refused"; readonly code: string; readonly error: string }
	| { readonly kind: "failed"; readonly error: string };

/** The longest wait for a summary, view, or marks update after a write, refresh, or reconnect. */
const LIST_MS = 3_000;
const QUERY_MS = 12_000;

/** The source of servr's page over the single `StoredList` hold and `StoredPages` summary/methods. */
export class Desk implements Source {
	readonly #calls: () => Calls;
	readonly #waiting = new Set<{ readonly ready: () => boolean; readonly there: () => void }>();
	readonly result: ResultSlot;
	#summary: ReadSummary;
	#activeQuery: ListQuery;
	#listHold: ListHold;
	#unopened: readonly string[] | null;
	#pendingList: { readonly query: ListQuery; readonly resolve: (answer: Answer<ListPage>) => void } | undefined;
	#writing = 0;
	#disposed = false;

	/** `calls` gives those of the last drawing. */
	constructor(
		calls: () => Calls,
		summary: ReadSummary,
		activeQuery: ListQuery,
		listHold: ListHold,
		unopened: readonly string[] | null,
		result: ResultSlot,
	) {
		this.#calls = calls;
		this.#summary = summary;
		this.#activeQuery = activeQuery;
		this.#listHold = listHold;
		this.#unopened = unopened;
		this.result = result;
	}

	/** Ends any pending waiters on unmount and drops pure successes / Retry checks while keeping open failures. */
	dispose(): void {
		this.#disposed = true;
		this.#pendingList?.resolve({ ok: false, error: { kind: "network", message: "The list closed." } });
		for (const wait of this.#waiting) wait.there();
		this.result.set(leaveList);
	}

	/**
	 * Takes the summary, active `StoredList` query/hold, and marks of a new drawing. Suppresses list notifications while
	 * a write of this page is in flight so `live.poll()` never races ahead of `send()` unchecking succeeded items.
	 */
	show(
		summary: ReadSummary,
		activeQuery: ListQuery,
		listHold: ListHold,
		unopened: readonly string[] | null,
	): {
		readonly listChanged: boolean;
		readonly reloadView: boolean;
		readonly marksChanged: boolean;
		readonly recovered: boolean;
	} {
		const prevPage = readPageOf(this.#listHold);
		const nextPage = readPageOf(listHold);
		const sameQuery = sameListQuery(activeQuery, this.#activeQuery);
		const viewChanged = prevPage !== undefined && nextPage !== undefined && nextPage !== prevPage;
		const recovered = this.#summary.failure !== null && summary.failure === null;
		const summaryChanged =
			summary.nth !== this.#summary.nth ||
			summary.archiveNth !== this.#summary.archiveNth ||
			summary.retention !== this.#summary.retention ||
			summary.counts.live !== this.#summary.counts.live ||
			summary.counts.archived !== this.#summary.counts.archived;
		const marksChanged = unopened !== this.#unopened;

		this.#summary = summary;
		this.#activeQuery = activeQuery;
		this.#listHold = listHold;
		this.#unopened = unopened;

		if (this.#pendingList !== undefined && sameListQuery(this.#pendingList.query, activeQuery)) {
			const answer = this.#settledAnswer();
			if (answer !== undefined) this.#pendingList.resolve(answer);
		}
		for (const wait of this.#waiting) if (wait.ready()) wait.there();
		const reloadView = viewChanged && sameQuery && activeQuery.newOnly && !summaryChanged && this.#writing === 0;
		return {
			listChanged: (summaryChanged || (viewChanged && sameQuery)) && this.#writing === 0,
			reloadView,
			marksChanged,
			recovered,
		};
	}

	async list(archived: boolean, query: string): Promise<Answer<ListPage>> {
		const wanted = this.#calls().parseQuery(archived, query);
		if (wanted === null) return { ok: false, error: { kind: "status", message: "The filter is too long." } };
		if (sameListQuery(wanted, this.#activeQuery)) {
			const immediate = this.#settledAnswer();
			if (immediate !== undefined) return immediate;
		}
		if (!this.#calls().online()) return { ok: false, error: { kind: "network", message: "No connection to Pi." } };
		this.#pendingList?.resolve({ ok: false, error: { kind: "network", message: "superseded" } });
		return await new Promise<Answer<ListPage>>((resolve) => {
			const entry = {
				query: wanted,
				resolve: (answer: Answer<ListPage>) => {
					clearTimeout(timer);
					if (this.#pendingList === entry) this.#pendingList = undefined;
					resolve(answer);
				},
			};
			const timer = setTimeout(
				() => entry.resolve({ ok: false, error: { kind: "network", message: "The list timed out." } }),
				QUERY_MS,
			);
			this.#pendingList = entry;
			this.#calls().select(wanted);
		});
	}

	state() {
		const { live, archived } = this.#summary.counts;
		return {
			ok: true,
			value: { ...listState(this.#summary.nth, this.#summary.archiveNth), count: live + archived },
		} as const;
	}

	/** Asks the server's single freshness gate to check the store when visible. */
	sync(when: SyncWhen): void {
		if (this.#calls().shows()) void this.#calls().sync(when);
	}

	/** Forces a store read after reconnect, waits for summary and `StoredList` view to catch up, and reloads the UI. */
	async reconnect(onReload: () => void): Promise<void> {
		const synced = await this.#calls().sync("reconnect");
		if (this.#disposed) return;
		const target = synced.kind === "done" ? synced.value : 0;
		if (target > 0) {
			await this.#until(() => this.#summary.nth >= target && viewNthOf(this.#listHold) >= target);
		}
		if (!this.#disposed) onReload();
	}

	/** Resolves current rows for `slugs` against one page and marks revision in chunks of `ENTRIES_MAX` (no paging). */
	async targets(
		list: "live" | "archived",
		slugs: ReadonlySet<string>,
		newOnly: boolean,
	): Promise<Answer<Map<string, StoredPage>>> {
		const wantNew = list === "live" && newOnly;
		if (this.#disposed || !this.#calls().online() || this.#summary.failure !== null) {
			return { ok: false, error: { kind: "network", message: "The list could not be verified." } };
		}
		const startUnopened = this.#unopened;
		if (wantNew) {
			if (startUnopened === null) {
				return { ok: false, error: { kind: "network", message: "The new list could not be verified." } };
			}
			if (startUnopened.length === 0) return { ok: true, value: new Map() };
		}
		const valid = [...slugs].filter((slug) => SLUG_PATTERN.test(slug));
		if (valid.length !== slugs.size) {
			return { ok: false, error: { kind: "status", message: "The selection contains an invalid slug." } };
		}
		const found = new Map<string, StoredPage>();
		if (valid.length === 0) return { ok: true, value: found };
		const startNth = this.#summary.nth;
		const fetched = await this.#fetchEntries(valid, wantNew, startNth, null);
		if (!fetched.ok) return fetched;
		if (
			this.#disposed ||
			!this.#calls().online() ||
			this.#summary.failure !== null ||
			this.#summary.nth !== fetched.value.nth ||
			(wantNew && (this.#unopened === null || !sameSlugs(this.#unopened, startUnopened)))
		) {
			return { ok: false, error: { kind: "network", message: "The list changed while reading." } };
		}
		const wantArchived = list === "archived";
		for (const item of fetched.value.items) if (item.archived === wantArchived) found.set(item.slug, item);
		return { ok: true, value: found };
	}

	/** Forces a fresh store read and resolves only the selected outcome's retryable `slugs` at that exact revision. */
	async checkRetry(slugs: readonly string[]): Promise<FreshStore | null> {
		const refreshed = await this.#calls().refresh();
		if (this.#disposed || refreshed.kind === "failed" || !refreshed.value.ok) return null;
		const { nth, marksNth, unopened } = refreshed.value;
		const valid = [...new Set(slugs.filter((slug) => SLUG_PATTERN.test(slug)))];
		const bySlug = new Map<string, StoredPage>();
		if (valid.length > 0) {
			const fetched = await this.#fetchEntries(valid, false, nth, marksNth);
			if (this.#disposed || !fetched.ok) return null;
			for (const item of fetched.value.items) bySlug.set(item.slug, item);
		}
		const ready = () =>
			!this.#disposed &&
			this.#calls().online() &&
			this.#summary.failure === null &&
			this.#summary.nth === nth &&
			viewHealthyNthOf(this.#listHold) === nth &&
			sameSlugs(this.#unopened, unopened);
		const passed = () =>
			this.#summary.nth > nth ||
			viewNthOf(this.#listHold) > nth ||
			(this.#summary.nth === nth && this.#summary.failure !== null);
		await this.#until(() => ready() || passed());
		if (!ready()) return null;
		return { page: (slug) => bySlug.get(slug), unopened };
	}

	unopened() {
		return this.#unopened;
	}

	async changes(
		action: ChangeAction,
		pages: readonly StoredPage[],
	): Promise<readonly Answer<{ readonly slug: string; readonly moveId?: string }>[]> {
		this.#writing++;
		try {
			const beforeNth = this.#summary.nth;
			const answers: Answer<{ readonly slug: string; readonly moveId?: string }>[] = new Array(pages.length);
			// Refuse legacy `-`-prefixed slugs locally so one invalid slug never rejects valid neighbors in the batch.
			const valid: { readonly index: number; readonly page: StoredPage }[] = [];
			for (const [index, page] of pages.entries()) {
				if (SLUG_PATTERN.test(page.slug)) valid.push({ index, page });
				else
					answers[index] = { ok: false, error: { kind: "status", code: "INVALID_SLUG", message: "INVALID_SLUG" } };
			}
			let waitNth: number | undefined;
			const waitSeen: string[] = [];
			for (let start = 0; start < valid.length; start += CHANGES_MAX) {
				const chunk = valid.slice(start, start + CHANGES_MAX);
				const called = await this.#calls().changes({
					action,
					items: chunk.map(({ page: { slug, version, moveId } }) => ({ slug, version, moveId })),
				});
				if (called.kind === "refused") {
					for (const { index } of chunk) {
						answers[index] = { ok: false, error: { kind: "status", code: called.code, message: called.error } };
					}
					continue;
				}
				if (called.kind === "failed") {
					for (const { index } of chunk) {
						answers[index] = { ok: false, error: { kind: "network", message: called.error } };
					}
					continue;
				}
				const { outcomes, nth } = called.value;
				let anyDone = false;
				for (const [at, { index, page }] of chunk.entries()) {
					const outcome = outcomes[at];
					if (outcome === undefined) {
						answers[index] = { ok: false, error: { kind: "network", message: "missing outcome" } };
					} else if (outcome.kind === "refused") {
						answers[index] = { ok: false, error: { kind: "status", code: outcome.code, message: outcome.code } };
					} else {
						anyDone = true;
						if (action === "seen") waitSeen.push(page.slug);
						const { moveId } = outcome;
						answers[index] = {
							ok: true,
							value: { slug: page.slug, ...(moveId === undefined ? {} : { moveId }) },
						};
					}
				}
				if ((action !== "seen" && anyDone) || nth !== beforeNth) waitNth = nth;
			}
			if (waitNth !== undefined) {
				const target = waitNth;
				await this.#until(() => this.#summary.nth >= target && viewNthOf(this.#listHold) >= target);
			}
			if (waitSeen.length > 0 && this.#unopened !== null) {
				const marked = new Set(waitSeen);
				await this.#until(() => this.#unopened === null || !this.#unopened.some((slug) => marked.has(slug)));
			}
			return answers;
		} finally {
			this.#writing--;
		}
	}

	/** Asks the server for path-scoped signed thumbnail URLs for `pages` (`fresh: true` bypasses server token reuse). */
	async pictures(pages: readonly StoredPage[], fresh = false): Promise<readonly (PictureAddress | null)[]> {
		if (this.#disposed || this.#summary.failure !== null) return pages.map(() => null);
		const req: { readonly index: number; readonly slug: string; readonly key: string }[] = [];
		for (const [index, page] of pages.entries()) {
			if (page.thumbnail !== null && SLUG_PATTERN.test(page.slug) && THUMB_KEY_PATTERN.test(page.thumbnail)) {
				req.push({ index, slug: page.slug, key: page.thumbnail });
			}
		}
		const out: (PictureAddress | null)[] = pages.map(() => null);
		for (let start = 0; start < req.length; start += PICTURES_MAX) {
			const chunk = req.slice(start, start + PICTURES_MAX);
			const called = await this.#calls().pictures({
				items: chunk.map(({ slug, key }) => ({ slug, key })),
				...(fresh ? { fresh: true } : {}),
			});
			if (called.kind === "done") {
				for (const [at, entry] of chunk.entries()) out[entry.index] = called.value[at] ?? null;
			}
		}
		return out;
	}

	async download(slug: string, version: string) {
		const called = await this.#calls().download(slug, version);
		if (called.kind === "failed") return called.error;
		const link = document.createElement("a");
		link.href = called.value.url;
		// The answer names the file.
		link.download = "";
		link.click();
		return "";
	}

	addressOf(slug: string) {
		return this.#calls().addressOf(slug);
	}

	listAddress(archived: boolean) {
		return this.#calls().listAddress(archived);
	}

	walkrAddress() {
		return this.#calls().walkrAddress();
	}

	kept(archived: boolean) {
		return this.#calls().kept(archived);
	}

	keep(archived: boolean, query: string) {
		this.#calls().keep(archived, query);
	}

	#settledAnswer(): Answer<ListPage> | undefined {
		switch (this.#listHold.kind) {
			case "loading":
				return undefined;
			case "unavailable":
				return { ok: false, error: { kind: "status", message: "Not available." } };
			case "failed":
				return { ok: false, error: { kind: "network", message: this.#listHold.error } };
			case "ready": {
				const { view } = this.#listHold.held.data;
				if (view.kind === "reading") return undefined;
				if (view.kind === "failed") {
					return { ok: false, error: { kind: "network", message: view.failure.detail || view.failure.why } };
				}
				return view.nth < this.#summary.nth ? undefined : { ok: true, value: { ...view.page, next: null } };
			}
		}
	}

	async #fetchEntries(
		slugs: readonly string[],
		newOnly: boolean,
		pinnedNth: number | null,
		pinnedMarksNth: number | null,
	): Promise<Answer<{ readonly items: StoredPage[]; readonly nth: number; readonly marksNth: number }>> {
		const chunks: string[][] = [];
		for (let i = 0; i < slugs.length; i += ENTRIES_MAX) chunks.push(slugs.slice(i, i + ENTRIES_MAX));
		const ask = (chunk: string[], expectedNth: number | null, expectedMarksNth: number | null) =>
			this.#calls().entries({ slugs: chunk, newOnly, expectedNth, expectedMarksNth });
		const items: StoredPage[] = [];
		let snapshotNth = pinnedNth;
		let snapshotMarksNth = pinnedMarksNth;
		let restStart = 0;
		if (snapshotNth === null || snapshotMarksNth === null) {
			const first = await ask(chunks[0]!, snapshotNth, snapshotMarksNth);
			if (first.kind === "failed") return { ok: false, error: { kind: "network", message: first.error } };
			if (first.value.kind !== "ok")
				return { ok: false, error: { kind: "network", message: "The list changed while reading." } };
			snapshotNth = first.value.nth;
			snapshotMarksNth = first.value.marksNth;
			items.push(...first.value.items);
			restStart = 1;
		}
		for (const res of await Promise.all(
			chunks.slice(restStart).map((chunk) => ask(chunk, snapshotNth, snapshotMarksNth)),
		)) {
			if (res.kind === "failed") return { ok: false, error: { kind: "network", message: res.error } };
			if (res.value.kind !== "ok")
				return { ok: false, error: { kind: "network", message: "The list changed while reading." } };
			items.push(...res.value.items);
		}
		return { ok: true, value: { items, nth: snapshotNth, marksNth: snapshotMarksNth } };
	}

	/** Settles when `ready()` holds, the mount disposes, or after `LIST_MS`. */
	#until(ready: () => boolean): Promise<void> {
		if (this.#disposed || ready()) return Promise.resolve();
		return new Promise((resolve) => {
			const wait = { ready, there: () => done() };
			const late = setTimeout(() => done(), LIST_MS);
			const done = () => {
				clearTimeout(late);
				this.#waiting.delete(wait);
				resolve();
			};
			this.#waiting.add(wait);
		});
	}
}

const readPageOf = (hold: ListHold): ListPageData | undefined =>
	hold.kind === "ready" && hold.held.data.view.kind === "read" ? hold.held.data.view.page : undefined;

const viewNthOf = (hold: ListHold): number =>
	hold.kind === "ready" && hold.held.data.view.kind === "read" ? hold.held.data.view.nth : 0;

const viewHealthyNthOf = (hold: ListHold): number =>
	hold.kind === "ready" && hold.held.data.view.kind === "read" && hold.held.data.view.failure === null
		? hold.held.data.view.nth
		: 0;
