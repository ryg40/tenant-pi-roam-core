// The page's place in the address, and what it knows of its reader and its connection.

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
import { QUERY_MAX, type SearchBy } from "./own.ts";
import { placeOf } from "./path.ts";
import { memoryPlugin } from "./plugin.ts";

/** The page of the memories. */
export const MemoryApp = memoryPlugin.app("memory");

/** What the page shows: the catalogue (`null`: every project, every kind), one memory, or a search. */
export type Shown =
	| { readonly kind: "list"; readonly project: string | null; readonly of: string | null }
	| { readonly kind: "memory"; readonly path: string }
	| { readonly kind: "search"; readonly by: SearchBy; readonly text: string };

/** The start: every memory. */
export const EVERY: Shown = { kind: "list", project: null, of: null };

/** Stand for a value that an address segment can't hold: none, and the empty name. */
const ANY = "~any";
const EMPTY = "~none";

const segmentOf = (value: string | null) => (value === null ? ANY : value === "" ? EMPTY : value);
const namedBy = (segment: string) => (segment === ANY ? null : segment === EMPTY ? "" : segment);

/** The page's piece of the address: nothing, `~in/<project>/<kind>`, `~memory/<path…>` or `~search/<by>/<text>`. */
export const shownRoute: RouteShape<Shown> = {
	parse: ([first, ...rest]) => {
		const shown = shownOf(first, rest);
		return shown === undefined ? undefined : { value: shown, inner: [] };
	},
	format: (shown) => {
		switch (shown.kind) {
			case "list":
				return shown.project === null && shown.of === null
					? []
					: ["~in", segmentOf(shown.project), segmentOf(shown.of)];
			case "memory":
				return ["~memory", ...shown.path.split("/")];
			case "search":
				return ["~search", shown.by, shown.text];
		}
	},
};

/** What the segments of an address name: anyone can write one, so each is checked. */
function shownOf(first: string | undefined, rest: readonly string[]): Shown | undefined {
	const [one, two] = rest;
	if (first === undefined) return EVERY;
	if (first === "~memory") {
		const path = rest.join("/");
		return placeOf(path) === undefined ? undefined : { kind: "memory", path };
	}
	if (one === undefined || two === undefined || rest.length > 2) return undefined;
	if (first === "~in") return { kind: "list", project: namedBy(one), of: namedBy(two) };
	if (first === "~search" && (one === "meaning" || one === "text") && isQuery(two))
		return { kind: "search", by: one, text: two };
	return undefined;
}

/** Whether `text` is something to search for: it has a letter or a digit, so it is no `..` in an address either. */
export function isQuery(text: string): boolean {
	return text.length <= QUERY_MAX && /[\p{L}\p{N}]/u.test(text);
}

/** The address of `shown`. */
export function pathTo(shown: Shown): string {
	return homePath(shownRoute.format(shown), MemoryApp);
}

/**
 * The path of `shown` on servr itself (`parseRoute` in `packages/memory/ui/app.js`). It names a memory by the id of a
 * source in the settings of servr, which this plugin doesn't know, so a memory and a project go to the start.
 */
export function onServr(shown: Shown): string {
	return shown.kind === "search" ? `/memory/#/search?${new URLSearchParams({ q: shown.text })}` : "/memory/";
}

/** The page of hc's terminals, which shows a page like this one beside a coordinator. */
const WindowApp = plugin("tenant.hc-window").app("window");

/** The app whose page shows beside a coordinator there now; `null`: none. The address names a hidden page too. */
const BesideShown = plugin("tenant.hc-window").pageSlot<string | null>("beside-shown", { initial: null });

/** The link in the title bar to the start of the page: beside a coordinator on a wide page with that window, else on its own. */
export function useBarLink() {
	const linkHref = useLinkHref();
	const hasWindow = useRegistry(Apps)?.byId.has(WindowApp) ?? false;
	const narrow = useNarrowViewport();
	const route = useRoute();
	const alone = route.kind === "home" ? route.app?.app : undefined;
	const [beside] = usePageSlot(BesideShown);
	return {
		href: linkHref(hasWindow && !narrow ? homePath(["~beside", MemoryApp], WindowApp) : homePath([], MemoryApp)),
		"aria-current": alone === MemoryApp || beside === MemoryApp ? ("page" as const) : undefined,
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
