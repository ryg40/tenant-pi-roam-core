// Opens the files that other programs write, read only, after the rules of Herdr's quota rail: a fixed
// list of names, no link below the home folder, only regular files of this user up to a size, only JSON objects.

import { constants, type Stats } from "node:fs";
import { lstat, open, readdir, realpath, stat } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";

/** A JSON object whose members are not known. */
export type Json = { readonly [member: string]: unknown };

/** What a file gives. `refused`: it is there and cannot be read or trusted. */
export type Reading =
	| { readonly kind: "none" }
	| { readonly kind: "refused" }
	| { readonly kind: "read"; readonly value: Json };

/** The slots of the account programs of the kit (`codex-account`). */
export const SLOTS = ["1", "2", "3"] as const;

/** A slot of an account program. */
export type Slot = (typeof SLOTS)[number];

/** The reading of a file that is not there. */
export const NONE: Reading = { kind: "none" };

const REFUSED: Reading = { kind: "refused" };

/** The folder in which the footers of the kit share their readings. */
export const SHARED = [".cache", "claude-pi-footer"];

/** The reading `name` of the footers. */
export function readShared(home: string, name: string): Promise<Reading> {
	return readJson(home, SHARED, name);
}

/** Whether there is a reading here with one of the names `readings`, also an old one. */
export async function hasReadings(home: string, readings: readonly RegExp[]): Promise<boolean> {
	const names = await readdir(join(home, ...SHARED)).catch(() => []);
	return names.some((name) => readings.some((reading) => reading.test(name)));
}

const PREFERENCES = [".local", "state", "tenant-pi", "quota-meters"];
const PREFERENCE_LIMIT = 1024;
const ENABLED = /^\s*\{\s*"enabled"\s*:\s*true\s*\}\s*$/;

/** Whether the owner lets the meter of a slot show (`codex-account activate`). */
export type Shows = (service: string, slot: Slot) => Promise<boolean>;

/** The owner's choice of the meters. No file means yes; a file or a folder that others could write means no. */
export async function meters(home: string): Promise<Shows> {
	const folder = (await isOwnHome(home)) ? await checkFolder(home, PREFERENCES, isPrivateFolder) : "refused";
	return async (service, slot) => {
		if (folder !== "ok") return folder === "none";
		const path = join(home, ...PREFERENCES, `${service}-${slot}.json`);
		const text = await readText(path, PREFERENCE_LIMIT, (info) => (info.mode & 0o7177) === 0);
		return text.kind === "none" || (text.kind === "text" && ENABLED.test(text.text));
	};
}

async function isOwnHome(home: string): Promise<boolean> {
	try {
		return isAbsolute(home) && (await realpath(home)) === resolve(home) && isPrivateFolder(await stat(home));
	} catch {
		return false;
	}
}

/** Whether it is a folder; a link is none. */
export const isFolder = (info: Stats) => info.isDirectory();
const isPrivateFolder = (info: Stats) => info.isDirectory() && isOwn(info) && (info.mode & 0o022) === 0;
const isOwn = (info: Stats) => info.uid === process.geteuid?.();

/** Checks each folder below the home folder; a link is no folder. */
export async function checkFolder(
	home: string,
	parts: readonly string[],
	good: (info: Stats) => boolean,
): Promise<"ok" | "none" | "refused"> {
	let path = home;
	for (const part of parts) {
		path = join(path, part);
		try {
			if (!good(await lstat(path))) return "refused";
		} catch (error) {
			return isMissing(error) ? "none" : "refused";
		}
	}
	return "ok";
}

const LIMIT = 64 * 1024;

/** The JSON object in the file `name` of `folder` below the home folder. */
export async function readJson(home: string, folder: readonly string[], name: string, limit = LIMIT): Promise<Reading> {
	const place = await checkFolder(home, folder, isFolder);
	if (place !== "ok") return { kind: place };
	const text = await readText(join(home, ...folder, name), limit, () => true);
	if (text.kind !== "text") return text;
	try {
		const value: unknown = JSON.parse(text.text);
		return isObject(value) ? { kind: "read", value } : REFUSED;
	} catch {
		return REFUSED;
	}
}

type Text = { readonly kind: "none" | "refused" } | { readonly kind: "text"; readonly text: string };

/** The text of a regular file of this user with one name. `O_NONBLOCK`: the open of a pipe does not wait. */
async function readText(path: string, limit: number, good: (info: Stats) => boolean): Promise<Text> {
	try {
		await using file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
		const info = await file.stat();
		if (!info.isFile() || info.nlink !== 1 || !isOwn(info) || !good(info)) return { kind: "refused" };
		const { bytesRead, buffer } = await file.read(Buffer.alloc(limit + 1));
		if (bytesRead > limit) return { kind: "refused" };
		return { kind: "text", text: new TextDecoder("utf-8", { fatal: true }).decode(buffer.subarray(0, bytesRead)) };
	} catch (error) {
		return { kind: isMissing(error) ? "none" : "refused" };
	}
}

/** `value` as an object; one without members when it is something else. */
export function json(value: unknown): Json {
	return isObject(value) ? value : {};
}

/** Whether `value` is a JSON object. */
export function isObject(value: unknown): value is Json {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isMissing(error: unknown): boolean {
	return error instanceof Error && "code" in error && error.code === "ENOENT";
}
