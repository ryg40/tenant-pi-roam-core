// The page's addresses. The terminal comes first, and after a `-` what of its folder is shown:
//   /-/t7                               the changes against the head commit
//   /-/t7/-/changes/base/src/a.ts       one file's changes against the integration branch
//   /-/t7/-/files/src                   the folder `src`
//   /-/t7/-/file/src/a.ts               a file; with `line/12` in place of `file`, at its line 12
//   /-/t7/-/timeline                    the prompts
//   /-/~folder/home/me/work             the terminals that work in the folder `/home/me/work`, to choose one
// each with `?app=tenant.hc-files.files`. Without a terminal the page lists the terminals.

import { plugin } from "@earendil-works/pi-roam/v1";
import { Apps, homePath, type RouteShape, useRegistry } from "@earendil-works/pi-roam/v1/web";
import { type Against, isAddress } from "./own.ts";
import { hcFilesPlugin } from "./plugin.ts";

/** The Files page. */
export const FilesApp = hcFilesPlugin.app("files");

/** What of a folder is shown. A path of `""` is none for the changes, and the root for the files. */
export type Shown =
	| { readonly kind: "changes"; readonly against: Against; readonly path: string }
	| { readonly kind: "files"; readonly path: string }
	| { readonly kind: "file"; readonly path: string; readonly line: number | undefined }
	| { readonly kind: "timeline" };

/** The terminal of the page and what of it is shown, or the list of terminals: all, or those in one folder. */
export type FilesRoute =
	| { readonly kind: "terminal"; readonly address: string; readonly shown: Shown }
	| { readonly kind: "terminals"; readonly folder: string | null };

/** What a terminal shows first. */
export const FIRST: Shown = { kind: "changes", against: "head", path: "" };

/** Between the terminal and what is shown: no part of an address of hc starts with it. */
const THEN = "-";

/** Before a folder: no address of hc starts with it. */
const FOLDER = "~folder";

const AGAINST: readonly Against[] = ["index", "head", "base"];

/** The page's own part of its address. */
export const filesRoute: RouteShape<FilesRoute> = {
	parse: (segments) => {
		if (segments.length === 0) return { value: { kind: "terminals", folder: null }, inner: [] };
		if (segments[0] === FOLDER) {
			const folder = `/${segments.slice(1).join("/")}`;
			return isFolder(folder) ? { value: { kind: "terminals", folder }, inner: [] } : undefined;
		}
		const then = segments.indexOf(THEN);
		const address = segments.slice(0, then === -1 ? undefined : then).join("/");
		const shown = then === -1 ? FIRST : shownOf(segments.slice(then + 1));
		return isAddress(address) && shown !== undefined
			? { value: { kind: "terminal", address, shown }, inner: [] }
			: undefined;
	},
	format: (route) => {
		if (route.kind === "terminal") return [...route.address.split("/"), THEN, ...segmentsOf(route.shown)];
		return route.folder === null ? [] : [FOLDER, ...route.folder.slice(1).split("/")];
	},
};

/** Whether `text` is a whole path without `.`, `..` or a slash at its end. Anyone can write an address. */
function isFolder(text: string): boolean {
	return (
		text.length <= 4096 &&
		!text.includes("\0") &&
		text
			.slice(1)
			.split("/")
			.every((name) => name !== "" && name !== "." && name !== "..")
	);
}

function shownOf([kind, ...rest]: readonly string[]): Shown | undefined {
	switch (kind) {
		case "changes": {
			const against = AGAINST.find((each) => each === rest[0]);
			return against === undefined ? undefined : { kind, against, path: rest.slice(1).join("/") };
		}
		case "files":
			return { kind, path: rest.join("/") };
		case "file":
			return rest.length === 0 ? undefined : { kind, path: rest.join("/"), line: undefined };
		case "line": {
			const [line = "", ...path] = rest;
			if (!/^[1-9]\d{0,8}$/.test(line) || path.length === 0) return undefined;
			return { kind: "file", path: path.join("/"), line: Number(line) };
		}
		case "timeline":
			return rest.length === 0 ? { kind } : undefined;
		default:
			return undefined;
	}
}

function segmentsOf(shown: Shown): string[] {
	const path = shown.kind === "timeline" || shown.path === "" ? [] : shown.path.split("/");
	switch (shown.kind) {
		case "changes":
			return ["changes", shown.against, ...path];
		case "files":
			return ["files", ...path];
		case "file":
			return shown.line === undefined ? ["file", ...path] : ["line", `${shown.line}`, ...path];
		case "timeline":
			return ["timeline"];
	}
}

/** The path of the page: `shown` of the terminal `address`, or the list of terminals. */
export const filesPath = (address: string | null, shown: Shown = FIRST) =>
	homePath(
		filesRoute.format(address === null ? { kind: "terminals", folder: null } : { kind: "terminal", address, shown }),
		FilesApp,
	);

/** The page of a terminal in the plugin `tenant.hc-terminal`, by its address; `undefined` when this Pi does not have it. */
export function useTerminalPath(): ((address: string) => string) | undefined {
	const app = plugin("tenant.hc-terminal").app("terminal");
	return useRegistry(Apps)?.byId.has(app) ? (address) => homePath(address.split("/"), app) : undefined;
}
