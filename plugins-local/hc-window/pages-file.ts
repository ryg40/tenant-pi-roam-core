// The config file of this plugin, `tenant.hc-window.json`: the order of the pages in the right rail. Pi reads the file
// and tells of each change; a save writes it here, because Pi Roam itself never writes a config file.

import { randomUUID } from "node:crypto";
import { constants, type Stats } from "node:fs";
import { access, lstat, mkdir, open, readFile, realpath, rename, rm, stat } from "node:fs/promises";
import { dirname } from "node:path";
import { checkValue, obj, opt, union } from "@earendil-works/pi-roam/v1";
import { type ConfigState, defineConfigFile, type LayerRead } from "@earendil-works/pi-roam/v1/server";
import { listsFromOld, NO_LISTS, type NotSaved, OldPageLists, PageLists, type SavedPages } from "./page-lists.ts";
import { hcWindowPlugin } from "./plugin.ts";

/** Who reports to `pi-roam config check` how the file was taken. */
export const REPORTER = hcWindowPlugin.id("pages-keeper");

const StoredPages = union([PageLists, OldPageLists]);

type StoredPages = PageLists | OldPageLists;

/** Open: a key that this version does not know is no fault, and stays in the file. */
const Settings = obj({ pages: opt(StoredPages) }, { open: true });

type Written = { readonly pages?: StoredPages | undefined };

/** The state of the file. */
export type PagesState = ConfigState<Written, Written>;

/** The plugin's config file. */
export const WindowFile = defineConfigFile({
	name: "tenant.hc-window.json",
	format: "jsonc",
	schema: Settings,
	display: {
		"/pages/roam": "value",
		"/pages/servr": "value",
		"/pages/other": "value",
		"/pages/active": "value",
		"/pages/inactive": "value",
	},
	reporters: [REPORTER],
});

/** What the file says: the administrator's lists before those of the Pi, else none. */
export function savedOf({ layers, problems }: PagesState): SavedPages {
	const admin = writtenIn(layers.admin)?.pages;
	const chosen = admin ?? writtenIn(layers.pi)?.pages;
	// Stored config file format: older files store `active` instead of the three sections.
	const lists = chosen === undefined ? NO_LISTS : "active" in chosen ? listsFromOld(chosen) : chosen;
	return {
		lists,
		fixed: admin !== undefined,
		fault: faultIn(problems) ?? null,
	};
}

/** The first fault, in Pi's words, which never quote the file. */
export function faultIn(problems: PagesState["problems"]): string | undefined {
	// While nobody watches the files, each one is still read at an apply: that is no fault of a file.
	const wrong = problems.find(({ kind }) => kind !== "watching");
	if (wrong === undefined) return undefined;
	return wrong.at === undefined || wrong.at === "" ? wrong.text : `${wrong.at}: ${wrong.text}`;
}

/** What a layer says; the last good text of one that cannot be read now. */
function writtenIn(layer: LayerRead<Written>): Written | undefined {
	if (layer.kind === "absent") return undefined;
	return layer.kind === "read" ? layer.value : layer.held?.value;
}

/** Why a save did not write. */
export class NoSave extends Error {
	readonly why: NotSaved;
	readonly detail: string;

	constructor(why: NotSaved, detail: string) {
		super(`${why}: ${detail}`);
		this.why = why;
		this.detail = detail;
	}
}

/**
 * Writes `lists` into the file at `path` and leaves everything else in it as it is, also the comments. A reader sees the
 * old text or the new one, never half of it. A link stays a link: the file that it names is written. The new file has the
 * owner, the group and the mode of the old one; when it cannot get them, the old one stays.
 */
export async function writeLists(path: string, lists: PageLists): Promise<void> {
	try {
		const old = await oldAt(path);
		const text = withLists(old === undefined ? "" : textOf(await readFile(old.target)), lists);
		if (old === undefined) await mkdir(dirname(path), { recursive: true, mode: 0o700 });
		await replace(old?.target ?? path, text, old?.stats);
	} catch (error) {
		if (error instanceof Error && "code" in error && typeof error.code === "string")
			throw new NoSave("unwritable", `${error.code}, ${path}`);
		throw error;
	}
}

