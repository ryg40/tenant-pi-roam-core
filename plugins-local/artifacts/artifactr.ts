// The store of artifactr and Walkr's sessions as this plugin uses them, each by a small Python program on the computer
// that holds them: what servr's modules know (`servr-store.ts`), and what is only read (`reader.ts`). Which computer that
// is, is the key `remote` of artifactr's own configuration, read anew for each call as artifactr does. Then the program
// goes over ssh with artifactr's own options.

import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import type { EpochMs } from "@earendil-works/pi-roam/v1";
import type { ChangeAction, ChangeOutcome, ChangeTarget, StoredPage, WalkrSession } from "./own.ts";
import { READER } from "./reader.ts";
import { run, StoreFailure } from "./run.ts";
import { httpsOrigin, originHere } from "./servr-address.ts";
import { servrHere } from "./servr-here.ts";
import { SERVR_STORE } from "./servr-store.ts";

/** The time of a program on the computer that holds the store. */
const READ_MS = 30_000;

/** The most bytes that a list or the pictures of one call may have. */
const LIST_MAX = 16 * 1024 * 1024;

/** The most bytes of a page: what artifactr takes at an upload, and the limit for HTML and downloads. */
export const PAGE_MAX = 10 * 1024 * 1024;

/** The most bytes of a Markdown page, which the page itself draws: as the Files plugin's text. */
export const MARKDOWN_MAX = 1024 * 1024;

/** The list of the store. */
export type StoreList = {
	readonly retention: string;
	/** Newest first. */
	readonly pages: StoredPage[];
	/** The pages that the owner has not opened yet, by servr's own rule; `null`: servr keeps no marks there. */
	readonly unopened: string[] | null;
};

/** The list. `program`: the configured path of artifactr, for a store on this machine. */
export async function storeList(program: string | undefined): Promise<StoreList> {
	return listOf((await inStore(program, ["list"]))[1]);
}

/**
 * Applies `action` to every target in `items` in one store call. Answers each item's outcome in order, plus the fresh
 * list when pages changed or any `seen` target was refused (`undefined` when all `seen` targets succeeded).
 */
export async function changeStoreBatch(
	program: string | undefined,
	action: ChangeAction,
	items: readonly ChangeTarget[],
): Promise<{ readonly outcomes: ChangeOutcome[]; readonly list?: StoreList }> {
	const payload = items.map(({ slug, version, moveId }) => [slug, version, moveId]);
	const [first, second] = await inStore(program, ["changes", action, payload]);
	const raw = parsed(first);
	if (!Array.isArray(raw) || raw.length !== items.length) throw new StoreFailure("unreadable");
	const outcomes: ChangeOutcome[] = raw.map(outcomeOf);
	const list = second === "" || second === "null" ? undefined : listOf(second);
	return { outcomes, ...(list === undefined ? {} : { list }) };
}

/** Marks page `target` as opened in servr; answers whether the mark stuck or was refused. */
export async function markOpened(program: string | undefined, target: ChangeTarget): Promise<ChangeOutcome> {
	const [first] = await inStore(program, ["opened", target.slug, target.version, target.moveId]);
	return outcomeOf(parsed(first));
}

function outcomeOf(entry: unknown): ChangeOutcome {
	if (!isRecord(entry)) throw new StoreFailure("unreadable");
	const code = optional(entry.code);
	if (code !== undefined) return { kind: "refused", code };
	const moveId = optional(entry.moveId);
	return { kind: "done", ...(moveId === undefined ? {} : { moveId }) };
}

/** The pictures of `pages` in base64, in their order; `null` for one that is not there any more. */
export async function picturesOf(
	program: string | undefined,
	pages: readonly { readonly slug: string; readonly key: string }[],
): Promise<(string | null)[]> {
	const [first] = await inStore(program, ["pictures", pages.map(({ slug, key }) => [slug, key])]);
	const pictures = parsed(first);
	if (!Array.isArray(pictures) || pictures.length !== pages.length) throw new StoreFailure("unreadable");
	return pictures.map((picture) => (typeof picture === "string" ? picture : null));
}

function encodeCommand(value: unknown): string {
	const word = Buffer.from(JSON.stringify(value)).toString("base64url");
	// Python takes base64url only with its padding.
	return word.padEnd(Math.ceil(word.length / 4) * 4, "=");
}

