// Answers what servr's compiled Travelr pages ask, from the held `TravelrOverview` snapshot and its on-demand methods.

import type { TravelrShown } from "./hold.ts";
import type { Failure } from "./own.ts";
import type {
	ReadState,
	TravelrFirstView,
	TravelrInitiativeTree,
	TravelrProposals,
	TravelrRepoCard,
	TravelrSessionPage,
	TravelrStaleIssues,
	TravelrSummary,
} from "./travelr-own.ts";
import type { Answer, MaybePromise, Source } from "./travelr-ui/travelr-ui.d.ts";

/** What the Pi Roam view passes into `TravelrDesk`. */
export type TravelrCalls = {
	readonly sessions: (cursor: string | null) => Promise<Called<TravelrSessionPage | null>>;
	readonly repo: (name: string) => Promise<Called<TravelrRepoCard | null>>;
	readonly initiative: (id: string) => Promise<Called<TravelrInitiativeTree | null>>;
	readonly refresh: () => Promise<void>;
	readonly hrefOf: (shown: TravelrShown) => string;
	readonly formatFailure: (failure: Failure) => string;
};

type Called<Value> =
	| { readonly kind: "done"; readonly value: Value }
	| { readonly kind: "failed"; readonly error: string };

type StatusError = {
	readonly kind: "status";
	readonly status: number;
	readonly code: string;
	readonly message: string;
};

const NO_DATA_ERROR: StatusError = {
	kind: "status",
	status: 404,
	code: "NO_DATA",
	message: "No session is processed yet.",
};

const MISSING_REPO_ERROR: StatusError = {
	kind: "status",
	status: 404,
	code: "NOT_FOUND",
	message: "The Travelr data has no repository of this name.",
};

const MISSING_INITIATIVE_ERROR: StatusError = {
	kind: "status",
	status: 404,
	code: "NOT_FOUND",
	message: "The Travelr data has no initiative of this id.",
};

function shownFromServrPath(path: string): TravelrShown | undefined {
	if (path === "/travelr" || path === "/travelr/") return { kind: "overview" };
	if (path === "/travelr/repos" || path === "/travelr/repos/") return { kind: "repos" };
	if (path.startsWith("/travelr/repos/")) {
		const raw = path.slice("/travelr/repos/".length);
		if (!raw || raw.includes("/")) return undefined;
		try {
			return { kind: "repo", id: decodeURIComponent(raw) };
		} catch {
			return undefined;
		}
	}
	if (path.startsWith("/travelr/initiatives/")) {
		const raw = path.slice("/travelr/initiatives/".length);
		if (!raw || raw.includes("/")) return undefined;
		try {
			return { kind: "initiative", id: decodeURIComponent(raw) };
		} catch {
			return undefined;
		}
	}
	return undefined;
}

/** Implements `Source` for `travelr-ui.js` over the newest `ReadState` and `TravelrFirstView` snapshot. */
export class TravelrDesk implements Source {
	readonly #calls: () => TravelrCalls;
	#read: ReadState;
	#overview: TravelrFirstView | null;
	// Cleared on every new snapshot: holds in-flight promises and resolved answers for repos and initiatives.
	readonly #cache = new Map<string, MaybePromise<Answer<unknown>>>();

	constructor(calls: () => TravelrCalls, read: ReadState, overview: TravelrFirstView | null) {
		this.#calls = calls;
		this.#read = read;
		this.#overview = overview;
	}

	/** Updates held state; returns `true` when the mounted Travelr router should refresh its active route. */
	show(read: ReadState, overview: TravelrFirstView | null): boolean {
		const prevOverview = this.#overview;
		const prevRead = this.#read;
		this.#read = read;
		this.#overview = overview;
		if (overview !== prevOverview) {
			this.#cache.clear();
			return true;
		}
		if (read.kind !== prevRead.kind) return true;
		if (read.kind === "failed" && prevRead.kind === "failed") {
			return read.failure.why !== prevRead.failure.why || read.failure.detail !== prevRead.failure.detail;
		}
		return false;
	}

	summary(): Answer<TravelrSummary> {
		return this.#overview === null ? this.#missingAnswer(NO_DATA_ERROR) : { ok: true, value: this.#overview.summary };
	}

	staleIssues(): Answer<TravelrStaleIssues> {
		return this.#overview === null ? this.#missingAnswer(NO_DATA_ERROR) : { ok: true, value: this.#overview.stale };
	}

	proposals(): Answer<TravelrProposals> {
		return this.#overview === null
			? this.#missingAnswer(NO_DATA_ERROR)
			: { ok: true, value: this.#overview.proposals };
	}

	sessions(cursor?: string | null): MaybePromise<Answer<TravelrSessionPage>> {
		if (this.#overview === null) return this.#missingAnswer(NO_DATA_ERROR);
		return this.#calls()
			.sessions(cursor ?? null)
			.then((called) => this.#unwrap(called, NO_DATA_ERROR));
	}

	repo(name: string): MaybePromise<Answer<TravelrRepoCard>> {
		return this.#cached(`r:${name}`, () => this.#calls().repo(name), MISSING_REPO_ERROR);
	}

	initiative(id: string): MaybePromise<Answer<TravelrInitiativeTree>> {
		const lead = this.#overview?.leadInitiative ?? null;
		if (lead !== null && lead.initiative.id === id) return { ok: true, value: lead };
		return this.#cached(`i:${id}`, () => this.#calls().initiative(id), MISSING_INITIATIVE_ERROR);
	}

	async refresh(): Promise<void> {
		await this.#calls().refresh();
	}

	hrefOf(path: string): string {
		const shown = shownFromServrPath(path);
		return shown === undefined ? path : this.#calls().hrefOf(shown);
	}

	#cached<Value>(
		key: string,
		fetchValue: () => Promise<Called<Value | null>>,
		whenNull: StatusError,
	): MaybePromise<Answer<Value>> {
		const hit = this.#cache.get(key);
		if (hit !== undefined) return hit as MaybePromise<Answer<Value>>;
		if (this.#overview === null) return this.#missingAnswer(whenNull);
		const snapshot = this.#overview;
		const promise = fetchValue().then((called) => {
			const answer = this.#unwrap(called, whenNull);
			if (this.#overview === snapshot && this.#cache.get(key) === promise) {
				if (answer.ok) this.#cache.set(key, answer);
				else this.#cache.delete(key);
			}
			return answer;
		});
		this.#cache.set(key, promise);
		return promise;
	}

	#missingAnswer(fallback: StatusError): Answer<never> {
		if (this.#read.kind === "failed") return this.#failureAnswer(this.#read.failure);
		return { ok: false, error: fallback };
	}

	#failureAnswer(failure: Failure): Answer<never> {
		if (failure.why === "no-data") return { ok: false, error: NO_DATA_ERROR };
		return {
			ok: false,
			error: {
				kind: "status",
				status: 503,
				code: "BAD_DATA",
				message: this.#calls().formatFailure(failure),
			},
		};
	}

	#unwrap<Value>(called: Called<Value | null>, whenNull: StatusError): Answer<Value> {
		if (called.kind === "failed") return { ok: false, error: { kind: "network", message: called.error } };
		if (called.value === null) return this.#missingAnswer(whenNull);
		return { ok: true, value: called.value };
	}
}
