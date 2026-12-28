// What an owner's page reads and writes: resolving a project folder, listing projects of open hc spaces, and watching
// and saving one project's `.local/NOTES.md`.

import {
	arr,
	bool,
	lit,
	method,
	nullable,
	obj,
	oneOf,
	Server,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { notesPlugin } from "./plugin.ts";

/** Max wire-counted byte length of a note: 500,000 bytes (always fits in one 1 MiB WebSocket message). */
export const NOTE_MAX_BYTES = 500_000;

/**
 * Returns wire-counted bytes when `text` exceeds `NOTE_MAX_BYTES`, else `undefined`. Control characters other than
 * `\b`, `\t`, `\n`, `\f`, `\r` count as 6 bytes; everything else as its UTF-8 bytes.
 */
export function overLimitBytes(text: string): number | undefined {
	if (text.length * 6 <= NOTE_MAX_BYTES) return undefined;
	let bytes = 0;
	for (let i = 0; i < text.length; i++) {
		const code = text.charCodeAt(i);
		if (code < 0x20) {
			bytes += code === 0x08 || code === 0x09 || code === 0x0a || code === 0x0c || code === 0x0d ? 1 : 6;
		} else if (code < 0x80) bytes += 1;
		else if (code < 0x800) bytes += 2;
		else if (
			code >= 0xd800 &&
			code <= 0xdbff &&
			text.charCodeAt(i + 1) >= 0xdc00 &&
			text.charCodeAt(i + 1) <= 0xdfff
		) {
			bytes += 4;
			i += 1;
		} else bytes += 3;
	}
	return bytes > NOTE_MAX_BYTES ? bytes : undefined;
}

/** A folder path on this computer, checked further by `isFolder`. */
export const Folder = str({ min: 1, max: 4_096 });

/** Whether `text` is an absolute folder path without control characters, empty segments, `.`, or `..`. */
export function isFolder(text: string): boolean {
	if (text.length === 0 || text.length > 4_096 || /\p{Cc}/u.test(text)) return false;
	if (text === "/") return true;
	if (!text.startsWith("/")) return false;
	return text
		.slice(1)
		.split("/")
		.every((name) => name !== "" && name !== "." && name !== "..");
}

/** Why reading or writing a note was refused. */
export const RefusalReason = oneOf(
	"not-found",
	"not-directory",
	"project-symlink",
	"local-symlink",
	"local-not-directory",
	"file-symlink",
	"file-not-regular",
	"file-hardlinks",
	"too-large",
	"not-utf8",
	"read-only",
	"gitignore-missing",
	"gitignore-refused",
	"io",
);
export type RefusalReason = Static<typeof RefusalReason>;

/** A valid disk state of `NOTES.md`. `stamp` is the SHA-256 hex digest of its UTF-8 bytes, or `null` when absent. */
export const DiskNote = obj({ exists: bool(), text: str(), stamp: nullable(str()) });
export type DiskNote = Static<typeof DiskNote>;

/** The live state of one project's note on the server. */
export const NoteSnapshot = union([
	obj({ kind: lit("loading") }),
	obj({ kind: lit("ok"), exists: bool(), text: str(), stamp: nullable(str()) }),
	obj({ kind: lit("refused"), reason: RefusalReason, detail: str() }),
]);
export type NoteSnapshot = Static<typeof NoteSnapshot>;

/** How a `save` call ended. */
export const SaveResult = union([
	obj({ kind: lit("saved"), stamp: str() }),
	obj({ kind: lit("conflict"), current: DiskNote }),
	obj({ kind: lit("refused"), reason: RefusalReason, detail: str() }),
]);
export type SaveResult = Static<typeof SaveResult>;

/** How resolving a local folder path to its canonical project ended. */
export const ProjectResolution = union([
	obj({ kind: lit("project"), project: str() }),
	obj({ kind: lit("refused"), reason: oneOf("not-found", "not-directory", "io"), detail: str() }),
]);
export type ProjectResolution = Static<typeof ProjectResolution>;

/** One local project found from open hc spaces. */
export const SpaceProject = obj({ project: str(), name: str(), spaces: arr(str()) });
export type SpaceProject = Static<typeof SpaceProject>;

/** The local projects of open hc spaces. */
export const SpacesResult = obj({ projects: arr(SpaceProject), hcAvailable: bool() });
export type SpacesResult = Static<typeof SpacesResult>;

/** Project resolution and open hc space discovery, for owners only. */
export const Notes = notesPlugin.remote("notes", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: {},
	methods: {
		resolve: method(obj({ folder: Folder }), ProjectResolution),
		spaces: method(obj({}), SpacesResult),
	},
});

/**
 * One project's live note and atomic compare-and-swap save, for owners only.
 * `linger: false` closes the server's filesystem watchers as soon as no owner's page holds this project.
 */
export const ProjectNote = notesPlugin.remote(
	"note",
	{
		version: 1,
		params: { project: Folder },
		hostAddress: () => Server(),
		admission: obj({}),
		state: { snapshot: NoteSnapshot },
		methods: {
			save: method(obj({ expected: nullable(str()), text: str({ max: NOTE_MAX_BYTES }) }), SaveResult),
		},
	},
	{ linger: false },
);
