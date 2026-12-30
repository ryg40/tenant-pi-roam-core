// What stands beside or over the terminals, as the address of the window names it. A page: its place, the id of its app,
// and that page's own piece. Beside the coordinator (`~beside`) are the pages of the title bar's groups "Live" and
// "Preview", and Docsite-Internal. From the right rail each page opens at half of the screen (`~half`), over the second
// column of terminals, or over all of them (`~full`). Or an artifact, one stored page of `tenant.artifacts` that has the
// place of the other views too: `~artifact` and its slug.

import type { ViewId } from "@earendil-works/pi-roam/v1";
import { homePath, plugin, redirect } from "@earendil-works/pi-roam/v1/web";
import { useLayoutEffect } from "react";
import { addressesOf } from "./grid.ts";
import type { Live, Tab } from "./own.ts";
import type { Places } from "./places.ts";
import { activeCoordinator, isLeading, teamOf } from "./team.ts";

/** Where a page stands: beside the coordinator, on half of the screen, or over all terminals. */
export type PagePlace = "beside" | "half" | "full";

/** The segment after which a page stands, by its place. No terminal has one of these names. */
const SEGMENTS: Readonly<Record<PagePlace, string>> = { beside: "~beside", half: "~half", full: "~full" };

const PLACES: ReadonlyMap<string, PagePlace> = new Map([
	[SEGMENTS.beside, "beside"],
	[SEGMENTS.half, "half"],
	[SEGMENTS.full, "full"],
]);

/** The segment after which the slug of an artifact stands. */
const ARTIFACT = "~artifact";

const servr = plugin("tenant.servr");

/** The page with the list of the stored pages. */
const StoredPagesApp = plugin("tenant.artifacts").app("stored-pages");

/** Not any app: the page of a terminal, for example, takes each key as its own when it is outside of a view. */
const PAGES: ReadonlyMap<string, ViewId> = new Map(
	[
		StoredPagesApp,
		servr.app("walkr"),
		plugin("tenant.hc-chat").app("chat"),
		plugin("tenant.configuratr").app("agent-setup"),
		servr.app("travelr"),
		plugin("tenant.memory").app("memory"),
		plugin("tenant.docsite").app("docs"),
	].map((app) => [app, app]),
);

/**
 * The pages that show or hold a terminal themselves, by the end of their ids: two views of one terminal on a page would
 * take its keys and its size from each other. The page for recordings is only in the full edition, and no file of the
 * core may name its plugin.
 */
const ALONE = /\.(window|team|terminal|recording)$/;

/** A page that the window shows: its place, its app, and that app's own piece of the address. */
export type BesidePage = {
	readonly kind: "page";
	readonly place: PagePlace;
	readonly app: ViewId;
	readonly piece: readonly string[];
};

/** What the window shows beside or over the terminals. `app` is the app that it is of. */
export type Beside = BesidePage | { readonly kind: "artifact"; readonly app: ViewId; readonly slug: string };

/** The list of the stored pages, beside the coordinator. */
export const STORED_PAGES: BesidePage = { kind: "page", place: "beside", app: StoredPagesApp, piece: [] };

/** The page of the app with the id `app`, if it can stand at `place`. */
export function besideAt(app: string, piece: readonly string[], place: PagePlace): BesidePage | undefined {
	const known = place === "beside" ? PAGES.get(app) : opensHere(app) ? app : undefined;
	return known && { kind: "page", place, app: known, piece };
}

/** Whether the page of `app` opens in the window from the right rail: each `tenant.*` page but the ones of `ALONE`. */
function opensHere(app: string): app is ViewId {
	return app.startsWith("tenant.") && !ALONE.test(app);
}

/** Where in the window's address the part begins that `besideOf` reads; -1: it has none. */
export function besideStart(segments: readonly string[]): number {
	return segments.findIndex((segment) => PLACES.has(segment) || segment === ARTIFACT);
}

/** What the end of the window's address names, from the segment of `besideStart` on. */
export function besideOf([start, first, ...rest]: readonly string[]): Beside | undefined {
	if (start === undefined || first === undefined) return undefined;
	const place = PLACES.get(start);
	if (place !== undefined) return besideAt(first, rest, place);
	return start === ARTIFACT && rest.length === 0 ? { kind: "artifact", app: StoredPagesApp, slug: first } : undefined;
}

/** The end of the window's address for a page. */
export const besideSegments = ({ place, app, piece }: BesidePage): readonly string[] => [
	SEGMENTS[place],
	app,
	...piece,
];

/**
 * `pages` with `page` at its place there, or as a new one: an order that changes would load the frames in them anew. Each
 * app has one place, and all artifacts together have one more.
 */
export function withPage<P extends Beside>(pages: readonly P[], page: P): readonly P[] {
	const isSame = (one: P) => one.kind === page.kind && one.app === page.app;
	return pages.some(isSame) ? pages.map((one) => (isSame(one) ? page : one)) : [...pages, page];
}

/** The page of `app` in `pages`. An artifact is none: it only shares its app with the list of the stored pages. */
export function pageIn(pages: readonly Beside[], app: string): BesidePage | undefined {
	return pages.find((one): one is BesidePage => one.kind === "page" && one.app === app);
}

/**
 * What of `beside` stays mounted when only its place or its piece changes. An artifact is drawn anew for each slug.
 */
export const panelOf = (beside: Beside): string => (beside.kind === "page" ? beside.app : `artifact ${beside.slug}`);

/**
 * Whether an address with `beside` is about this page, also when it names a terminal: it shows in each case, on its own
 * where the window cannot show it. A page beside the coordinator only goes along with the terminal.
 */
export function isAbout(beside: Beside | undefined): boolean {
	return beside !== undefined && (beside.kind === "artifact" || beside.place !== "beside");
}

/** The address of `page` on its own. The piece of an artifact is that of `shownRoute` in `tenant.artifacts`. */
export function ownPath(page: Beside): string {
	return homePath(page.kind === "page" ? page.piece : ["~page", page.slug], page.app);
}

/** Goes to the page at its own address, in place of the window's. */
export function OnItsOwn({ page }: { readonly page: Beside }) {
	const path = ownPath(page);
	useLayoutEffect(() => redirect(path), [path]);
	return null;
}

/** Whether a coordinator that did not hand its work over is live in `tab`. */
export function hasCoordinator(places: Places, tab: Tab): boolean {
	return addressesOf(tab).some((address) => isLeading(places.get(address)?.terminal.role ?? ""));
}

/**
 * The coordinator that an artifact stands beside, from the terminal `from`: that one when it is a coordinator, else the
 * active one of its tab, else that of its space. None: the space has no coordinator, or `from` is in none.
 */
export function coordinatorFor(places: Places, live: Live, from: string): string | undefined {
	const { terminal, space, tab } = places.get(from)!;
	if (isLeading(terminal.role)) return from;
	const inTab = activeCoordinator(teamOf({ ...space, tabs: [tab] }, live.terminals));
	return inTab ?? coordinatorFrom(places, live, from);
}

/**
 * The terminal that a link to a page beside the coordinator goes to, from the terminal `from`: the same one when its tab
 * has a coordinator, else the active coordinator of its space. None: the space has no coordinator, or `from` is in none.
 */
export function coordinatorFrom(places: Places, live: Live, from: string): string | undefined {
	const { space, tab } = places.get(from)!;
	if (hasCoordinator(places, tab)) return from;
	return space.kind === "space" ? activeCoordinator(teamOf(space, live.terminals)) : undefined;
}
