// The page's name and address, the way to it, its hold of the pages that count, and what the reader set on the list.

import {
	Apps,
	homePath,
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
import { type Arrivals, NO_ARRIVALS, UnopenedPages } from "./own.ts";
import { artifactsPlugin } from "./plugin.ts";
import { EMPTY_RESULT, type ResultState } from "./result-state.ts";

/** The page of the stored pages. */
export const ArtifactsApp = artifactsPlugin.app("stored-pages");

/** What the page shows: the stored pages, the archived ones, one of them, or the Walkr sessions. */
export type Shown =
	| { readonly kind: "pages" }
	| { readonly kind: "archive" }
	| { readonly kind: "page"; readonly slug: string }
	| { readonly kind: "walkr" };

/** The page's piece of the address: nothing, `~archive`, `~page/<slug>` or `~walkr`. The server checks the slug. */
export const shownRoute: RouteShape<Shown> = {
	parse: ([first, slug, ...rest]) => {
		if (first === undefined) return { value: { kind: "pages" }, inner: [] };
		if (first === "~archive" && slug === undefined) return { value: { kind: "archive" }, inner: [] };
		if (first === "~walkr" && slug === undefined) return { value: { kind: "walkr" }, inner: [] };
		if (first === "~page" && slug !== undefined && rest.length === 0)
			return { value: { kind: "page", slug }, inner: [] };
		return undefined;
	},
	format: (shown) => {
		switch (shown.kind) {
			case "pages":
				return [];
			case "archive":
				return ["~archive"];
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

/** The path of `shown` on servr itself, by the router of servr (`ROUTES` in `servr_server.py`). */
export function onServr(shown: Shown): string {
	switch (shown.kind) {
		case "pages":
			return "/artifactr";
		case "archive":
			return "/artifactr/archive";
		case "page":
			return `/v/${encodeURIComponent(shown.slug)}`;
		case "walkr":
			return "/walkr";
	}
}

/** What the address `href` shows, when it is one that `pathTo` made, under this origin and any link base. */
export function shownAt(href: string): Shown | undefined {
	const url = new URL(href, location.href);
	if (url.origin !== location.origin || url.searchParams.get("app") !== ArtifactsApp) return undefined;
	const [, piece] = url.pathname.split("/-/");
	return shownRoute.parse(piece === undefined ? [] : piece.split("/"))?.value;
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

/** The number of new things on a page, by the id of the page. `label`: the number in words, for a screen reader. */
export type PageCount = { readonly count: number; readonly label: string };

/** The counts shown as pills on right-rail page rows (`tenant.hc-window`). */
export const PageCounts = plugin("tenant.hc-window").pageSlot<Readonly<Record<string, PageCount>>>("page-counts", {
	initial: {},
});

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

/**
 * The address of a stored page beside the coordinator, over the other views; it is `undefined` on a phone and without the
 * window.
 */
export function useSplitPath(): (slug: string) => string | undefined {
	const has = useHasWindow();
	return (slug) => (has ? homePath([ARTIFACT, slug], WindowApp) : undefined);
}

/** Whether the plugin `tenant.servr` shows the Walkr sessions, which this page then does not name. */
export function useHasWalkrPage(): boolean {
	return useRegistry(Apps)?.byId.has(plugin("tenant.servr").app("walkr")) === true;
}

/** Whether the page shows, on its own or beside a coordinator. */
export function useShows(): boolean {
	const route = useRoute();
	const [beside] = usePageSlot(BesideShown);
	return beside === ArtifactsApp || (route.kind === "home" && route.app?.app === ArtifactsApp);
}

/** The last list action result and any in-flight write, kept across navigation and Live/Archived switches. */
export const ListResult = plugin(artifactsPlugin.name).pageSlot<ResultState>("list-result", {
	initial: EMPTY_RESULT,
});

/** The pages that the owner has not opened yet and the latest arrivals; `null` slugs: no count. `failed`: unknown now. */
export function useUnopened(): {
	readonly slugs: readonly string[] | null;
	readonly failed: boolean;
	readonly arrivals: Arrivals;
} {
	const hold = useHeld(UnopenedPages, {}, ["slugs", "failed", "arrivals"]);
	const online = useOnline();
	if (hold.kind !== "ready") return { slugs: null, failed: false, arrivals: NO_ARRIVALS };
	// Destructure all read members unconditionally so the read tracker marks them used also while offline.
	const { slugs, failed, arrivals } = hold.held.data;
	return online ? { slugs, failed, arrivals } : { slugs: null, failed: true, arrivals: NO_ARRIVALS };
}

/** The same pages for the list, which says nothing of a count that failed; `null`: they are not known now. */
export function useUnopenedSlugs(): readonly string[] | null {
	const hold = useHeld(UnopenedPages, {}, ["slugs"]);
	const online = useOnline();
	return online && hold.kind === "ready" ? hold.held.data.slugs : null;
}

/** What the reader looks for in each list, in servr's own words for an address, kept while a page of it is open. */
export const Looking = plugin(artifactsPlugin.name).pageSlot<{ readonly live: string; readonly archived: string }>(
	"list-query",
	{ initial: { live: "", archived: "" } },
);

/** Where focus should land once a list mounts after Back or switching Live/Archived; `null`: do not move focus. */
export type ReturnTarget =
	| { readonly kind: "page"; readonly slug: string; readonly control: "title" | "open"; readonly archived: boolean }
	| { readonly kind: "list"; readonly archived: boolean };

/** Remembers the link or list to focus when returning to a list; consumed on mount and never used at a poll. */
export const ReturnFocus = plugin(artifactsPlugin.name).pageSlot<ReturnTarget | null>("return-focus", {
	initial: null,
});

/** Whether `Me` has answered and says the caller is not an owner. */
export function isKnownNonOwner(me: ReturnType<typeof useMe>): boolean {
	return me !== undefined && (me.kind !== "person" || !me.owner);
}

/** Whether the person is an owner. The server decides who may read; this only keeps others from a refused request. */
export function useOwner(): boolean {
	const me = useMe();
	return me?.kind === "person" && me.owner;
}

/** Whether the page has its connection to Pi: without it, what the page holds is old. */
export function useOnline(): boolean {
	return useRegistry(PageConnection) === "connected";
}
