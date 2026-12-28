// Live snapshot refresh, generation, and lifetime control for on-demand Travelr fetches (repo cards, earlier sessions,
// and initiative path tree). Pure TypeScript with no framework imports so `tsc` checks it directly.

import type { TravelrInitiativeTree, TravelrRepoCard, TravelrSession, TravelrSummary } from "../../travelr-own.ts";
import type { Answer, ApiError, MaybePromise, Source } from "../travelr-ui.d.ts";

/** One page of earlier sessions added per "Load next 50" press. */
const PAGE_SIZE = 50;

const sessionId = (session: TravelrSession): string => `${session.sessionKey}\0${session.endedAt}`;

const liveSummary = (source: Source): TravelrSummary | null => {
	const answer = source.summary();
	return answer.ok ? answer.value : null;
};

/** Pairs each session with a collision-free Svelte key (`occurrence\0sessionKey\0endedAt`). */
export function sessionRowKeys(sessions: readonly TravelrSession[]): readonly string[] {
	const counts = new Map<string, number>();
	return sessions.map((session) => {
		const base = sessionId(session);
		const seen = counts.get(base) ?? 0;
		counts.set(base, seen + 1);
		return `${seen}\0${base}`;
	});
}

/** Matches servr's `LoadSlot<T>` shape in `+page.svelte` and `repos/+page.svelte`. */
export type LoadSlot<T> = { state: "loading" } | { state: "ok"; value: T } | { state: "error"; error: ApiError };

/** Snapshot of earlier-sessions UI state published to `routes/travelr/+page.svelte`. */
export type SessionsState = {
	readonly items: TravelrSession[];
	readonly cursor: string | null | undefined;
	readonly loading: boolean;
	readonly error: ApiError | null;
};

/** Manages open repository cards across snapshots, retries, and unmount for both overview and repositories pages. */
export function createRepoCards(source: Source, onChange: (cards: Record<string, LoadSlot<TravelrRepoCard>>) => void) {
	let alive = true;
	let cards: Record<string, LoadSlot<TravelrRepoCard>> = {};
	const openRepos = new Set<string>();
	const cardSeq = new Map<string, number>();

	const publish = (next: Record<string, LoadSlot<TravelrRepoCard>>) => {
		cards = next;
		onChange(cards);
	};

	async function fetchCard(name: string, snap: TravelrSummary, keepExisting: boolean): Promise<void> {
		if (!alive) return;
		const mySeq = (cardSeq.get(name) ?? 0) + 1;
		cardSeq.set(name, mySeq);
		const apply = (res: Answer<TravelrRepoCard>) =>
			publish({
				...cards,
				[name]: res.ok ? { state: "ok", value: res.value } : { state: "error", error: res.error },
			});
		const raw = source.repo(name);
		if (!(raw instanceof Promise)) return apply(raw);
		if (!keepExisting || cards[name]?.state !== "ok") publish({ ...cards, [name]: { state: "loading" } });
		const result = await raw;
		if (!alive || liveSummary(source) !== snap || cardSeq.get(name) !== mySeq) return;
		apply(result);
	}

	return {
		open(name: string, isOpen: boolean): void {
			if (!alive) return;
			if (!isOpen) return void openRepos.delete(name);
			openRepos.add(name);
			const snap = liveSummary(source);
			if (snap !== null && (cards[name] === undefined || cards[name].state === "error")) {
				void fetchCard(name, snap, false);
			}
		},
		onSnapshot(snap: TravelrSummary | null): void {
			if (!alive) return;
			if (snap === null) {
				openRepos.clear();
				cardSeq.clear();
				publish({});
				return;
			}
			const valid = new Set(snap.repos.map((r) => r.name));
			for (const name of [...openRepos]) if (!valid.has(name)) openRepos.delete(name);
			for (const name of [...cardSeq.keys()]) if (!openRepos.has(name)) cardSeq.delete(name);
			const kept: Record<string, LoadSlot<TravelrRepoCard>> = {};
			for (const name of openRepos) if (cards[name]?.state === "ok") kept[name] = cards[name];
			publish(kept);
			for (const name of openRepos) void fetchCard(name, snap, true);
		},
		retry(): void {
			if (!alive) return;
			const snap = liveSummary(source);
			if (snap === null) return;
			for (const name of openRepos) if (cards[name]?.state === "error") void fetchCard(name, snap, false);
		},
		destroy(): void {
			alive = false;
			openRepos.clear();
			cardSeq.clear();
		},
	};
}

