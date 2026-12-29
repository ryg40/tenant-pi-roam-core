// The page's addresses, each with `?app=tenant.docsite.docs`:
//   /                                        the repositories
//   /-/~repo/pi                              the documents of the repository `pi`
//   /-/~repo/~%252Fgit%252Fpi                the same, when its name is its whole folder `~/git/pi`
//   /-/~doc/pi/docs/a.md                     one document
//   /-/~doc/pi/docs/a.md/~at/install         one document, at its heading `install`

import {
	Apps,
	homePath,
	plugin,
	type RouteShape,
	useLinkHref,
	useNarrowViewport,
	usePageSlot,
	useRegistry,
} from "@earendil-works/pi-roam/v1/web";
import { useHostedView, useRoute } from "@earendil-works/pi-roam/v1/web/kit";
import { formatOfName } from "./own.ts";
import { docsitePlugin } from "./plugin.ts";

/** The page of the documents. */
export const DocsApp = docsitePlugin.app("docs");

/** One document, and the heading of it that shows first; `null`: its start. */
export type DocumentAt = {
	readonly kind: "document";
	readonly repository: string;
	readonly path: string;
	readonly heading: string | null;
};

/** What the page shows. */
export type Shown =
	| { readonly kind: "repositories" }
	| { readonly kind: "tree"; readonly repository: string }
	| DocumentAt;

/** Before the heading, directly behind the name of a document: elsewhere it is a folder of this name. */
const AT = "~at";

/** The name of a repository as one segment: the server of the Pi refuses an address with an escaped `/` in it. */
const segmentOf = (name: string) => name.replaceAll("%", "%25").replaceAll("/", "%2F");

/** The name that `segment` stands for. */
const nameOf = (segment: string) => segment.replaceAll("%2F", "/").replaceAll("%25", "%");

/** The page's piece of the address. The server checks the repository and the path. */
export const shownRoute: RouteShape<Shown> = {
	parse: ([first, named, ...rest]) => {
		if (first === undefined) return { value: { kind: "repositories" }, inner: [] };
		if (named === undefined) return undefined;
		const repository = nameOf(named);
		if (first === "~repo" && rest.length === 0) return { value: { kind: "tree", repository }, inner: [] };
		if (first !== "~doc" || rest.length === 0) return undefined;
		const atHeading = rest.at(-2) === AT && formatOfName(rest.at(-3) ?? "") !== undefined;
		const heading = atHeading ? (rest.at(-1) ?? null) : null;
		const path = (heading === null ? rest : rest.slice(0, -2)).join("/");
		return { value: { kind: "document", repository, path, heading }, inner: [] };
	},
	format: (shown) => {
		switch (shown.kind) {
			case "repositories":
				return [];
			case "tree":
				return ["~repo", segmentOf(shown.repository)];
			case "document": {
				const at = shown.heading === null ? [] : [AT, shown.heading];
				return ["~doc", segmentOf(shown.repository), ...shown.path.split("/"), ...at];
			}
		}
	},
};

/** The address of `shown`. */
export function pathTo(shown: Shown): string {
	return homePath(shownRoute.format(shown), DocsApp);
}

/** The page of hc's terminals, which shows a page like this one beside a coordinator. */
const WindowApp = plugin("tenant.hc-window").app("window");

/** The app whose page shows beside a coordinator there now; `null`: none. The address names a hidden page too. */
const BesideShown = plugin("tenant.hc-window").pageSlot<string | null>("beside-shown", { initial: null });

/** The link in the title bar: beside a coordinator on a wide page with that window, else to the page on its own. */
export function useBarLink() {
	const linkHref = useLinkHref();
	const hasWindow = useRegistry(Apps)?.byId.has(WindowApp) ?? false;
	const narrow = useNarrowViewport();
	const route = useRoute();
	const alone = route.kind === "home" ? route.app?.app : undefined;
	const [beside] = usePageSlot(BesideShown);
	return {
		href: linkHref(hasWindow && !narrow ? homePath(["~beside", DocsApp], WindowApp) : homePath([], DocsApp)),
		"aria-current": alone === DocsApp || beside === DocsApp ? ("page" as const) : undefined,
	};
}

/** Whether this page shows now: on its own, or in the panel of that window, which keeps a folded page mounted. */
export function useShows(): boolean {
	const hosted = useHostedView();
	const hasWindow = useRegistry(Apps)?.byId.has(WindowApp) ?? false;
	const [beside] = usePageSlot(BesideShown);
	return !hosted || !hasWindow || beside === DocsApp;
}