/** The file that `path` leads to, which this process may write; none: there is nothing at `path`. */
async function oldAt(path: string): Promise<{ readonly target: string; readonly stats: Stats } | undefined> {
	const isThere = await lstat(path).then(
		() => true,
		(error: NodeJS.ErrnoException) => {
			if (error.code === "ENOENT") return false;
			throw error;
		},
	);
	if (!isThere) return undefined;
	const target = await realpath(path);
	const stats = await stat(target);
	// A rename asks only the folder. A file that its owner made read only stays as it is, and `access` lets root write it.
	if ((stats.mode & 0o222) === 0) throw new NoSave("unwritable", `read only, ${path}`);
	await access(target, constants.W_OK);
	return { target, stats };
}

async function replace(target: string, text: string, old: Stats | undefined): Promise<void> {
	const fresh = `${target}.${randomUUID()}.tmp`;
	try {
		const file = await open(fresh, "wx", 0o600);
		try {
			await file.writeFile(text);
			if (old !== undefined) {
				const { uid, gid } = await file.stat();
				if (uid !== old.uid || gid !== old.gid) await file.chown(old.uid, old.gid);
				await file.chmod(old.mode & 0o777);
			}
			await file.sync();
		} finally {
			await file.close();
		}
		await rename(fresh, target);
	} catch (error) {
		await rm(fresh, { force: true });
		throw error;
	}
}

function textOf(bytes: Uint8Array): string {
	try {
		return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
	} catch {
		throw new NoSave("fault", "not UTF-8");
	}
}

/** A string literal, or a `//` comment to the end of its line: the comments of Pi's `jsonc`. */
const COMMENTS = /"(?:\\.|[^"\\])*"|\/\/[^\n]*/g;

/** A string literal, or a comma before a closing bracket. */
const TRAILING_COMMAS = /"(?:\\.|[^"\\])*"|,(?=\s*[}\]])/g;

/** `text` with what `pattern` finds beside the string literals as spaces, so each place in it stays the same. */
const blanked = (text: string, pattern: RegExp) =>
	text.replace(pattern, (part) => (part.startsWith('"') ? part : " ".repeat(part.length)));

/** The text of a config file with `lists` as its member `pages`. */
export function withLists(text: string, lists: PageLists): string {
	const value = `"pages": ${JSON.stringify(lists, null, "\t").replaceAll("\n", "\n\t")}`;
	if (text.trim() === "") return `{\n\t${value}\n}\n`;
	const uncommented = blanked(text, COMMENTS);
	const json = blanked(uncommented, TRAILING_COMMAS);
	checkText(json);
	const { members, end } = membersOf(json);
	// Of two members with one name, the last one counts.
	const old = members.findLast(({ key }) => key === "pages");
	if (old !== undefined) {
		if (text.slice(old.from, old.to) !== uncommented.slice(old.from, old.to)) throw new NoSave("comment", "");
		return text.slice(0, old.from) + value + text.slice(old.to);
	}
	const last = members.at(-1)?.to;
	const needsComma = last !== undefined && !uncommented.slice(last, end).includes(",");
	const before = needsComma ? `${text.slice(0, last)},${text.slice(last, end)}` : text.slice(0, end);
	return `${before.trimEnd()}\n\t${value}\n${text.slice(end)}`;
}

/** Refuses a text with a fault: what the person meant there is not known. */
function checkText(json: string): void {
	let value: unknown;
	try {
		value = JSON.parse(json);
	} catch {
		// The words of the parser quote the file.
		throw new NoSave("fault", "not valid JSON");
	}
	const wrong = checkValue(Settings, value);
	if (wrong !== undefined) throw new NoSave("fault", wrong);
}

/** A member of the outer object: from its name to the end of its value. */
type Member = { readonly key: string; readonly from: number; readonly to: number };

/** The members of the outer object of a valid JSON text, and the place of its closing bracket. */
function membersOf(json: string): { readonly members: readonly Member[]; readonly end: number } {
	const members: Member[] = [];
	let depth = 0;
	let open: { readonly key: string; readonly from: number } | undefined;
	const close = (at: number) => {
		if (open !== undefined) members.push({ ...open, to: json.slice(0, at).trimEnd().length });
		open = undefined;
	};
	for (const { 0: token, index } of json.matchAll(/"(?:\\.|[^"\\])*"|[{}[\],]/g)) {
		if (token.startsWith('"')) {
			if (depth === 1) open ??= { key: JSON.parse(token) as string, from: index };
		} else if (token === ",") {
			if (depth === 1) close(index);
		} else if (token === "{" || token === "[") depth++;
		else if (--depth === 0) {
			close(index);
			return { members, end: index };
		}
	}
	return { members, end: json.length };
}
