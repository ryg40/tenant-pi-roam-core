// artifactr and Walkr as this plugin uses them: the list, archive and restore through the `artifactr` program, and what
// no command of it prints (the content of a page, the waiting Walkr sessions) read on the computer that holds the store.
// Which computer that is, is the key `remote` of artifactr's own configuration, read anew for each call as artifactr
// does. Then the read goes over ssh with artifactr's own options.

import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import type { EpochMs } from "@earendil-works/pi-roam/v1";
import type { StoredPage, WalkrSession } from "./own.ts";
import { READER } from "./reader.ts";
import { type Ran, type RunLimits, run, StoreFailure } from "./run.ts";
import { SERVR_MARKS } from "./servr-marks.ts";

/** Past artifactr's own limit for an ssh call (30 s), so its own words come first. */
const CLI: RunLimits = { timeoutMs: 40_000, maxBytes: 16 * 1024 * 1024 };

/** The time of a read on the computer that holds the store. */
const READ_MS = 30_000;

/** The most bytes of a page: what artifactr takes at an upload. */
const PAGE_MAX = 10 * 1024 * 1024;

/** The most bytes of a Markdown page, which the page itself draws: as the Files plugin's text. */
const MARKDOWN_MAX = 1024 * 1024;

/** The stored pages, newest first. `program`: the configured path of artifactr. */
export async function storedPages(program: string | undefined): Promise<StoredPage[]> {
	const entries = parsed(await artifactr(program, ["--json", "list"]));
	if (!Array.isArray(entries)) throw new StoreFailure("unreadable");
	return entries.map(pageOf);
}

/** Moves page `slug` to the archive or back; settles once artifactr said that it did. */
export async function setArchived(program: string | undefined, slug: string, archived: boolean): Promise<void> {
	const [command, done] = archived ? ["archive", "archived"] : ["restore", "restored"];
	const stdout = await artifactr(program, [command, "--", slug]);
	if (!stdout.toString("utf8").split("\n").includes(`${done}: ${slug}`)) throw new StoreFailure("unreadable");
}

/** The content of page `slug` of type `type`, as it was uploaded. */
export async function contentOf(slug: string, type: "html" | "markdown"): Promise<string> {
	const limit = type === "html" ? PAGE_MAX : MARKDOWN_MAX;
	return (await read(await remoteHost(), READER, ["page", slug, String(limit)], limit + 1)).toString("utf8");
}

/** The Walkr sessions that wait for the owner, newest first: this machine's, and those of artifactr's `remote`. */
export async function waitingSessions(): Promise<WalkrSession[]> {
	const remote = await remoteHost();
	const hosts = remote === null ? [null] : [null, remote];
	const found = await Promise.all(
		hosts.map(async (host) => sessionsOf(parsed(await read(host, READER, ["walkr"], CLI.maxBytes)), host)),
	);
	return found.flat().sort((a, b) => (b.created ?? 0) - (a.created ?? 0));
}

/** The slugs of the pages that the owner has not opened yet, by servr's own rule; `null`: servr keeps no count there. */
export async function unopenedPages(): Promise<string[] | null> {
	return slugsOf(await read(await remoteHost(), SERVR_MARKS, ["unopened"], CLI.maxBytes));
}

/** Marks page `slug` as opened in servr; answers what `unopenedPages` does after it. */
export async function markOpened(slug: string): Promise<string[] | null> {
	return slugsOf(await read(await remoteHost(), SERVR_MARKS, ["opened", slug], CLI.maxBytes));
}

/** What `artifactr ARGS` prints. */
async function artifactr(program: string | undefined, args: readonly string[]): Promise<Buffer> {
	const places = program === undefined ? ["artifactr", join(homedir(), ".local/bin/artifactr")] : [program];
	for (const [at, place] of places.entries()) {
		try {
			return output(await run(place, args, CLI));
		} catch (error) {
			const missing = error instanceof StoreFailure && error.failure.why === "no-program";
			if (!missing || at === places.length - 1) throw error;
		}
	}
	throw new StoreFailure("no-program");
}

/**
 * What the Python `program` prints for `args` on `host` (`null`: here). `args` are this plugin's own words and a checked
 * slug. `-B`: it leaves no compiled file beside servr's modules.
 */
async function read(host: string | null, program: string, args: readonly string[], maxBytes: number): Promise<Buffer> {
	const limits = { timeoutMs: READ_MS, maxBytes, input: program };
	const python = ["-I", "-B", "-", ...args];
	const ran =
		host === null
			? await run("python3", python, limits)
			: await run("ssh", [...SSH_OPTIONS, "--", host, ["python3", ...python].join(" ")], limits);
	if (ran.code === 3) throw new StoreFailure("gone");
	if (ran.code === 4) throw new StoreFailure("too-large");
	if (ran.code === 255 && host !== null) throw new StoreFailure("connection", ran.stderr);
	return output(ran);
}

/** The options of artifactr's own ssh call (`cli_shared.py`, `SSH_OPTIONS`): it asks nothing and forwards nothing. */
const SSH_OPTIONS = ["-o", "BatchMode=yes", "-o", "ConnectTimeout=10", "-T", "-a", "-x"];

function output({ code, stdout, stderr }: Ran): Buffer {
	if (code !== 0) throw new StoreFailure("refused", stderr);
	return stdout;
}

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

// What the programs print is checked here, field by field: it comes from another program, often another computer.

function parsed(stdout: Buffer): unknown {
	try {
		return JSON.parse(stdout.toString("utf8"));
	} catch {
		throw new StoreFailure("unreadable");
	}
}

function slugsOf(stdout: Buffer): string[] | null {
	const slugs = parsed(stdout);
	if (slugs === null) return null;
	if (!Array.isArray(slugs) || !slugs.every((slug) => typeof slug === "string")) throw new StoreFailure("unreadable");
	return slugs;
}

function pageOf(entry: unknown): StoredPage {
	if (!isRecord(entry)) throw new StoreFailure("unreadable");
	const { slug, title, repo, fileName, created, expires, archived } = entry;
	const at = timeOf(created);
	if (typeof slug !== "string" || at === null) throw new StoreFailure("unreadable");
	return {
		slug,
		title: textOf(title) ?? "",
		repo: textOf(repo),
		type: typeOf(textOf(fileName) ?? ""),
		created: at,
		// `never`, or a time.
		expires: timeOf(expires),
		archived: archived === true,
	};
}

/** The type of a page by its file name, with the four extensions that artifactr takes. */
function typeOf(fileName: string): StoredPage["type"] {
	if (/\.html?$/i.test(fileName)) return "html";
	return /\.(?:md|markdown)$/i.test(fileName) ? "markdown" : "unknown";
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
