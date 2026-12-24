// The page's place in the address, and what each part asks of the page: the person, the connection.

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
import { HOOK_HARNESSES } from "./harnesses.ts";
import type { Harness, Setup, Unread } from "./own.ts";
import { configuratrPlugin } from "./plugin.ts";

/** The page of the agents' setup. */
export const SetupApp = configuratrPlugin.app("agent-setup");

const ALL = ["skills", "extensions", "roles", "settings", "accounts", "hooks", "modules"] as const;

/** One section. */
export type Section = (typeof ALL)[number];

/** The sections, in their order on the page. */
export const SECTIONS: readonly Section[] = ALL.filter((name) => name !== "hooks" || HOOK_HARNESSES.length > 0);

/** The page's piece of the address: nothing for the skills, else `~<section>`. */
export const sectionRoute: RouteShape<Section> = {
	parse: ([first, ...rest]) => {
		if (first === undefined) return { value: "skills", inner: [] };
		const section = SECTIONS.find((name) => first === `~${name}`);
		return section === undefined || rest.length > 0 ? undefined : { value: section, inner: [] };
	},
	format: (section) => (section === "skills" ? [] : [`~${section}`]),
};

/** The address of `section`. */
export function pathTo(section: Section): string {
	return homePath(sectionRoute.format(section), SetupApp);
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
		href: linkHref(hasWindow && !narrow ? homePath(["~beside", SetupApp], WindowApp) : homePath([], SetupApp)),
		"aria-current": alone === SetupApp || beside === SetupApp ? ("page" as const) : undefined,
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

/** The file of `harness` that can't be read, so what the page shows of this part is not known; `undefined`: none. */
export function unreadOf(setup: Setup, part: Unread["part"], harness: Harness): Unread | undefined {
	return setup.unread.find((file) => file.part === part && file.harness === harness);
}
