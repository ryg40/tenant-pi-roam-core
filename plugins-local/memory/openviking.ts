// The read routes of OpenViking's HTTP API that this plugin uses, and no other: `/health`, `/ready`, `fs/tree`,
// `fs/stat`, `content/read`, `search/find` and `search/grep` (its `docs/en/api/`). A read route can still act: a
// `content/read` of a whole file runs the tool that the file's own text names ("Live Context": a front matter with
// `type: OpenViking Live Context`), with the arguments of that text and the rights of the key. The server does so only
// without a line limit, so each `content/read` here has one. `raw` would stop it too, but it also skips the server's
// cleaning of a memory; without it a privacy reference stays a reference. Each answer is checked: it comes over the wire.

import { arr, bool, checkValue, type EpochMs, obj, opt, type Schema, str, unknown } from "@earendil-works/pi-roam/v1";
import { type Connection, connectionOf } from "./connection.ts";
import { MemoryFailure } from "./failure.ts";
import type { Memory, MemoryRow, SearchBy } from "./own.ts";
import { pathOfUri } from "./path.ts";

/** The parts of an answer that are read; the server sends more. */
const open = { open: true } as const;
const Health = obj({ version: opt(str()), user_id: opt(str()) }, open);
const Ready = obj({ checks: opt(unknown()) }, open);
const Stat = obj({ uri: str(), modTime: opt(str()), isDir: opt(bool()) }, open);
const Tree = obj({ result: arr(Stat), has_more: opt(bool()) }, open);
const OneStat = obj({ result: Stat }, open);
const Content = obj({ result: str() }, open);
const Finds = obj({ result: obj({ memories: arr(obj({ uri: str(), abstract: opt(str()) }, open)) }, open) }, open);
const Greps = obj(
	{
		result: obj(
			{
				matches: arr(obj({ uri: str(), content: str() }, open)),
				limit_reached: opt(bool()),
				/** A server with a full-text index looked only at the first of the files that could match. */
				candidate_limit_reached: opt(bool()),
			},
			open,
		),
	},
	open,
);

/** The spaces that hold memories: the user's own, and those of the projects. */
const ROOTS = ["viking://~/memories/", "viking://~/peers/"] as const;

/** The most entries of one space in the catalogue; one request reads them. */
const TREE_MAX = 20_000;

/** Deeper than `peers/<project>/memories/events/<year>/<month>/<day>/<file>`: the server's own default stops at 3. */
const LEVELS = 12;

/** The most memories that a search by meaning gives, and the most lines that a search for a text looks at. */
const FIND_MAX = 30;
const GREP_MAX = 500;

/** The time for a small answer, and for the catalogue or a search. */
const QUICK_MS = 10_000;
const SLOW_MS = 30_000;

/** The most requests at a time, over all pages. */
const REQUESTS_MAX = 8;

/** The most bytes of one answer. */
const ANSWER_MAX = 16 * 1024 * 1024;

/**
 * The line limit of a `content/read`, which keeps the server from running a tool (see the file's head). A line has at
 * least one byte, so a text that this limit cuts is over `ANSWER_MAX`: it fails as `too-large` and never shows as whole.
 */
const LINES_MAX = ANSWER_MAX;

/** A place in a memory where a search found something. */
export type Hit = { readonly path: string; readonly snippet: string };

/** The requests to one OpenViking server: the catalogue over a given connection, the rest over the valid one. */
export class OpenViking {
	readonly #file: () => string | undefined;
	readonly #failed: (failure: MemoryFailure) => void;
	#running = 0;

	/** `file`: the connection file of the settings. `failed` hears of each request that failed. */
	constructor(file: () => string | undefined, failed: (failure: MemoryFailure) => void) {
		this.#file = file;
		this.#failed = failed;
	}

	/** The connection that is valid now. */
	async connection(): Promise<Connection> {
		return await this.#told(connectionOf(this.#file()));
	}

	/** The server's version and the user of the key. */
	async health(on: Connection): Promise<{ readonly version: string | null; readonly user: string | null }> {
		const { version, user_id } = await this.#ask(on, Health, "/health");
		return { version: version ?? null, user: user_id ?? null };
	}

