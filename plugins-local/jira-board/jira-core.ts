// Shared Jira REST core: base addresses, credentials, concurrency cap, read retries, and write safety.

import type { EpochMs } from "@earendil-works/pi-roam/v1";
import { emailOf, keyOf, type RestSettings, siteOf } from "./config.ts";
import { Failure, keepSecret } from "./failure.ts";
import { Kept, SHARED_MS, waitedFor } from "./kept.ts";
import type { Person, Trouble } from "./own.ts";
import { type Answer, type Ask, ask, at, good, listAt, textAt, waitOf } from "./request.ts";
import { addRequest } from "./tally.ts";

/** Which Jira API prefix a request targets. Only Cloud has `software`; `servicedesk`: Jira Service Management. */
export type ApiKind = "rest" | "agile" | "software" | "servicedesk";

/** Outcome of one non-retried write request. */
export type WriteAnswer =
	| { readonly kind: "ok"; readonly answer: Answer }
	| { readonly kind: "refused"; readonly trouble: Trouble }
	| { readonly kind: "unknown" };

/** Maximum concurrent HTTP requests sent to Jira. */
const MAX_ACTIVE = 4;

/** Maximum retry attempts for a read receiving 429 or 503. */
const READ_RETRIES = 2;

/** Maximum backoff wait for `Retry-After`. */
const RETRY_MAX_MS = 30_000;

/** Default retry waits when `Retry-After` is absent or unreadable. */
const RETRY_FALLBACK_MS = [2_000, 4_000] as const;

const SERAPH_DENIED = /AUTHENTICATED_FAILED|AUTHENTICATION_DENIED/;

/** Holds Jira bases, credentials, and the 4-request queue for one `RestJira` instance. */
export class JiraCore {
	readonly site: string;
	readonly isCloud: boolean;
	readonly #settings: RestSettings;
	readonly #bases: Readonly<Record<ApiKind, string>>;
	readonly #kept = new Kept<unknown>();
	#active = 0;
	readonly #waiting: (() => void)[] = [];

	constructor(settings: RestSettings) {
		this.#settings = settings;
		this.site = siteOf(settings);
		this.isCloud = settings.way === "cloud";
		const hasOwnRoot = settings.way === "cloud" && settings.cloudId !== undefined;
		const root = hasOwnRoot ? `https://api.atlassian.com/ex/jira/${settings.cloudId}` : this.site;
		this.#bases = {
			rest: `${root}/rest/api/${this.isCloud ? "3" : "2"}`,
			agile: `${root}/rest/agile/1.0`,
			software: `${root}/rest/software/1.0`,
			servicedesk: `${root}/rest/servicedeskapi`,
		};
	}

	/** Sends a read with 429/503 retries (at most two): a GET, or a POST for a search, which has its question in `body`. */
	async read(
		api: ApiKind,
		path: string,
		signal: AbortSignal,
		query?: Readonly<Record<string, string>>,
		body?: unknown,
	): Promise<Answer> {
		const url = this.#url(api, path, query);
		const method = body === undefined ? "GET" : "POST";
		for (let attempt = 0; ; attempt += 1) {
			const answer = await this.#ask(url, { method, body, signal });
			if (SERAPH_DENIED.test(answer.header("x-seraph-loginreason"))) throw new Failure("sign-in", "Jira");
			if ((answer.status === 429 || answer.status === 503) && attempt < READ_RETRIES) {
				const delay = retryDelayMs(answer.header("retry-after"), attempt);
				// Retrying before a long Retry-After expires fails again and can extend the limit.
				if (delay === "too-long") return answer;
				await waitFor(delay, signal);
				continue;
			}
			return answer;
		}
	}

	/** The value of a GET that changes seldom, kept 10 minutes: one read for all who ask at the same time. */
	kept(path: string, signal: AbortSignal): Promise<unknown> {
		const read = async () => this.good(await this.read("rest", path, AbortSignal.timeout(SHARED_MS)));
		return waitedFor(this.#kept.read(path, false, read), signal);
	}

	/**
	 * Sends one POST or PUT without retry; lost answers, timeouts, 408, and 5xx yield `unknown`. `mayGo` is asked when the
	 * request has its place in the queue: slow answers of Jira can hold it back for long, and a tick can go meanwhile.
	 */
	async write(
		api: ApiKind,
		path: string,
		method: "POST" | "PUT",
		body: unknown,
		mayGo: () => Promise<boolean>,
	): Promise<WriteAnswer> {
		const url = this.#url(api, path);
		let answer: Answer;
		try {
			answer = await this.#ask(url, { method, body }, mayGo);
		} catch (error) {
			if (!(error instanceof Failure)) throw error;
			return error.why === "lost" ? { kind: "unknown" } : { kind: "refused", trouble: error.trouble };
		}
		if (SERAPH_DENIED.test(answer.header("x-seraph-loginreason")))
			return { kind: "refused", trouble: new Failure("sign-in", "Jira").trouble };
		if (answer.status === 408 || answer.status >= 500) return { kind: "unknown" };
		if (answer.status >= 200 && answer.status < 300) return { kind: "ok", answer };
		try {
			good(answer, "Jira", saidBy);
			return { kind: "ok", answer };
		} catch (error) {
			if (!(error instanceof Failure)) throw error;
			return { kind: "refused", trouble: error.trouble };
		}
	}

	/** Validates a read answer and returns its JSON value, throwing `Failure` otherwise. */
	good(answer: Answer): unknown {
		return good(answer, "Jira", saidBy);
	}

	/** Every request to this Jira goes out here. */
	async #ask(url: URL, request: Omit<Ask, "headers">, mayGo?: () => Promise<boolean>): Promise<Answer> {
		const answer = await this.#queued(request.signal, async () => {
			if (mayGo !== undefined && !(await mayGo())) throw new Failure("not-ticked");
			return ask(url, { ...request, headers: this.#headers() });
		});
		addRequest(answer.sent, answer.received);
		return answer;
	}

	#url(api: ApiKind, path: string, query?: Readonly<Record<string, string>>): URL {
		const url = new URL(`${this.#bases[api]}/${path}`);
		for (const [name, value] of Object.entries(query ?? {})) url.searchParams.set(name, value);
		return url;
	}

	#headers(): Record<string, string> {
		const settings = this.#settings;
		const key = keyOf(settings.key);
		if (key === undefined) throw new Failure("no-key", settings.key.slice(1));
		if (settings.way === "cloud") {
			const email = emailOf(settings.email);
			if (email === undefined) throw new Failure("no-key", settings.email.slice(1));
			const pair = `${email}:${key}`;
			keepSecret(email);
			keepSecret(pair);
			return { Authorization: `Basic ${Buffer.from(pair).toString("base64")}` };
		}
		return { Authorization: `Bearer ${key}` };
	}

	async #queued<T>(signal: AbortSignal | undefined, run: () => Promise<T>): Promise<T> {
		if (this.#active >= MAX_ACTIVE) {
			await new Promise<void>((resolve, reject) => {
				if (signal?.aborted) {
					reject(new Failure("not-sent", "aborted"));
					return;
				}
				const onAbort = () => {
					const at = this.#waiting.indexOf(start);
					if (at >= 0) this.#waiting.splice(at, 1);
					reject(new Failure("not-sent", "aborted"));
				};
				const start = () => {
					signal?.removeEventListener("abort", onAbort);
					resolve();
				};
				signal?.addEventListener("abort", onAbort, { once: true });
				this.#waiting.push(start);
			});
		}
		this.#active += 1;
		try {
			return await run();
		} finally {
			this.#active -= 1;
			this.#waiting.shift()?.();
		}
	}
}