/** The lines that `SERVR_STORE` prints for a command. */
async function inStore(program: string | undefined, [command, ...rest]: readonly [string, ...unknown[]]) {
	const host = await remoteHost();
	// The path is one of this machine.
	const path = host === null ? (program ?? (await programHere()) ?? "") : "";
	const word = encodeCommand([command, path, ...rest]);
	const [first = "", second = ""] = (await read(host, SERVR_STORE, [word], LIST_MAX)).toString("utf8").split("\n");
	return [first, second] as const;
}

/** The module by which the program knows servr's folder (`above` in `servr-store.ts`). */
const SERVR_MODULE = "servr_server.py";

/** A program of the servr on this machine: `SERVR_STORE` takes the folder above it. */
async function programHere(): Promise<string | undefined> {
	const folder = await servrHere(SERVR_MODULE);
	return folder === undefined ? undefined : join(folder, "server", SERVR_MODULE);
}

/** Whether there is a store to ask, or a setting that names one: what is wrong with a setting, the page says. */
export async function hasStore(program: string | undefined): Promise<boolean> {
	if (program !== undefined) return true;
	try {
		if ((await remoteHost()) !== null) return true;
	} catch {
		return true;
	}
	return (await servrHere(SERVR_MODULE)) !== undefined;
}

/** The content of page `slug` up to `limit` bytes, checked against `expectedVersion` under a shared directory lock. */
export async function contentOf(slug: string, limit: number, expectedVersion: string): Promise<string> {
	const args = ["page", slug, String(limit), encodeCommand(expectedVersion)];
	return (await read(await remoteHost(), READER, args, limit + 1)).toString("utf8");
}

/** The Walkr sessions that wait for the owner, newest first: this machine's, and those of artifactr's `remote`. */
export async function waitingSessions(): Promise<WalkrSession[]> {
	const remote = await remoteHost();
	const hosts = remote === null ? [null] : [null, remote];
	const found = await Promise.all(
		hosts.map(async (host) =>
			sessionsOf(parsed((await read(host, READER, ["walkr"], LIST_MAX)).toString("utf8")), host),
		),
	);
	return found.flat().sort((a, b) => (b.created ?? 0) - (a.created ?? 0));
}

function exitFailure(code: number, host: string | null, stderr: string): StoreFailure {
	if (code === 3) return new StoreFailure("gone");
	if (code === 4) return new StoreFailure("too-large");
	if (code === 5) return new StoreFailure("no-servr");
	if (code === 6) return new StoreFailure("changed");
	if (code === 7) return new StoreFailure("interrupted", stderr);
	if (code === 255 && host !== null) return new StoreFailure("connection", stderr);
	return new StoreFailure("refused", stderr);
}

/**
 * What the Python `program` prints for `args` on `host` (`null`: here). `args` go through a shell there: this plugin's own
 * words, a checked slug or base64url. `-B`: it leaves no compiled file beside servr's modules.
 */
async function read(host: string | null, program: string, args: readonly string[], maxBytes: number): Promise<Buffer> {
	const limits = { timeoutMs: READ_MS, maxBytes, input: program };
	const python = ["-I", "-B", "-", ...args];
	const ran =
		host === null
			? await run("python3", python, limits)
			: await run("ssh", [...SSH_OPTIONS, "--", host, ["python3", ...python].join(" ")], limits);
	if (ran.code !== 0) throw exitFailure(ran.code, host, ran.stderr);
	return ran.stdout;
}

/** The options of artifactr's own ssh call (`cli_shared.py`, `SSH_OPTIONS`): it asks nothing and forwards nothing. */
const SSH_OPTIONS = ["-o", "BatchMode=yes", "-o", "ConnectTimeout=10", "-T", "-a", "-x"];

/** A plain ssh destination, by artifactr's own rule (`artifactr_store.py`, `REMOTE`): never an option. */
const REMOTE = /^(?:[A-Za-z0-9_][A-Za-z0-9._-]{0,31}@)?[A-Za-z0-9][A-Za-z0-9._-]{0,252}$/;

/** The key `remote` of artifactr's configuration; `null`: the store is on this machine. */
async function remoteHost(): Promise<string | null> {
	const { XDG_CONFIG_HOME: xdg } = process.env;
	const folder = xdg !== undefined && isAbsolute(xdg) ? xdg : join(homedir(), ".config");
	const path = join(folder, "tenant-servr", "config.json");
	let text: string;
	try {
		text = await readFile(path, "utf8");
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
		throw new StoreFailure("config", path);
	}
	let config: unknown;
	try {
		config = JSON.parse(text);
	} catch {
		throw new StoreFailure("config", path);
	}
	if (!isRecord(config)) throw new StoreFailure("config", path);
	const remote = config.remote ?? null;
	if (remote !== null && (typeof remote !== "string" || !REMOTE.test(remote))) throw new StoreFailure("config", path);
	return remote;
}

