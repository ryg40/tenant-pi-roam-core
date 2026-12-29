// The files of the projects. Every path that this plugin opens is made here: it lies below the folder of the projects,
// and no part of it below that folder is a link, because a link can lead out of it.

import { constants, type Stats } from "node:fs";
import { type FileHandle, lstat, open, readdir, realpath } from "node:fs/promises";
import { extname, join, sep } from "node:path";
import { FILE_BYTES_MAX, type FileRow, type Listed, PROJECT_BYTES_MAX, type ProjectRow } from "./own.ts";

/** The file with the timeline. */
export const PROJECT_FILE = "project.json";

/** The folders of a project whose files show, and the project's own folder. */
const PLACES = ["", "captures", "takes"] as const;

/** The types of the pictures and videos, by the end of the name. */
const TYPES: Readonly<Record<string, string>> = {
	".avif": "image/avif",
	".gif": "image/gif",
	".jpeg": "image/jpeg",
	".jpg": "image/jpeg",
	".png": "image/png",
	".svg": "image/svg+xml",
	".webp": "image/webp",
	".mov": "video/quicktime",
	".mp4": "video/mp4",
	".webm": "video/webm",
};

/** A file that something still writes changes in this time. Until then the page does not get it. */
const QUIET_MS = 2_000;

/** Whether `name` can be the name of one folder or file: no way up, no hidden one, no control character. */
export function isName(name: string): boolean {
	return !name.startsWith(".") && !/[/\\\p{Cc}]/u.test(name) && Buffer.byteLength(name) <= 255 && name.trim() !== "";
}

/** The type of a picture or a video by its name. */
export function typeOf(name: string): string | undefined {
	const ending = extname(name).toLowerCase();
	return Object.hasOwn(TYPES, ending) ? TYPES[ending] : undefined;
}

/** The real path of `parts` below `folder`; `undefined` when a part is no name, is missing, or is a link. */
export async function pathBelow(folder: string, parts: readonly string[]): Promise<string | undefined> {
	if (!parts.every(isName)) return undefined;
	try {
		// The folder itself may be behind a link: the owner chose it.
		const path = join(await realpath(folder), ...parts);
		return (await realpath(path)) === path ? path : undefined;
	} catch {
		return undefined;
	}
}

/** Opens the plain file at `path` to read. The open itself refuses a link, and does not wait for a pipe. */
export async function openPlain(
	path: string,
): Promise<{ readonly handle: FileHandle; readonly stats: Stats } | undefined> {
	const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK).catch(
		() => undefined,
	);
	if (handle === undefined) return undefined;
	const stats = await handle.stat();
	if (stats.isFile()) return { handle, stats };
	await handle.close();
	return undefined;
}

/** The picture or video `file` (`captures/x.png`) of `project`, open; `undefined`: there is none that may show. */
export async function openMedia(folder: string, project: string, file: string) {
	const type = typeOf(file);
	const parts = file.split("/");
	const place = parts.length === 1 ? "" : parts[0];
	if (type === undefined || parts.length > 2 || !PLACES.some((one) => one === place)) return undefined;
	const path = await pathBelow(folder, [project, ...parts]);
	const opened = path === undefined ? undefined : await openPlain(path);
	if (opened === undefined) return undefined;
	if (opened.stats.size <= FILE_BYTES_MAX) return { type, size: opened.stats.size, handle: opened.handle };
	await opened.handle.close();
	return undefined;
}

/** The pictures and videos of the project in `path`, by their paths in it. */
export async function mediaOf(path: string): Promise<readonly FileRow[]> {
	const found = await Promise.all(
		PLACES.map(async (place) => {
			const folder = join(path, place);
			if (place !== "" && !(await lstat(folder).catch(() => undefined))?.isDirectory()) return [];
			const names = (await readdir(folder).catch(() => [])).filter(
				(name) => isName(name) && typeOf(name) !== undefined,
			);
			return await Promise.all(
				names.map(async (name): Promise<FileRow | undefined> => {
					const stats = await lstat(join(folder, name)).catch(() => undefined);
					if (!stats?.isFile() || Math.abs(Date.now() - stats.mtimeMs) < QUIET_MS) return undefined;
					return { file: place === "" ? name : `${place}/${name}`, size: stats.size, changed: stats.mtimeMs };
				}),
			);
		}),
	);
	return found
		.flat()
		.filter((row) => row !== undefined)
		.sort((a, b) => (a.file < b.file ? -1 : 1));
}

/** The projects in `folder`: each folder in it with a `project.json`. A folder that is not there yet has none. */
export async function listProjects(folder: string): Promise<Listed> {
	const shown = folder.endsWith(sep) ? folder.slice(0, -1) : folder;
	try {
		const entries = await readdir(folder, { withFileTypes: true });
		const rows = await Promise.all(
			entries
				.filter((entry) => entry.isDirectory() && isName(entry.name))
				.map((entry) => rowOf(entry.name, join(folder, entry.name, PROJECT_FILE))),
		);
		const projects = rows.filter((row) => row !== undefined).sort((a, b) => b.changed - a.changed);
		return { folder: shown, projects };
	} catch (error) {
		// Trust boundary: an error of the file system is untyped.
		const code = error instanceof Error && "code" in error ? String(error.code) : "";
		return code === "ENOENT" ? { folder: shown, projects: [] } : { folder: shown, projects: [], unreadable: code };
	}
}

/** The row of the project `name` with the file `path`; `undefined`: the folder has no such file. */
async function rowOf(name: string, path: string): Promise<ProjectRow | undefined> {
	const opened = await openPlain(path);
	if (opened === undefined) return undefined;
	try {
		const row = { name, title: "", shots: 0, seconds: 0, changed: opened.stats.mtimeMs };
		if (opened.stats.size > PROJECT_BYTES_MAX) return { ...row, fault: "> 400 KB" };
		try {
			// Trust boundary: an agent or a person writes this file by hand.
			const read: unknown = JSON.parse(await opened.handle.readFile("utf8"));
			const { title, shots } = read as { readonly title?: unknown; readonly shots?: unknown };
			if (!Array.isArray(shots)) return { ...row, fault: "shots" };
			const lengths = shots.map((shot: { readonly seconds?: unknown } | null) => Number(shot?.seconds) || 0);
			const seconds = lengths.reduce((sum, one) => sum + one, 0);
			return { ...row, title: typeof title === "string" ? title : "", shots: shots.length, seconds };
		} catch (error) {
			return { ...row, fault: error instanceof Error ? error.message : String(error) };
		}
	} finally {
		await opened.handle.close();
	}
}