/** Jira's own error text from `errorMessages`, `errors`, or `message`. */
export function saidBy(value: unknown): string {
	const general = (listAt(value, "errorMessages") ?? []).map(String);
	const fields = at(value, "errors");
	const named = typeof fields === "object" && fields !== null ? Object.entries(fields) : [];
	const all = [...general, ...named.map(([field, why]) => `${field}: ${String(why)}`)];
	if (all.length === 0) {
		const message = textAt(value, "message");
		if (message !== "") all.push(message);
	}
	return all.length === 0 ? "" : `: ${all.join("; ")}`;
}

/** Extracts a required list at `path` or throws `unreadable`. */
export function rowsOf(value: unknown, ...path: readonly string[]): readonly unknown[] {
	const rows = listAt(value, ...path);
	if (rows === undefined) throw new Failure("unreadable", "Jira");
	return rows;
}

/** Converts a Jira user object into a `Person` without any email address. */
export function personOf(value: unknown, isCloud: boolean): Person | null {
	const id = isCloud ? textAt(value, "accountId") : textAt(value, "name") || textAt(value, "key");
	const name = textAt(value, "displayName");
	return id !== "" && name !== "" ? { id, name } : null;
}

/** Parses an ISO timestamp or epoch number into `EpochMs`, returning `0` when absent. */
export function epochOf(value: unknown): EpochMs {
	return epochOrNull(value) ?? (0 as EpochMs);
}

/** Parses an ISO timestamp or epoch number into `EpochMs | null`. */
export function epochOrNull(value: unknown): EpochMs | null {
	if (typeof value === "number" && Number.isFinite(value)) return Math.trunc(value) as EpochMs;
	if (typeof value !== "string" || value === "") return null;
	let normalized = value.trim().replace(/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2})/, "$1T$2");
	normalized = normalized.replace(/([+-]\d{2})(\d{2})$/, "$1:$2");
	// Without an explicit zone, ECMAScript parses a date-time in host local time instead of UTC.
	if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(normalized) && !/(?:[zZ]|[+-]\d{2}:\d{2})$/.test(normalized)) {
		normalized = `${normalized}Z`;
	}
	const parsed = Date.parse(normalized);
	return Number.isFinite(parsed) ? (parsed as EpochMs) : null;
}

/** Returns a finite number or `null`. */
export function numOrNull(value: unknown): number | null {
	return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** Returns a truncated finite integer or `null`. */
export function intOrNull(value: unknown): number | null {
	const num = numOrNull(value);
	return num === null ? null : Math.trunc(num);
}

function retryDelayMs(raw: string, attempt: number): number | "too-long" {
	const ms = waitOf(raw);
	if (ms === undefined) return RETRY_FALLBACK_MS[attempt] ?? RETRY_MAX_MS;
	return ms > RETRY_MAX_MS ? "too-long" : ms;
}

function waitFor(ms: number, signal: AbortSignal): Promise<void> {
	return new Promise((resolve, reject) => {
		if (signal.aborted) {
			reject(new Failure("not-sent", "aborted"));
			return;
		}
		const timer = setTimeout(() => {
			signal.removeEventListener("abort", onAbort);
			resolve();
		}, ms);
		const onAbort = () => {
			clearTimeout(timer);
			reject(new Failure("not-sent", "aborted"));
		};
		signal.addEventListener("abort", onAbort, { once: true });
	});
}
