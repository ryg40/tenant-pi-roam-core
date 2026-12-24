// The addresses: `/?app=tenant.worktrees.worktrees` has the known projects, and `/-/~folder/<path>?app=…` the worktrees
// of the project that holds the folder. And the addresses of the pages that this one links to.

import { plugin } from "@earendil-works/pi-roam/v1";
import { Apps, homePath, type RouteShape, useRegistry } from "@earendil-works/pi-roam/v1/web";
import { worktreesPlugin } from "./plugin.ts";

/** The page. */
export const WorktreesApp = worktreesPlugin.app("worktrees");

/** The page's piece of the address: a folder, or `null` for the projects. */
export const folderRoute: RouteShape<string | null> = {
	parse: ([first, ...rest]) => {
		if (first === undefined) return { value: null, inner: [] };
		const folder = `/${rest.join("/")}`;
		// Anyone can write an address.
		return first === "~folder" && isFolder(folder) ? { value: folder, inner: [] } : undefined;
	},
	format: (folder) => (folder === null ? [] : ["~folder", ...folder.slice(1).split("/")]),
};

/** Whether `text` is a whole path without `.`, `..` or a slash at its end. */
export function isFolder(text: string): boolean {
	const names = text.slice(1).split("/");
	return (
		text.startsWith("/") &&
		text.length <= 4096 &&
		!text.includes("\0") &&
		names.every((name) => name !== "" && name !== "." && name !== "..")
	);
}

/** The address of the project that holds `folder`; `null`: of the projects. */
export function pathTo(folder: string | null): string {
	return homePath(folderRoute.format(folder), WorktreesApp);
}

const START = plugin("tenant.hc-start").app("start");
const FILES = plugin("tenant.hc-files").app("files");
const TERMINAL = plugin("tenant.hc-terminal").app("terminal");

/** The addresses of the pages of other plugins; `undefined` for a plugin that this Pi does not run. */
export function useOtherPages() {
	const apps = useRegistry(Apps);
	const has = (app: string) => apps?.byId.has(app) === true;
	return {
		/** The form that starts a program in a terminal, with `folder` filled in. */
		start: has(START) ? (folder: string) => homePath(folderRoute.format(folder), START) : undefined,
		/** The terminals in `folder`, each with its files: that page reads the folder of a live terminal only. */
		files: has(FILES) ? (folder: string) => homePath(folderRoute.format(folder), FILES) : undefined,
		terminal: has(TERMINAL) ? (address: string) => homePath([address], TERMINAL) : undefined,
	};
}
