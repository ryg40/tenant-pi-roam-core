// The page's name and address, and its holds of the owners' objects.

import type { Context } from "@earendil-works/pi-roam/v1";
import {
	type Held,
	type Hold,
	homePath,
	PageConnection,
	type RouteShape,
	useAction,
	useHeld,
	useMe,
	useRegistry,
} from "@earendil-works/pi-roam/v1/web";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { Project, Projects } from "./own.ts";
import { makerPlugin } from "./plugin.ts";

/** The page Tutorial Maker. */
export const MakerApp = makerPlugin.app("videos");

/** The page's piece of the address: the name of the open project, or none for the list. */
export const makerRoute: RouteShape<string | undefined> = {
	parse: ([name, ...rest]) => (rest.length > 0 ? undefined : { value: name, inner: [] }),
	format: (name) => (name === undefined ? [] : [name]),
};

/** The page's address with the project `name`; none: the list. */
export const makerPath = (name?: string) => homePath(makerRoute.format(name), MakerApp);

export type HeldProjects = Held<typeof Projects, readonly []>;

const PROJECT_READ = ["path", "disk", "files"] as const;

export type HeldProject = Held<typeof Project, typeof PROJECT_READ>;

/** Whether the person is an owner. The server decides who may read; this only keeps others from a refused request. */
export function useOwner(): boolean {
	const me = useMe();
	return me?.kind === "person" && me.owner;
}

/** The signed-in person, by whom the browser keeps drafts. */
export function usePerson(): string {
	const me = useMe();
	return me?.kind === "person" ? me.person : "";
}

/** The projects for an owner; loading for anyone else. */
export function useProjects(): Hold<typeof Projects, readonly []> {
	return useHeld(Projects, useOwner() ? {} : undefined, []);
}

/** The project `name` for an owner; loading for anyone else. */
export function useProject(name: string): Hold<typeof Project, typeof PROJECT_READ> {
	return useHeld(Project, useOwner() ? { name } : undefined, PROJECT_READ);
}

/** Whether the page has its connection to Pi. */
export function useOnline(): boolean {
	return useRegistry(PageConnection) === "connected";
}

/** What `read` answers now and each `every` milliseconds while the tab shows and has its connection. */
export function useRepeated<T>(
	held: HeldProjects,
	every: number,
	read: (ctx: Context) => Promise<T>,
): { readonly value: T | undefined; readonly error: string | undefined } {
	const { overlap, error } = useAction(held);
	const visible = useVisible();
	const online = useOnline();
	const awake = visible && online;
	const [value, setValue] = useState<T>();
	const ask = useCallback(() => overlap(read), [overlap, read]);
	useEffect(() => {
		if (!awake) return;
		let timer: ReturnType<typeof setTimeout> | undefined;
		let current = true;
		const next = async () => {
			const answer = await ask();
			if (!current) return;
			if (answer.kind === "done") setValue(answer.value);
			timer = setTimeout(next, every);
		};
		void next();
		return () => {
			current = false;
			clearTimeout(timer);
		};
	}, [ask, awake, every]);
	return { value, error };
}

/** Whether the tab is shown. */
function useVisible(): boolean {
	return useSyncExternalStore(subscribeVisible, () => document.visibilityState === "visible");
}

function subscribeVisible(changed: () => void): () => void {
	document.addEventListener("visibilitychange", changed);
	return () => document.removeEventListener("visibilitychange", changed);
}
