// The page's address: `/?app=tenant.notes.notes` (last opened note, else open hc space projects),
// `/-/~choose?app=tenant.notes.notes` (open hc space projects without jumping to the last note),
// `/-/~folder/<path>?app=tenant.notes.notes` (one project's note), or `/-/~remote/<machine>[/<path>]?app=...`
// (explaining that Notes works only with folders on this computer).

import { homePath, type RouteShape } from "@earendil-works/pi-roam/v1/web";
import { isFolder } from "./own.ts";
import { notesPlugin } from "./plugin.ts";

/** The Notes page. */
export const NotesApp = notesPlugin.app("notes");

/** What the address selects. */
export type NotesRoute =
	| { readonly kind: "default" }
	| { readonly kind: "choose" }
	| { readonly kind: "folder"; readonly folder: string }
	| { readonly kind: "remote"; readonly machine: string; readonly folder: string };

/** The page's own piece of the address. */
export const notesRoute: RouteShape<NotesRoute> = {
	parse: ([first, ...rest]) => {
		if (first === undefined) return { value: { kind: "default" }, inner: [] };
		if (first === "~choose") return rest.length === 0 ? { value: { kind: "choose" }, inner: [] } : undefined;
		if (first === "~folder") {
			const folder = `/${rest.join("/")}`;
			return isFolder(folder) ? { value: { kind: "folder", folder }, inner: [] } : undefined;
		}
		if (first === "~remote") {
			const [machine = "", ...path] = rest;
			if (machine === "" || machine === "." || machine === ".." || /\p{Cc}/u.test(machine)) return undefined;
			const folder = path.length === 0 ? "" : `/${path.join("/")}`;
			if (folder !== "" && !isFolder(folder)) return undefined;
			return { value: { kind: "remote", machine, folder }, inner: [] };
		}
		return undefined;
	},
	format: (route) => {
		switch (route.kind) {
			case "default":
				return [];
			case "choose":
				return ["~choose"];
			case "folder":
				return route.folder === "/" ? ["~folder"] : ["~folder", ...route.folder.slice(1).split("/")];
			case "remote":
				return route.folder === "" || route.folder === "/"
					? ["~remote", route.machine]
					: ["~remote", route.machine, ...route.folder.slice(1).split("/")];
		}
	},
};

/** Full page path for `route`. */
export function pathTo(route: NotesRoute): string {
	return homePath(notesRoute.format(route), NotesApp);
}

/** Short display name of a project folder: its last segment, or `/` for root. */
export function nameOf(project: string): string {
	return project === "/" ? project : project.slice(project.lastIndexOf("/") + 1);
}
