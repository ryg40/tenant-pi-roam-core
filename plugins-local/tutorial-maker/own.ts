// What an owner's page asks the server: the list of the projects, and one project with its file, its pictures and videos,
// the save, and the addresses at which the browser reads and sends files.

import {
	arr,
	lit,
	method,
	nullable,
	num,
	obj,
	oneOf,
	opt,
	Server,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { makerPlugin } from "./plugin.ts";

/** The largest `project.json` in bytes. A message to the server holds 1 MiB, and the text can grow on its way. */
export const PROJECT_BYTES_MAX = 400_000;

/** The largest picture or video that the page shows. */
export const FILE_BYTES_MAX = 1024 * 1024 * 1024;

/** The largest picture or video that takes the place of the headshot. */
export const HOST_BYTES_MAX = 200 * 1024 * 1024;

/** The ends of the names of the files that can take the place of the headshot. */
export const HOST_ENDINGS = ["png", "jpg", "jpeg", "webp", "gif", "avif", "mp4", "webm", "mov"] as const;

/** The name of a project: the name of its folder. */
const Name = str({ min: 1, max: 255 });

/** A project in the list. `fault`: its file cannot be read as one. */
export const ProjectRow = obj({
	name: str(),
	title: str(),
	shots: num(),
	seconds: num(),
	changed: num(),
	fault: opt(str()),
});

/** A project in the list. */
export type ProjectRow = Static<typeof ProjectRow>;

/** The projects, the last changed one first, and the folder that they are in. */
export const Listed = obj({ folder: str(), projects: arr(ProjectRow), unreadable: opt(str()) });

/** The projects, the last changed one first, and the folder that they are in. */
export type Listed = Static<typeof Listed>;

/** How the start of a new project ended. */
export const Created = union([
	obj({ kind: lit("created"), name: str() }),
	obj({ kind: lit("refused"), why: oneOf("name", "exists", "io"), detail: str() }),
]);

/** How the start of a new project ended. */
export type Created = Static<typeof Created>;

/** Why there is no text of a `project.json`. */
const NoText = oneOf("gone", "too-large", "not-text", "io");

/**
 * `project.json` as it is on the disk. `stamp` is the SHA-256 of its bytes. `turn` rises with each version that the
 * server saw or wrote: a page can tell a late message about an older version from a new change.
 */
export const Disk = union([
	obj({ kind: lit("loading") }),
	obj({ kind: lit("text"), turn: num(), stamp: str(), text: str() }),
	obj({ kind: lit("none"), turn: num(), why: NoText }),
]);

/** `project.json` as it is on the disk. */
export type Disk = Static<typeof Disk>;

/** A picture or a video of the project by its path in the folder. Another `changed` or `size` is another content. */
export const FileRow = obj({ file: str(), size: num(), changed: num() });

/** A picture or a video of the project. */
export type FileRow = Static<typeof FileRow>;

/** How a save ended. `conflict`: the file is not the one that the page started from, and nothing was written. */
export const Saved = union([
	obj({ kind: lit("saved"), turn: num(), stamp: str() }),
	obj({ kind: lit("conflict") }),
	obj({ kind: lit("refused"), why: oneOf("too-large", "no-folder", "io"), detail: str() }),
]);

/** How a save ended. */
export type Saved = Static<typeof Saved>;

/** The projects, for owners only. */
export const Projects = makerPlugin.remote("projects", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	methods: {
		/** The projects now. */
		list: method(obj({}), Listed),
		/** Makes a project from the template in a new folder. */
		create: method(obj({ name: str({ max: 255 }) }), Created),
	},
});

/** One project, for owners only. The server looks at its folder only while a page holds it. */
export const Project = makerPlugin.remote(
	"project",
	{
		version: 1,
		params: { name: Name },
		hostAddress: () => Server(),
		admission: obj({}),
		state: {
			/** The folder on this computer. */
			path: str(),
			disk: Disk,
			files: arr(FileRow),
		},
		methods: {
			/** Writes `text` when the file still has the stamp `expected`; `null`: when there is no file. */
			save: method(obj({ expected: nullable(str()), text: str({ max: PROJECT_BYTES_MAX }) }), Saved),
			/** The address of each file, for the pictures and players of this sign-in, good for a day. */
			addresses: method(obj({ files: arr(str()) }), arr(obj({ file: str(), url: str() }))),
			/** The address for one `PUT` of a new headshot, and the name that it gets in the folder. */
			host: method(obj({ ending: oneOf(...HOST_ENDINGS) }), obj({ file: str(), url: str() })),
		},
	},
	{ linger: false },
);
