// The page's hold of the to-dos, its place in the address, and what it knows of its reader, its connection and the day.

import {
	type Held,
	type Hold,
	homePath,
	PageConnection,
	type Read,
	type RouteShape,
	useHeld,
	useMe,
	useRegistry,
} from "@earendil-works/pi-roam/v1/web";
import { useSyncExternalStore } from "react";
import { dayOf } from "./day.ts";
import { isProject, Todos } from "./own.ts";
import { todosPlugin } from "./plugin.ts";

/** The page of the lists. */
export const TodosApp = todosPlugin.app("todos");

/** The page's piece of the address: nothing (every list), `~folder/<path…>` or `~list/<free name>`. */
export const projectRoute: RouteShape<string | null> = {
	parse: ([first, ...rest]) => {
		if (first === undefined) return { value: null, inner: [] };
		const project = first === "~folder" ? `/${rest.join("/")}` : first === "~list" ? rest.join("/") : "";
		// Anyone can write an address.
		return isProject(project) && project.startsWith("/") === (first === "~folder")
			? { value: project, inner: [] }
			: undefined;
	},
	format: (project) =>
		project === null
			? []
			: project === "/"
				? ["~folder"]
				: project.startsWith("/")
					? ["~folder", ...project.slice(1).split("/")]
					: ["~list", project],
};

/** The address of the list of `project`; `null`: every list. */
export function pathTo(project: string | null): string {
	return homePath(projectRoute.format(project), TodosApp);
}

/** What a list of `project` is called: the last part of a folder, or its free name; `/` is `/`. */
export function nameOf(project: string): string {
	return project === "/" ? project : project.slice(project.lastIndexOf("/") + 1);
}

/** The to-dos as a component holds them for a call. */
export type HeldTodos = Held<typeof Todos, readonly ["todos"]>;

/** Whether the person is an owner. The server decides who may read; this only keeps others from a refused request. */
export function useOwner(): boolean {
	const me = useMe();
	return me?.kind === "person" && me.owner;
}

/** The to-dos for an owner; loading for anyone else. */
export function useTodos<const R extends Read<typeof Todos>>(read: R): Hold<typeof Todos, R> {
	return useHeld(Todos, useOwner() ? {} : undefined, read);
}

/** Whether the page has its connection to Pi: without it, what the page holds is old. */
export function useOnline(): boolean {
	return useRegistry(PageConnection) === "connected";
}

/** How often the page looks whether the day is over: also after a sleep, or in another time zone. */
const DAY_CHECK_MS = 20_000;

/** The day where the browser is, also after midnight on an open page. */
export function useToday(): string {
	return useSyncExternalStore(
		(changed) => {
			const timer = setInterval(changed, DAY_CHECK_MS);
			document.addEventListener("visibilitychange", changed);
			return () => {
				clearInterval(timer);
				document.removeEventListener("visibilitychange", changed);
			};
		},
		() => dayOf(new Date()),
	);
}
