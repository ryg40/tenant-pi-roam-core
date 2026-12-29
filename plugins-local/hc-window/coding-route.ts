// Addresses in Coding. A project follows the space, never the terminal that happens to lead it today.

import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { homePath, plugin } from "@earendil-works/pi-roam/v1/web";
import { spaceSegments } from "./hold.ts";
import type { Project } from "./projects.ts";

/** The project-chat contract of tenant.hc-chat. The terminal is the start time, or "" if not known. */
export const ProjectChat = plugin("tenant.hc-chat").component<{
	readonly address: string;
	readonly terminal: string;
	readonly name: string;
	readonly space: string;
	readonly program: string;
	readonly role: string;
	readonly current: boolean;
	readonly ended?: boolean;
	readonly before?: Project["before"];
}>("project-chat");

type DrawerProps = {
	readonly space: string;
	readonly agent?: { readonly address: string; readonly created: number };
	readonly shells: readonly { readonly address: string; readonly created: number; readonly name: string }[];
};
export const TerminalDrawer = plugin("tenant.hc-terminal").component<DrawerProps>("drawer");

type ThreadProps = {
	readonly space: string;
	readonly name: string;
	readonly machine: string | null;
	readonly folder: string;
	readonly hasCoordinator: boolean;
	/** Configured program id and session. For Pi, give the absolute session file path: an id can ask to fork. */
	readonly resume?: { readonly program: string; readonly session: string };
	readonly onStarted: (address: string) => void;
};
export const ThreadStart = plugin("tenant.hc-start").component<ThreadProps>("thread-start");

/** The start of Coding and the list when the title bar's Commandr is ambiguous. */
export const startPath = homePath([], CodingApp);
export const inboxPath = homePath(["~list"], plugin("tenant.hc-chat").app("chat"));

/** A link in the rail. A worker or a notice names the terminal itself. */
export const projectPath = (space: string) => homePath(["~hc", "p", ...spaceSegments(space)], CodingApp);
export const newPath = (space: string) => homePath(["~hc", "n", ...spaceSegments(space)], CodingApp);
export const agentPath = (address: string) => homePath(["~hc", "t", ...address.split("/")], CodingApp);
export const terminalPath = (address: string) =>
	homePath(address.split("/"), plugin("tenant.hc-terminal").app("terminal"));

/** The part after `~hc`. Compare project ids as written by spaceSegments: a space can have any name. */
export function codingTarget([root, kind, ...parts]: readonly string[]) {
	if (root !== "~hc") return undefined;
	const id = parts.join("/");
	if (kind === "commandr" && parts.length === 0) return { kind } as const;
	if ((kind === "p" || kind === "n") && id !== "") return { kind, id } as const;
	if (kind === "t" && (parts.length === 1 || parts.length === 2)) return { kind, id } as const;
	return undefined;
}