	/** The parts that the server calls not ready. */
	async notReady(on: Connection): Promise<string[]> {
		// It answers 503 with the same body when a part is not ready.
		const { checks } = await this.#ask(on, Ready, "/ready", { alsoStatus: 503 });
		return Object.entries(checks ?? {})
			.filter(([, state]) => !isFine(state))
			.map(([name]) => name);
	}

	/** Every memory, the newest first; `partial`: the server had more than one read takes. */
	async memories(on: Connection): Promise<{ readonly rows: readonly MemoryRow[]; readonly partial: boolean }> {
		const trees = await Promise.all(
			ROOTS.map((uri) =>
				this.#ask(on, Tree, "/api/v1/fs/tree", {
					query: { uri, output: "original", include_abstract: "false", level_limit: LEVELS, limit: TREE_MAX },
					timeoutMs: SLOW_MS,
					absent: { result: [], has_more: false },
				}),
			),
		);
		const rows = trees.flatMap(({ result }) =>
			result.flatMap(({ uri, modTime, isDir }) => {
				const path = isDir === true ? undefined : pathOfUri(uri);
				return path === undefined ? [] : [{ path, modified: timeOf(modTime) }];
			}),
		);
		return {
			rows: rows.sort((a, b) => (b.modified ?? 0) - (a.modified ?? 0)),
			partial: trees.some(({ has_more }) => has_more === true),
		};
	}

	/** The memory at `path`, a path that `placeOf` knows. */
	async memory(path: string): Promise<Memory> {
		const on = await this.connection();
		const query = { uri: `viking://~/${path}` };
		const [stat, content] = await Promise.all([
			this.#ask(on, OneStat, "/api/v1/fs/stat", { query }),
			this.#ask(on, Content, "/api/v1/content/read", { query: { ...query, offset: 0, limit: LINES_MAX } }),
		]);
		return { uri: stat.result.uri, text: content.result, modified: timeOf(stat.result.modTime) };
	}

	/** The memories that `text` finds, the best first; `more`: the search ended at a limit, its own or the server's. */
	async search(text: string, by: SearchBy): Promise<{ readonly hits: readonly Hit[]; readonly more: boolean }> {
		return by === "meaning" ? this.#find(text) : this.#grep(text);
	}

	async #find(query: string) {
		const { result } = await this.#ask(await this.connection(), Finds, "/api/v1/search/find", {
			body: { query, context_type: "memory", level: [2], limit: FIND_MAX },
			timeoutMs: SLOW_MS,
		});
		const hits = result.memories.flatMap(({ uri, abstract }) => {
			const path = pathOfUri(uri);
			return path === undefined ? [] : [{ path, snippet: snippetOf(abstract ?? "") }];
		});
		return { hits, more: result.memories.length >= FIND_MAX };
	}

	async #grep(text: string) {
		const on = await this.connection();
		const pattern = text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
		const answers = await Promise.all(
			ROOTS.map((uri) =>
				this.#ask(on, Greps, "/api/v1/search/grep", {
					body: { pattern, uri, case_insensitive: true, node_limit: GREP_MAX, level_limit: LEVELS },
					timeoutMs: SLOW_MS,
					absent: { result: { matches: [] } },
				}),
			),
		);
		const lines = new Map<string, string[]>();
		for (const { uri, content } of answers.flatMap(({ result }) => result.matches)) {
			const path = pathOfUri(uri);
			if (path !== undefined) lines.set(path, [...(lines.get(path) ?? []), content]);
		}
		return {
			hits: Array.from(lines, ([path, found]) => ({
				path,
				snippet: snippetOf(found.slice(0, 3).join(" … "), text),
			})),
			more: answers.some(
				({ result }) =>
					result.limit_reached === true ||
					result.candidate_limit_reached === true ||
					result.matches.length >= GREP_MAX,
			),
		};
	}

	/** One request: GET with `query`, or POST with `body`. `absent`: the answer for a folder that isn't there. */
	async #ask<T>(on: Connection, schema: Schema<T>, route: string, request: Request<T> = {}): Promise<T> {
		if (this.#running >= REQUESTS_MAX) return await this.#told(Promise.reject(new MemoryFailure("busy")));
		this.#running += 1;
		try {
			return await this.#told(ask(on, schema, route, request));
		} finally {
			this.#running -= 1;
		}
	}

	/** The result of `asked`; a failure goes to `failed` too. */
	async #told<T>(asked: Promise<T>): Promise<T> {
		try {
			return await asked;
		} catch (error) {
			if (error instanceof MemoryFailure) this.#failed(error);
			throw error;
		}
	}
}

