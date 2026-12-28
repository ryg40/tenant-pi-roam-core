// Answers what servr's page asks, from what the Pi's page holds and with the calls of the plugin.

import {
	CHANGES_MAX,
	type ChangeAction,
	type Changes,
	type ChangesResult,
	PICTURES_MAX,
	type PictureRequest,
	type RefreshResult,
	SLUG_PATTERN,
	type StoredPage,
	type SyncWhen,
	sameSlugs,
	sameStoredPage,
} from "./own.ts";
import { leaveList } from "./result-state.ts";
import { countsOf, listPage, listState, type ReadList } from "./servr-page.ts";
import type { Answer, ListPage, ResultSlot, Source } from "./servr-ui/artifactr-ui.d.ts";

/** What the Pi's page does for it. A call that fails answers with the words for the reader. */
export type Calls = {
	readonly changes: (batch: Changes) => Promise<ChangesCalled>;
	readonly pictures: (requests: readonly PictureRequest[]) => Promise<Called<readonly (string | null)[]>>;
	readonly download: (slug: string, version: string) => Promise<Called<{ readonly url: string }>>;
	readonly refresh: () => Promise<Called<RefreshResult>>;
	readonly sync: (when: SyncWhen) => void;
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

/** The longest wait for a list or marks update after a write or refresh that the store confirmed. */
const LIST_MS = 3_000;

/** The source of servr's page over the newest list. */
export class Desk implements Source {
	readonly #calls: () => Calls;
	readonly #waiting = new Set<{ readonly ready: () => boolean; readonly there: () => void }>();
	readonly result: ResultSlot;
	#list: ReadList;
	#unopened: readonly string[] | null;
	/** Local monotonic sequences: `#archiveSeq` moves only when retention or an archived row changes. */
	#seq = 1;
	#archiveSeq = 1;
	#writing = 0;
	#disposed = false;

	/** `calls` gives those of the last drawing. */
	constructor(calls: () => Calls, list: ReadList, unopened: readonly string[] | null, result: ResultSlot) {
		this.#calls = calls;
		this.#list = list;
		this.#unopened = unopened;
		this.result = result;
	}

	/** Ends any pending waiters on unmount and drops pure successes / Retry checks while keeping open failures. */
	dispose(): void {
		this.#disposed = true;
		for (const wait of this.#waiting) wait.there();
		this.result.set(leaveList);
	}

	/**
	 * Takes the list and the marks of a new drawing. Suppresses `listChanged` while a write of this page is in flight so
	 * `live.poll()` never races ahead of `send()` unchecking succeeded items.
	 */
	show(
		list: ReadList,
		unopened: readonly string[] | null,
	): { readonly listChanged: boolean; readonly marksChanged: boolean } {
		const listChanged = list !== this.#list;
		const marksChanged = unopened !== this.#unopened;
		if (listChanged) {
			if (!sameArchive(this.#list, list)) this.#archiveSeq++;
			this.#list = list;
			this.#seq++;
		}
		this.#unopened = unopened;
		for (const wait of this.#waiting) if (wait.ready()) wait.there();
		return { listChanged: listChanged && this.#writing === 0, marksChanged };
	}

	list(archived: boolean, query: string): Answer<ListPage> {
		return { ok: true, value: listPage(this.#list, this.#seq, this.#archiveSeq, archived, query, this.#unopened) };
	}

	state() {
		const { live, archived } = countsOf(this.#list);
		return { ok: true, value: { ...listState(this.#seq, this.#archiveSeq), count: live + archived } } as const;
	}

	/** Asks the server's single freshness gate to read when the list is visible and old enough for `when`. */
	sync(when: SyncWhen): void {
		if (this.#calls().shows()) this.#calls().sync(when);
	}

	/** Forces a fresh store read and waits for both the updated list and unopened marks before returning `true`. */
	async refresh(): Promise<boolean> {
		const called = await this.#calls().refresh();
		if (called.kind === "failed" || !called.value.ok) return false;
		const { nth, unopened } = called.value;
		const ready = () => this.#list.failure === null && this.#list.nth >= nth && sameSlugs(this.#unopened, unopened);
		await this.#until(ready);
		return ready();
	}

	unopened() {
		return this.#unopened;
	}

	page(slug: string): StoredPage | undefined {
		return this.#list.pages.find((entry) => entry.slug === slug);
	}

	async changes(
		action: ChangeAction,
		pages: readonly StoredPage[],
	): Promise<readonly Answer<{ readonly slug: string; readonly moveId?: string }>[]> {
		this.#writing++;
		try {
			const before = this.#list;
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
				if ((action !== "seen" && anyDone) || nth !== before.nth) waitNth = nth;
			}
			if (waitNth !== undefined) {
				const target = waitNth;
				await this.#until(() => this.#list.nth >= target);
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

	async pictures(pages: readonly StoredPage[]): Promise<readonly (string | null)[]> {
		// Legacy slugs starting with `-` are refused by `Slug` on the wire: skip them so the rest of the page still loads.
		const valid: { readonly index: number; readonly slug: string; readonly key: string }[] = [];
		for (const [index, { slug, thumbnail }] of pages.entries()) {
			if (thumbnail !== null && SLUG_PATTERN.test(slug)) valid.push({ index, slug, key: thumbnail });
		}
		const out: (string | null)[] = pages.map(() => null);
		for (let start = 0; start < valid.length; start += PICTURES_MAX) {
			const chunk = valid.slice(start, start + PICTURES_MAX);
			const called = await this.#calls().pictures(chunk.map(({ slug, key }) => ({ slug, key })));
			if (called.kind === "failed") continue;
			for (const [at, { index }] of chunk.entries()) {
				const picture = called.value[at] ?? null;
				out[index] = picture === null ? null : `data:image/jpeg;base64,${picture}`;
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

/** Whether `a` and `b` have the same retention and identical archived rows in order, without allocating. */
function sameArchive(a: ReadList, b: ReadList): boolean {
	if (a.retention !== b.retention) return false;
	let i = 0;
	let j = 0;
	for (;;) {
		while (i < a.pages.length && !a.pages[i]!.archived) i++;
		while (j < b.pages.length && !b.pages[j]!.archived) j++;
		if (i === a.pages.length || j === b.pages.length) return i === a.pages.length && j === b.pages.length;
		if (!sameStoredPage(a.pages[i]!, b.pages[j]!)) return false;
		i++;
		j++;
	}
}
