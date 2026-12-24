// The two pages with their places in the address, who may see them, and the time that their ages count from.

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
import { useEffect, useState } from "react";
import { servrPlugin } from "./plugin.ts";
import type { PartKind } from "./travelr-own.ts";

/** The page of Travelr. */
export const TravelrApp = servrPlugin.app("travelr");

/** What the page of Travelr shows: its first view, or one part. */
export type TravelrShown = { readonly kind: "overview" } | { readonly kind: PartKind; readonly id: string };

/** Travelr's piece of the address: nothing, `~repo/<name>`, `~initiative/<id>`, `~stale` or `~updates`. */
export const travelrRoute: RouteShape<TravelrShown> = {
	parse: ([first, id, ...rest]) => {
		if (first === undefined) return { value: { kind: "overview" }, inner: [] };
		if (rest.length > 0) return undefined;
		if (id === undefined)
			switch (first) {
				case "~stale":
					return { value: { kind: "stale", id: "" }, inner: [] };
				case "~updates":
					return { value: { kind: "updates", id: "" }, inner: [] };
				default:
					return undefined;
			}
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
			case "stale":
			case "updates":
				return [`~${shown.kind}`];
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

/** The page of Walkr. */
export const WalkrApp = servrPlugin.app("walkr");

/** What the page of Walkr shows: the list, the archive, or one session. */
export type WalkrShown =
	| { readonly kind: "listed" }
	| { readonly kind: "archive" }
	| { readonly kind: "session"; readonly id: string };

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

/** The page of hc's terminals, which shows a page like this one beside a coordinator. */
const WindowApp = plugin("tenant.hc-window").app("window");

/** The app whose page shows beside a coordinator there now; `null`: none. The address names a hidden page too. */
const BesideShown = plugin("tenant.hc-window").pageSlot<string | null>("beside-shown", { initial: null });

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

/** How often an age counts on. It shows whole minutes. */
const TICK_MS = 20_000;

/** The time now, counted on while the component shows. */
export function useNow(): number {
	const [now, setNow] = useState(Date.now);
	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), TICK_MS);
		return () => clearInterval(timer);
	}, []);
	return now;
}