type Request<T> = {
	readonly query?: Readonly<Record<string, string | number>>;
	readonly body?: object;
	readonly timeoutMs?: number;
	readonly alsoStatus?: number;
	readonly absent?: T;
};

async function ask<T>(
	{ url, headers }: Connection,
	schema: Schema<T>,
	route: string,
	{ query, body, timeoutMs = QUICK_MS, alsoStatus, absent }: Request<T>,
): Promise<T> {
	const search =
		query === undefined ? "" : `?${new URLSearchParams(Object.entries(query).map(([k, v]) => [k, `${v}`]))}`;
	try {
		const response = await fetch(`${url}${route}${search}`, {
			method: body === undefined ? "GET" : "POST",
			headers: { ...headers, "Content-Type": "application/json", "User-Agent": "pi-roam-memory" },
			...(body === undefined ? {} : { body: JSON.stringify(body) }),
			// A redirect could take the key to another place.
			redirect: "error",
			signal: AbortSignal.timeout(timeoutMs),
		});
		if (!response.ok && response.status !== alsoStatus) {
			await response.body?.cancel();
			if (response.status === 404 && absent !== undefined) return absent;
			throw new MemoryFailure(whyOf(response.status));
		}
		return parsed(schema, await textOf(response));
	} catch (error) {
		if (error instanceof MemoryFailure) throw error;
		// The message of `fetch` can name a header's value, so only the kind of the error goes on.
		throw new MemoryFailure((error as Error).name === "TimeoutError" ? "timeout" : "unreachable");
	}
}

function whyOf(status: number) {
	if (status === 401 || status === 403) return "denied";
	return status === 404 ? "not-found" : "refused";
}

/** The body, up to `ANSWER_MAX`. */
async function textOf(response: Response): Promise<string> {
	const chunks: Uint8Array[] = [];
	let bytes = 0;
	for await (const chunk of response.body ?? []) {
		bytes += chunk.byteLength;
		if (bytes > ANSWER_MAX) throw new MemoryFailure("too-large");
		chunks.push(chunk);
	}
	return Buffer.concat(chunks).toString("utf8");
}

function parsed<T>(schema: Schema<T>, body: string): T {
	let value: unknown;
	try {
		value = JSON.parse(body);
	} catch {
		throw new MemoryFailure("unreadable");
	}
	if (checkValue(schema, value) !== undefined) throw new MemoryFailure("unreadable");
	return value as T; // Just checked.
}

/** Whether `/ready` calls a part fine: `"ok"`, `{ status: "ok" }`, or one that the server does not use. */
function isFine(state: unknown): boolean {
	const word = typeof state === "object" && state !== null && "status" in state ? state.status : state;
	return word === "ok" || word === "not_configured";
}

function timeOf(text: string | undefined): EpochMs | null {
	const at = Date.parse(text ?? "");
	return Number.isNaN(at) ? null : (at as EpochMs);
}

/** The most characters of a snippet. */
const SNIPPET_MAX = 280;

/** A part of `text` in one line, from a little before `word` on; cut between words, so a reference stays whole. */
function snippetOf(text: string, word = ""): string {
	const line = text.replace(/\s+/g, " ").trim();
	const at = line.toLowerCase().indexOf(word.toLowerCase());
	const start = at <= SNIPPET_MAX / 3 ? 0 : line.lastIndexOf(" ", at - SNIPPET_MAX / 4) + 1;
	const rest = line.slice(start);
	const end = rest.length <= SNIPPET_MAX ? rest.length : rest.lastIndexOf(" ", SNIPPET_MAX);
	const cut = rest.slice(0, end > 0 ? end : SNIPPET_MAX).toWellFormed();
	return `${start === 0 ? "" : "… "}${cut}${cut.length < rest.length ? " …" : ""}`;
}
