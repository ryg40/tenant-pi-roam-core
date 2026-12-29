// The order of the pages in the right rail: what the server keeps in the config file, and how a list of page ids meets
// the pages that this Pi has now.

import {
	arr,
	bool,
	lit,
	method,
	nullable,
	obj,
	oneOf,
	Server,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { CHAT_PAGE } from "./first-look.ts";
import { hcWindowPlugin } from "./plugin.ts";

/** The most ids in one list: far more than a Pi has pages. */
const MOST = 200;

/** The id of a page of a plugin of this fork, such as `tenant.memory.memory`. */
const PageId = str({ max: 256, pattern: "^tenant(\\.[a-z0-9]+(-[a-z0-9]+)*){2,}$" });

const Ids = arr(PageId, { max: MOST });

/** The three visible sections of the right rail, in order. */
export const PAGE_SECTIONS = ["roam", "servr", "other"] as const;

/** One of the three visible sections. */
export type PageSection = (typeof PAGE_SECTIONS)[number];

/** All four saved lists, in the order of "Edit Pages". */
export const LIST_NAMES = [...PAGE_SECTIONS, "inactive"] as const;

/**
 * The default pages of "Roam" and "Servr", in the order for a Pi with no saved order. Core edition pages only: every
 * other page falls into "Other".
 */
const DEFAULT_PAGES: { readonly roam: readonly string[]; readonly servr: readonly string[] } = {
	roam: [
		"tenant.owner-tasks.tasks",
		"tenant.hc-agents.agents",
		...CHAT_PAGE.roam,
		"tenant.hc-roles.roles",
		"tenant.hc-start.start",
		"tenant.hc-terminal.terminal",
		"tenant.hc-files.files",
		"tenant.hc-machines.machines",
		"tenant.worktrees.worktrees",
		"tenant.todos.todos",
		"tenant.notes.notes",
		"tenant.quota.quota",
	],
	servr: [
		"tenant.artifacts.stored-pages",
		"tenant.servr.walkr",
		...CHAT_PAGE.servr,
		"tenant.servr.travelr",
		"tenant.configuratr.agent-setup",
		"tenant.memory.memory",
		"tenant.docsite.docs",
	],
};

const DEFAULT_SECTION = new Map<string, PageSection>([
	...DEFAULT_PAGES.roam.map((id) => [id, "roam"] as const),
	...DEFAULT_PAGES.servr.map((id) => [id, "servr"] as const),
]);

/** The default section of `id`: its named section, or `"other"` for any other page. */
export function defaultSection(id: string): PageSection {
	return DEFAULT_SECTION.get(id) ?? "other";
}

/** The ids of the pages in the three sections of the rail, and of those that it leaves out, each in its order. */
export const PageLists = obj({ roam: Ids, servr: Ids, other: Ids, inactive: Ids });

/** The ids of the pages in the three sections of the rail, and of those that it leaves out. */
export type PageLists = Static<typeof PageLists>;

/** The earlier two-list format, kept only for reading existing config files (`pages-file.ts`). */
export const OldPageLists = obj({ active: Ids, inactive: Ids });

/** The earlier two-list format. */
export type OldPageLists = Static<typeof OldPageLists>;

/** One of the four lists. */
export type ListName = keyof PageLists;

/** No order of the person: each page goes into its default section. */
export const NO_LISTS: PageLists = { roam: [], servr: [], other: [], inactive: [] };

/** What the config file says now. */
export const SavedPages = obj({
	lists: PageLists,
	/** The file of the administrator sets the lists, so nobody can save here. */
	fixed: bool(),
	/** What is wrong with a file, without its content; the lists are then the last good ones, or none. */
	fault: nullable(str()),
});

/** What the config file says now. */
export type SavedPages = Static<typeof SavedPages>;

/**
 * Why nothing was saved. `fixed`: the administrator's file sets the lists. `fault`: the file is not valid. `comment`: a
 * comment inside the old lists would go. `unwritable`: the system refused. `unread`: it was written, and Pi refuses to
 * read it.
 */
export const NotSaved = oneOf("fixed", "fault", "comment", "unwritable", "unread");

/** Why nothing was saved. */
export type NotSaved = Static<typeof NotSaved>;

/** A save that did not work. `detail` is for the person, or `""`. */
const SaveRefused = obj({ kind: lit("refused"), why: NotSaved, detail: str() });

/** A save that did not work. */
export type SaveRefused = Static<typeof SaveRefused>;

/** How a save ended. After `saved`, `SavedPages` has the new lists. */
export const PagesSaved = union([obj({ kind: lit("saved") }), SaveRefused]);

/** How a save ended. */
export type PagesSaved = Static<typeof PagesSaved>;

/** The saved order of the pages, for owners only. */
export const HcWindowPages = hcWindowPlugin.remote("pages", {
	version: 2,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { saved: SavedPages },
	methods: { save: method(PageLists, PagesSaved) },
});

/** Splits the old `{ active, inactive }` file format into the three sections, keeping each section's order. */
export function listsFromOld(old: OldPageLists): PageLists {
	const bySection: Record<PageSection, string[]> = { roam: [], servr: [], other: [] };
	for (const id of old.active) bySection[defaultSection(id)].push(id);
	return { ...bySection, inactive: [...old.inactive] };
}

/**
 * `lists` with each id once, at its first place, and each of `known` that is in none at the end of its default section.
 * An id that is not in `known` keeps its place: its plugin can come back.
 */
export function withPages(lists: PageLists, known: readonly string[]): PageLists {
	const seen = new Set<string>();
	const take = (ids: readonly string[]) => {
		const kept: string[] = [];
		for (const id of ids) {
			if (seen.has(id)) continue;
			seen.add(id);
			kept.push(id);
		}
		return kept;
	};
	const roam = take(lists.roam);
	const servr = take(lists.servr);
	const other = take(lists.other);
	const inactive = take(lists.inactive);
	const here = new Set(known);
	roam.push(...take(DEFAULT_PAGES.roam.filter((id) => here.has(id))));
	servr.push(...take(DEFAULT_PAGES.servr.filter((id) => here.has(id))));
	other.push(...take(known));
	return { roam, servr, other, inactive };
}

/** `lists` with `id` in the list `to`, before the id `before` there; `null`: at its end. */
export function movedTo(lists: PageLists, id: string, to: ListName, before: string | null): PageLists {
	const without: PageLists = {
		roam: lists.roam.filter((one) => one !== id),
		servr: lists.servr.filter((one) => one !== id),
		other: lists.other.filter((one) => one !== id),
		inactive: lists.inactive.filter((one) => one !== id),
	};
	const at = before === null ? -1 : without[to].indexOf(before);
	return { ...without, [to]: without[to].toSpliced(at < 0 ? without[to].length : at, 0, id) };
}
