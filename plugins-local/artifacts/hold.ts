// The page's holds of the lists, its place in the address, and what the reader set on the list.

import { homePath, PageConnection, plugin, type RouteShape, useMe, useRegistry } from "@earendil-works/pi-roam/v1/web";
import { artifactsPlugin } from "./plugin.ts";

/** The page of the stored pages. */
export const ArtifactsApp = artifactsPlugin.app("stored-pages");

/** What the page shows: the stored pages, one of them, or the Walkr sessions. */
export type Shown =
	| { readonly kind: "pages" }
	| { readonly kind: "page"; readonly slug: string }
	| { readonly kind: "walkr" };

/** The page's piece of the address: nothing, `~page/<slug>` or `~walkr`. The server checks the slug. */
export const shownRoute: RouteShape<Shown> = {
	parse: ([first, slug, ...rest]) => {
		if (first === undefined) return { value: { kind: "pages" }, inner: [] };
		if (first === "~walkr" && slug === undefined) return { value: { kind: "walkr" }, inner: [] };
		if (first === "~page" && slug !== undefined && rest.length === 0)
			return { value: { kind: "page", slug }, inner: [] };
		return undefined;
	},
	format: (shown) => {
		switch (shown.kind) {
			case "pages":
				return [];
			case "page":
				return ["~page", shown.slug];
			case "walkr":
				return ["~walkr"];
		}
	},
};

/** The address of `shown`. */
export function pathTo(shown: Shown): string {
	return homePath(shownRoute.format(shown), ArtifactsApp);
}

/** What the reader looks for in the list, kept while a page of it is open. */
export const Looking = plugin(artifactsPlugin.name).pageSlot<{ readonly text: string; readonly archived: boolean }>(
	"looking",
	{ initial: { text: "", archived: false } },
);

/** Whether the person is an owner. The server decides who may read; this only keeps others from a refused request. */
export function useOwner(): boolean {
	const me = useMe();
	return me?.kind === "person" && me.owner;
}

/** Whether the page has its connection to Pi: without it, what the page holds is old. */
export function useOnline(): boolean {
	return useRegistry(PageConnection) === "connected";
}
