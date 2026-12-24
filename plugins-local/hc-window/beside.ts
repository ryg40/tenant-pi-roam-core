// What stands beside the coordinator, as the address of the window names it. A page: `~beside`, the id of the page's app,
// and that page's own piece; these pages are those of the title bar's groups "Live" and "Preview". Or an artifact, one
// stored page of `tenant.artifacts` that has the place of the other views too: `~artifact` and its slug.

import type { ViewId } from "@earendil-works/pi-roam/v1";
import { homePath, plugin, redirect } from "@earendil-works/pi-roam/v1/web";
import { useLayoutEffect } from "react";
import { addressesOf } from "./grid.ts";
import type { Live, Tab } from "./own.ts";
import type { Places } from "./places.ts";
import { activeCoordinator, teamOf } from "./team.ts";

/** The segment after which the page beside the coordinator stands. No terminal has this name. */
const BESIDE = "~beside";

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
	].map((app) => [app, app]),
);

/** A page beside the coordinator: its app, and that app's own piece of the address. */
export type BesidePage = { readonly kind: "page"; readonly app: ViewId; readonly piece: readonly string[] };

/** What stands beside the coordinator. `app` is the app that it is of. */
export type Beside = BesidePage | { readonly kind: "artifact"; readonly app: ViewId; readonly slug: string };

/** The list of the stored pages, beside the coordinator. */
export const STORED_PAGES: BesidePage = { kind: "page", app: StoredPagesApp, piece: [] };

/** The page of the app with the id `app`, if it can stand beside the coordinator. */
export function besideAt(app: string, piece: readonly string[]): BesidePage | undefined {
	const known = PAGES.get(app);
	return known && { kind: "page", app: known, piece };
}

/** Where in the window's address the part begins that `besideOf` reads; -1: it has none. */
export function besideStart(segments: readonly string[]): number {
	return segments.findIndex((segment) => segment === BESIDE || segment === ARTIFACT);
}

/** What the end of the window's address names, from `~beside` or `~artifact` on. */
export function besideOf([start, first, ...rest]: readonly string[]): Beside | undefined {
	if (first === undefined) return undefined;
	if (start === BESIDE) return besideAt(first, rest);
	return start === ARTIFACT && rest.length === 0 ? { kind: "artifact", app: StoredPagesApp, slug: first } : undefined;
}

/** The end of the window's address for a page. */
export const besideSegments = ({ app, piece }: BesidePage): readonly string[] => [BESIDE, app, ...piece];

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
	return addressesOf(tab).some((address) => places.get(address)?.terminal.role === "coordinator");
}

/**
 * The coordinator that an artifact stands beside, from the terminal `from`: that one when it is a coordinator, else the
 * active one of its tab, else that of its space. None: the space has no coordinator, or `from` is in none.
 */
export function coordinatorFor(places: Places, live: Live, from: string): string | undefined {
	const { terminal, space, tab } = places.get(from)!;
	if (terminal.role === "coordinator") return from;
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