/** servr's public address on the computer that holds the store; `null`: it has none, or it can't be asked now. */
export async function servrOrigin(): Promise<string | null> {
	try {
		const host = await remoteHost();
		if (host === null) return await originHere();
		return httpsOrigin(parsed((await read(host, ORIGIN_PROGRAM, [], 4096)).toString("utf8")));
	} catch {
		// The page itself says what is wrong with the connection or the file.
		return null;
	}
}

/** The program for `python3` on the other computer: it prints this one value of servr's configuration as JSON. */
const ORIGIN_PROGRAM = `
import json, os
folder = os.environ.get('XDG_CONFIG_HOME', '')
if not os.path.isabs(folder):
    folder = os.path.join(os.path.expanduser('~'), '.config')
with open(os.path.join(folder, 'tenant-servr', 'config.json'), encoding='utf-8') as file:
    print(json.dumps(json.load(file).get('publicOrigin')))
`;

// What the programs print is checked here, field by field: it comes from another program, often another computer.

function parsed(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		throw new StoreFailure("unreadable");
	}
}

function listOf(text: string): StoreList {
	const list = parsed(text);
	if (!isRecord(list) || !Array.isArray(list.pages)) throw new StoreFailure("unreadable");
	const { retention, unopened } = list;
	if (unopened !== null && !(Array.isArray(unopened) && unopened.every((slug) => typeof slug === "string")))
		throw new StoreFailure("unreadable");
	return { retention: textOf(retention) ?? "", pages: list.pages.map(pageOf), unopened };
}

function pageOf(entry: unknown): StoredPage {
	if (!isRecord(entry)) throw new StoreFailure("unreadable");
	const { slug, created, version, moveId, type } = entry;
	if (
		typeof slug !== "string" ||
		timeOf(created) === null ||
		typeof version !== "string" ||
		typeof moveId !== "string"
	)
		throw new StoreFailure("unreadable");
	const [archivedAt, titleFrom, expires] = [entry.archivedAt, entry.titleFrom, entry.expires].map(optional);
	return {
		slug,
		title: textOf(entry.title) ?? "",
		file: textOf(entry.file) ?? "",
		repo: textOf(entry.repo) ?? "",
		type: type === "HTML" || type === "Markdown" ? type : "Other",
		created: created as string,
		updated: optional(entry.updated) ?? null,
		version,
		moveId,
		revision: wholeOf(entry.revision),
		size: wholeOf(entry.size),
		archived: entry.archived === true,
		...(archivedAt === undefined ? {} : { archivedAt }),
		...(titleFrom === undefined ? {} : { titleFrom }),
		...(expires === undefined ? {} : { expires }),
		thumbnail: optional(entry.thumbnail) ?? null,
	};
}

function optional(value: unknown): string | undefined {
	return typeof value === "string" ? value : undefined;
}

function wholeOf(value: unknown): number {
	return Number.isSafeInteger(value) ? (value as number) : 0;
}

function sessionsOf(answer: unknown, host: string | null): WalkrSession[] {
	if (!isRecord(answer) || !Array.isArray(answer.sessions) || !Number.isInteger(answer.port)) {
		throw new StoreFailure("unreadable");
	}
	const address = `http://127.0.0.1:${answer.port}/walkr`;
	return answer.sessions.map((entry: unknown) => {
		if (!isRecord(entry) || typeof entry.id !== "string") throw new StoreFailure("unreadable");
		return {
			id: entry.id,
			mode: entry.mode === "feedback" ? "feedback" : "compare",
			title: textOf(entry.title) ?? "",
			repo: textOf(entry.repo),
			created: timeOf(entry.created),
			host,
			address,
		};
	});
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The most characters of a title or a name that are shown. */
const TEXT_MAX = 200;

function textOf(value: unknown): string | null {
	return typeof value === "string" ? value.slice(0, TEXT_MAX).toWellFormed() : null;
}

function timeOf(value: unknown): EpochMs | null {
	const at = typeof value === "string" ? Date.parse(value) : Number.NaN;
	return Number.isNaN(at) ? null : (at as EpochMs);
}
