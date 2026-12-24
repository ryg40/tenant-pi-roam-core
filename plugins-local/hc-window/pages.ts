// The pages of this fork that the window links to: in one menu, and for the folder of a terminal. A page shows only
// while its plugin is installed on the Pi.

import { plugin } from "@earendil-works/pi-roam/v1";
import { Apps, homePath, type RegisteredApp, useRegistry } from "@earendil-works/pi-roam/v1/web";
import { useMemo } from "react";
import { spaceSegments, TeamApp, WindowApp } from "./hold.ts";
import type { Terminal } from "./own.ts";

/** The page that starts a new terminal or agent. */
const START = "tenant.hc-start.start";

/**
 * The pages of the `tenant.*` plugins of this Pi, by id: the order of `tenant.bar`'s own menu. Not the window itself, and
 * not the team and the start page, which have their own links beside the menu.
 */
export function usePages(): readonly RegisteredApp[] {
	const apps = useRegistry(Apps)?.byId;
	return useMemo(
		() =>
			[...(apps?.values() ?? [])]
				.map(({ value }) => value)
				.filter(({ id }) => id.startsWith("tenant.") && id !== WindowApp && id !== TeamApp && id !== START)
				.sort((a, b) => (a.id < b.id ? -1 : 1)),
		[apps],
	);
}

/** The page that starts a terminal, if this Pi has it. */
export function useStartPage(): RegisteredApp | undefined {
	return useRegistry(Apps)?.byId.get(START)?.value;
}

const ROLES = plugin("tenant.hc-roles").app("roles");

/**
 * The path of the page that prepares the handoff of a space's coordinator, if this Pi has it: `tenant.hc-roles` shows
 * what would happen, writes the command into the coordinator's input line, and the person presses Enter there.
 */
export function useHandoffPath(): ((space: string) => string) | undefined {
	return useRegistry(Apps)?.byId.has(ROLES) ? (space) => homePath(spaceSegments(space), ROLES) : undefined;
}

const FILES = plugin("tenant.hc-files").app("files");
const TODOS = plugin("tenant.todos").app("todos");

/** A page about the folder of a terminal, and its path in this Pi. */
export type FolderPage = { readonly page: "files" | "todos"; readonly path: string };

/**
 * The pages about a terminal's folder that this Pi has. None for a terminal of another machine: both pages know the
 * folders of this one only, and the same path here is another folder. No to-do list for a folder that has no address of
 * its own (`hasTodos`).
 */
export function useFolderPages(): (terminal: Terminal) => readonly FolderPage[] {
	const apps = useRegistry(Apps)?.byId;
	return ({ address, folder }) => {
		if (address.includes("/")) return [];
		const names = folder.split("/").filter((name) => name !== "");
		return [
			...(apps?.has(FILES) ? [{ page: "files", path: homePath([address], FILES) } as const] : []),
			...(apps?.has(TODOS) && hasTodos(folder)
				? [{ page: "todos", path: homePath(["~folder", ...names], TODOS) } as const]
				: []),
		];
	};
}

/**
 * Whether the folder of a terminal names a to-do list. Not with a `.` or `..` in it: hc names the folder as the start
 * gave it until it knows the program's, `homePath` refuses these names, and without them it is another folder behind a
 * symbolic link. Not when it is deleted: hc then adds a mark to its path, as Linux does.
 */
function hasTodos(folder: string): boolean {
	return folder.startsWith("/") && !/\/\.{1,2}(\/|$)/.test(folder) && !folder.endsWith(" (deleted)");
}