/** Manages paginated earlier sessions with one wanted count across snapshots, closes, retries, and unmount. */
export function createSessionsLoader(source: Source, onChange: (state: SessionsState) => void) {
	let alive = true;
	let open = false;
	let wanted = 0;
	let gen = 0;
	let loadedSnap: TravelrSummary | null = null;
	let state: SessionsState = { items: [], cursor: undefined, loading: false, error: null };

	const apply = (
		items: TravelrSession[],
		cursor: string | null | undefined,
		loading: boolean,
		error: ApiError | null,
	) => {
		state = { items, cursor, loading, error };
		onChange(state);
	};
	const nextCursorOf = (snap: TravelrSummary): string | null =>
		state.cursor === undefined ? snap.sessionsNext : state.cursor;

	const reset = (close: boolean) => {
		if (close) open = false;
		wanted = 0;
		loadedSnap = null;
		gen += 1;
		apply([], undefined, false, null);
	};

	async function run(snap: TravelrSummary, mode: "reload" | "continue"): Promise<void> {
		if (!alive || !open) return;
		const myGen = ++gen;
		apply(state.items, state.cursor, true, null);
		try {
			const collected = mode === "reload" ? [] : [...state.items];
			const seen = new Set(collected.map(sessionId));
			let next = mode === "reload" ? snap.sessionsNext : nextCursorOf(snap);
			while (next !== null && collected.length < wanted) {
				const cursor = next;
				const result = await source.sessions(cursor);
				if (!alive || !open || gen !== myGen || liveSummary(source) !== snap) return;
				if (!result.ok) {
					loadedSnap = snap;
					return apply(collected, cursor, false, result.error);
				}
				const added = result.value.items.filter((row) => !seen.has(sessionId(row)));
				for (const row of added) seen.add(sessionId(row));
				collected.push(...added);
				next = result.value.next;
				if (result.value.items.length === 0 || next === cursor) break;
			}
			if (!alive || !open || gen !== myGen || liveSummary(source) !== snap) return;
			loadedSnap = snap;
			apply(collected, next, false, null);
		} catch (err) {
			if (!alive || !open || gen !== myGen || liveSummary(source) !== snap) return;
			const message = err instanceof Error && err.message ? err.message : "Failed to load sessions view.";
			apply(state.items, state.cursor, false, { kind: "network", message });
		} finally {
			if (alive && gen === myGen && state.loading) apply(state.items, state.cursor, false, state.error);
		}
	}

	const fetchUpToWanted = (addPage: boolean) => {
		if (!alive || !open || state.loading) return;
		const snap = liveSummary(source);
		if (snap === null || nextCursorOf(snap) === null) return;
		if (addPage) wanted = Math.max(wanted, state.items.length) + PAGE_SIZE;
		else if (wanted < PAGE_SIZE) wanted = PAGE_SIZE;
		void run(snap, loadedSnap === snap ? "continue" : "reload");
	};

	return {
		toggle(isOpen: boolean): void {
			if (!alive) return;
			open = isOpen;
			if (!isOpen) {
				gen += 1;
				if (state.loading) apply(state.items, state.cursor, false, state.error);
				return;
			}
			if (state.loading) return;
			const snap = liveSummary(source);
			if (snap === null || snap.sessionsNext === null) return;
			if (loadedSnap !== snap) {
				if (wanted < PAGE_SIZE) wanted = PAGE_SIZE;
				void run(snap, "reload");
			} else if (state.items.length < wanted && nextCursorOf(snap) !== null) {
				void run(snap, "continue");
			}
		},
		loadMore: () => fetchUpToWanted(state.error === null),
		onSnapshot(snap: TravelrSummary | null): void {
			if (!alive) return;
			if (snap === null || snap.sessionsNext === null) {
				reset(true);
				return;
			}
			if (!open) {
				reset(false);
				return;
			}
			if (wanted < PAGE_SIZE) wanted = PAGE_SIZE;
			void run(snap, "reload");
		},
		retry: () => {
			if (state.error !== null) fetchUpToWanted(false);
		},
		destroy(): void {
			alive = false;
			open = false;
			gen += 1;
			loadedSnap = null;
		},
	};
}

/** Keeps the settled initiative path tree on screen across snapshots for the same initiative until the new one settles. */
export function createTreeLoader(
	source: Source,
	onChange: (next: MaybePromise<Answer<TravelrInitiativeTree>> | null) => void,
) {
	let alive = true;
	let seq = 0;
	let currentId: string | null = null;
	let state: "idle" | "loading" | "ok" | "error" = "idle";

	async function settle(
		mySeq: number,
		id: string,
		snap: TravelrSummary | null,
		raw: Promise<Answer<TravelrInitiativeTree>>,
	): Promise<void> {
		const result = await raw;
		if (!alive || seq !== mySeq) return;
		// Ask again instead of dropping: the inspector only watches `initiatives`, which stays shared across unrelated summary updates.
		if (liveSummary(source) !== snap) return load(id, true);
		state = result.ok ? "ok" : "error";
		onChange(result);
	}

	const load = (id: string | null, keepSettled: boolean): void => {
		if (!alive) return;
		const mySeq = ++seq;
		if (id === null) {
			currentId = null;
			state = "idle";
			onChange(null);
			return;
		}
		const keep = keepSettled && currentId === id && state === "ok";
		currentId = id;
		const snap = liveSummary(source);
		const raw = source.initiative(id);
		if (!(raw instanceof Promise)) {
			state = raw.ok ? "ok" : "error";
			onChange(raw);
			return;
		}
		if (!keep) {
			state = "loading";
			// Hand Svelte a fresh pending promise instead of `raw` so a late answer cannot draw into a hidden pane.
			onChange(new Promise<never>(() => {}));
		}
		void settle(mySeq, id, snap, raw);
	};

	return {
		load,
		retry(id: string | null): void {
			if (alive && id !== null && currentId === id && state === "error") load(id, false);
		},
		destroy(): void {
			alive = false;
			seq += 1;
		},
	};
}
