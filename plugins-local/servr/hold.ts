// The two pages with their places in the address and who may see them.

import type { ViewId } from "@earendil-works/pi-roam/v1";
import {
	Apps,
	homePath,
	PageConnection,
	plugin,
	type RouteShape,
	useLinkHref,
	useMe,
	useNarrowViewport,
	usePageSlot,
	useRegistry,
} from "@earendil-works/pi-roam/v1/web";
import { useRoute } from "@earendil-works/pi-roam/v1/web/kit";
import { servrPlugin } from "./plugin.ts";
import { EMPTY_WALKR_RESULT, type WalkrResultState } from "./walkr-result-state.ts";
import type { WalkrShown } from "./walkr-ui/src/types.ts";

export type { WalkrShown };

/** The page of Travelr. */
export const TravelrApp = servrPlugin.app("travelr");

/** What the page of Travelr shows: its overview, all repositories, one repository, or one initiative. */
export type TravelrShown =
	| { readonly kind: "overview" }
	| { readonly kind: "repos" }
	| { readonly kind: "repo"; readonly id: string }
	| { readonly kind: "initiative"; readonly id: string };

/** Travelr's piece of the address: nothing, `~repos`, `~repo/<name>`, or `~initiative/<id>`. */
export const travelrRoute: RouteShape<TravelrShown> = {
	parse: ([first, id, ...rest]) => {
		if (first === undefined) return { value: { kind: "overview" }, inner: [] };
		if (rest.length > 0) return undefined;
		if (id === undefined) return first === "~repos" ? { value: { kind: "repos" }, inner: [] } : undefined;
		switch (first) {
			case "~repo":
				return { value: { kind: "repo", id }, inner: [] };
			case "~initiative":
				return { value: { kind: "initiative", id }, inner: [] };
			default:
				return undefined;
		}
	},
	format: (shown) => {
		switch (shown.kind) {
			case "overview":
				return [];
			case "repos":
				return ["~repos"];
			case "repo":
			case "initiative":
				return [`~${shown.kind}`, shown.id];
		}
	},
};

/** The address of `shown` in Travelr. */
export function travelrPath(shown: TravelrShown): string {
	return homePath(travelrRoute.format(shown), TravelrApp);
}

/** The path of `shown` on servr itself, by the router of servr (`ROUTES` in `servr_server.py`, `app/src/routes/travelr/`). */
export function travelrOnServr(shown: TravelrShown): string {
	switch (shown.kind) {
		case "overview":
			return "/travelr";
		case "repos":
			return "/travelr/repos";
		case "repo":
			return `/travelr/repos/${encodeURIComponent(shown.id)}`;
		case "initiative":
			return `/travelr/initiatives/${encodeURIComponent(shown.id)}`;
	}
}

/** The page of Walkr. */
export const WalkrApp = servrPlugin.app("walkr");

/** Walkr's piece of the address: nothing, `~archive` or `~session/<id>`. The server checks the id. */
export const walkrRoute: RouteShape<WalkrShown> = {
	parse: ([first, id, ...rest]) => {
		if (first === undefined) return { value: { kind: "listed" }, inner: [] };
		if (first === "~archive" && id === undefined) return { value: { kind: "archive" }, inner: [] };
		if (first === "~session" && id !== undefined && rest.length === 0)
			return { value: { kind: "session", id }, inner: [] };
		return undefined;
	},
	format: (shown) => {
		switch (shown.kind) {
			case "listed":
				return [];
			case "archive":
				return ["~archive"];
			case "session":
				return ["~session", shown.id];
		}
	},
};

/** The address of `shown` in Walkr. */
export function walkrPath(shown: WalkrShown): string {
	return homePath(walkrRoute.format(shown), WalkrApp);
}

/**
 * The path of `shown` on servr itself. `/walkr` goes on to Walkr's page, which has a secret address; the browser keeps
 * the part after `#`, and the page opens that session (`docs/compare.md` of Walkr). The archive has no address there.
 */
export function walkrOnServr(shown: WalkrShown): string {
	return shown.kind === "session" ? `/walkr#${encodeURIComponent(shown.id)}` : "/walkr";
}

/** The page of hc's terminals, which shows a page like this one beside a coordinator. */
const WindowApp = plugin("tenant.hc-window").app("window");

/** The app whose page shows beside a coordinator there now; `null`: none. The address names a hidden page too. */
const BesideShown = plugin("tenant.hc-window").pageSlot<string | null>("beside-shown", { initial: null });

/** The number of new things on a page, by the id of the page. `label`: the number in words, for a screen reader. */
export type PageCount = { readonly count: number; readonly label: string };

/** The counts shown as pills on right-rail page rows (`tenant.hc-window`). */
export const PageCounts = plugin("tenant.hc-window").pageSlot<Readonly<Record<string, PageCount>>>("page-counts", {
	initial: {},
});

/** Walkr's bottom-left result toast state, kept per person outside components and iframe across navigation. */
export const WalkrResult = plugin(servrPlugin.name).pageSlot<WalkrResultState>("walkr-result", {
	initial: EMPTY_WALKR_RESULT,
});

/** Whether a rendered Walkr page is currently showing its active session list on screen. */
export function isWalkrListVisible(): boolean {
	for (const frame of document.querySelectorAll<HTMLIFrameElement>("[data-walkr-frame]")) {
		if (frame.checkVisibility({ visibilityProperty: true, contentVisibilityAuto: true }) !== true) continue;
		try {
			const doc = frame.contentDocument;
			const list = doc?.getElementById("list");
			if (list !== null && list !== undefined) {
				if (list.checkVisibility({ visibilityProperty: true, contentVisibilityAuto: true }) !== true) continue;
				if (doc?.getElementById("listActive")?.getAttribute("aria-pressed") === "false") continue;
				return true;
			}
		} catch {
			return frame.dataset.walkrArchive !== "true";
		}
		if (frame.dataset.walkrArchive !== "true") return true;
	}
	return false;
}

/** The link in the title bar to the start of `app`: beside a coordinator on a wide page with that window, else on its own. */
export function useBarLink(app: ViewId) {
	const linkHref = useLinkHref();
	const hasWindow = useRegistry(Apps)?.byId.has(WindowApp) ?? false;
	const narrow = useNarrowViewport();
	const route = useRoute();
	const alone = route.kind === "home" ? route.app?.app : undefined;
	const [beside] = usePageSlot(BesideShown);
	return {
		href: linkHref(hasWindow && !narrow ? homePath(["~beside", app], WindowApp) : homePath([], app)),
		"aria-current": alone === app || beside === app ? ("page" as const) : undefined,
	};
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
