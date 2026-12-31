// The pages of this fork that the window links to: in the right rail, and for the folder of a terminal. A page shows only
// while its plugin is installed on the Pi.

import { plugin } from "@earendil-works/pi-roam/v1";
import { Apps, homePath, type RegisteredApp, usePageSlot, useRegistry } from "@earendil-works/pi-roam/v1/web";
import { useCallback, useMemo } from "react";
import { PagesWithoutEntry, TeamApp, WindowApp } from "./hold.ts";
import type { Space, Terminal } from "./own.ts";

/** The page that starts a new terminal or agent. */
const START = "tenant.hc-start.start";

/**
 * The pages of the `tenant.*` plugins of this Pi, by id: the order of `tenant.bar`'s own menu. Not the window itself, and
 * not the team, which has its own link above them, and no page that says that it has nothing to show here.
 */
export function usePages(): readonly RegisteredApp[] {
	const apps = useRegistry(Apps)?.byId;
	const [without] = usePageSlot(PagesWithoutEntry);
	return useMemo(
		() =>
			[...(apps?.values() ?? [])]
				.map(({ value }) => value)
				.filter(
					({ id }) => id.startsWith("tenant.") && id !== WindowApp && id !== TeamApp && without[id] === undefined,
				)
				.sort((a, b) => (a.id < b.id ? -1 : 1)),
		[apps, without],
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
	return useRegistry(Apps)?.byId.has(ROLES) ? rolesPath : undefined;
}

/**
 * The page of a space in `tenant.hc-roles`, which reads the parts of the id as they stand. An address refuses the parts
 * "", "." and "..": a space with one of them has no page there, and the link leads to the address of the list.
 */
export function rolesPath(space: string): string {
	const parts = space.split("/");
	return homePath(parts.some((part) => /^\.{0,2}$/.test(part)) ? [] : parts, ROLES);
}

const FILES = plugin("tenant.hc-files").app("files");
const TODOS = plugin("tenant.todos").app("todos");

/** The Notes page, when `tenant.notes` is installed on this Pi. */
export const NotesApp = plugin("tenant.notes").app("notes");

/** A page about the folder of a terminal, and its path in this Pi. */
export type FolderPage = { readonly page: "files" | "todos" | "notes"; readonly path: string };

/** Route piece for `tenant.notes` without a usable folder: shows projects without jumping to the last note. */
export const CHOOSE_NOTES: readonly string[] = ["~choose"];

/**
 * The route piece of `tenant.notes` for `space`: `~folder/<path>` for the first live pane with a usable local folder
 * (scanning `spaceTerminals` in tab and pane order, matching `tenant.notes` rather than `space-git.ts` which reads only
 * the first pane of the first tab), `~remote/<machine>[/<path>]` for a space on another computer, or `~choose` for a
 * local space without a usable folder. For a loose terminal, uses that terminal alone.
 */
export function notesPieceFor(
	space: Space,
	terminal: Pick<Terminal, "address" | "folder">,
	spaceTerminals: readonly Pick<Terminal, "address" | "folder">[],
): readonly string[] {
	const list = space.kind === "loose" || spaceTerminals.length === 0 ? [terminal] : spaceTerminals;
	const local = list.find((one) => machineOf(one.address) === undefined && isRoutableFolder(one.folder));
	if (local !== undefined) return folderSegments(local.folder);
	if (list.some((one) => machineOf(one.address) === undefined)) return CHOOSE_NOTES;
	const routed = list.find((one) => isRoutableFolder(one.folder));
	const remote = routed ?? list[0]!;
	const machine = machineOf(remote.address);
	if (machine === undefined || !isRemoteMachine(machine)) return CHOOSE_NOTES;
	return routed !== undefined ? ["~remote", machine, ...pathSegments(routed.folder)] : ["~remote", machine];
}

/**
 * The pages about a terminal's folder that this Pi has. None for a terminal of another machine: these pages know the
 * folders of this one only, and the same path here is another folder. No to-do list or note for a folder that has no
 * address of its own (`isRoutableFolder`).
 */
export function useFolderPages(): (terminal: Terminal) => readonly FolderPage[] {
	const apps = useRegistry(Apps)?.byId;
	return useCallback(
		({ address, folder }: Terminal) => {
			if (machineOf(address) !== undefined) return [];
			const local = isRoutableFolder(folder) ? folderSegments(folder) : undefined;
			return [
				...(apps?.has(FILES) ? [{ page: "files", path: homePath([address], FILES) } as const] : []),
				...(apps?.has(TODOS) && local !== undefined
					? [{ page: "todos", path: homePath(local, TODOS) } as const]
					: []),
				...(apps?.has(NotesApp) && local !== undefined
					? [{ page: "notes", path: homePath(local, NotesApp) } as const]
					: []),
			];
		},
		[apps],
	);
}

/** Route segments for a local folder (`~folder/<path>`), shared by `tenant.todos` and `tenant.notes`. */
function folderSegments(folder: string): readonly string[] {
	return ["~folder", ...pathSegments(folder)];
}

function pathSegments(folder: string): readonly string[] {
	return folder.split("/").filter((name) => name !== "");
}

/** The machine in an address (`laptop/t7`); `undefined` for the local one (same rule as `layout.ts`, server-only). */
export function machineOf(address: string): string | undefined {
	const slash = address.lastIndexOf("/");
	return slash < 0 ? undefined : address.slice(0, slash);
}

/** Whether `machine` can stand in a `~remote/<machine>` route segment (`tenant.notes` `route.ts`). */
function isRemoteMachine(machine: string): boolean {
	return machine !== "" && machine !== "." && machine !== ".." && !machine.includes("/") && !/\p{Cc}/u.test(machine);
}

/**
 * Whether `folder` names a folder path that a route can carry. Not with `.` or `..` (hc names a new terminal's folder
 * as started, `homePath` refuses these, and dropping them would change symlink resolution), not over 4,096 chars or
 * with control characters (`tenant.notes` refuses them), and not marked deleted by Linux/hc.
 */
function isRoutableFolder(folder: string): boolean {
	return (
		folder.startsWith("/") &&
		folder.length <= 4_096 &&
		!/\p{Cc}/u.test(folder) &&
		!/\/\.{1,2}(\/|$)/.test(folder) &&
		!folder.endsWith(" (deleted)")
	);
}
