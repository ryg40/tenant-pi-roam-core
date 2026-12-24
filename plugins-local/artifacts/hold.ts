// The page's name and address, the way to it, its hold of the pages that count, and what the reader set on the list.

import {
	Apps,
	homePath,
	navigate,
	PageConnection,
	plugin,
	type RouteShape,
	useHeld,
	useMe,
	useNarrowViewport,
	usePageSlot,
	useRegistry,
} from "@earendil-works/pi-roam/v1/web";
import { useRoute } from "@earendil-works/pi-roam/v1/web/kit";
import type { MouseEvent } from "react";
import { UnopenedPages } from "./own.ts";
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

/**
 * The page of the terminals. It shows another page beside a coordinator, `~beside/<app>/<piece of that page>`, or one
 * stored page in place of all other views, `~artifact/<slug>` (`split-page.ts`).
 */
const WindowApp = plugin("tenant.hc-window").app("window");
const BESIDE = "~beside";
const ARTIFACT = "~artifact";

/** The app whose page shows beside a coordinator there now; `null`: none. The address names a hidden page too. */
const BesideShown = plugin("tenant.hc-window").pageSlot<string | null>("beside-shown", { initial: null });

/** Where the link in the title bar goes: beside a coordinator, or to the page itself on a phone and without the window. */
export function useWayIn(): string {
	const beside = useHasWindow();
	const piece = shownRoute.format({ kind: "pages" });
	return beside ? homePath([BESIDE, ArtifactsApp, ...piece], WindowApp) : homePath(piece, ArtifactsApp);
}

/** Whether there is a window of terminals with room for a page beside them. */
function useHasWindow(): boolean {
	const narrow = useNarrowViewport();
	return useRegistry(Apps)?.byId.has(WindowApp) === true && !narrow;
}

/** The way to the stored page `slug` beside the coordinator, over the other views. */
export function useSplit(slug: string): {
	/** The address; `undefined` on a phone and without the window. */
	readonly path: string | undefined;
	/** For a link to the page: Shift and a click go that way, or to the page itself. The browser opens no window then. */
	readonly onClick: (event: MouseEvent) => void;
} {
	const path = useHasWindow() ? homePath([ARTIFACT, slug], WindowApp) : undefined;
	return {
		path,
		onClick: (event) => {
			const { button, shiftKey, ctrlKey, metaKey, altKey } = event;
			if (button !== 0 || !shiftKey || ctrlKey || metaKey || altKey) return;
			event.preventDefault();
			navigate(path ?? pathTo({ kind: "page", slug }));
		},
	};
}

/** Whether the page shows, on its own or beside a coordinator. */
export function useShows(): boolean {
	const route = useRoute();
	const [beside] = usePageSlot(BesideShown);
	return beside === ArtifactsApp || (route.kind === "home" && route.app?.app === ArtifactsApp);
}

/** The pages that the owner has not opened yet; `null`: there is no count. `failed`: no one knows them now. */
export function useUnopened(): { readonly slugs: readonly string[] | null; readonly failed: boolean } {
	const hold = useHeld(UnopenedPages, {}, ["slugs", "failed"]);
	const online = useOnline();
	if (hold.kind !== "ready") return { slugs: null, failed: false };
	return online ? hold.held.data : { slugs: null, failed: true };
}

/** The same pages for the list, which says nothing of a count that failed; `null`: they are not known now. */
export function useUnopenedSlugs(): readonly string[] | null {
	const hold = useHeld(UnopenedPages, {}, ["slugs"]);
	const online = useOnline();
	return online && hold.kind === "ready" ? hold.held.data.slugs : null;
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
