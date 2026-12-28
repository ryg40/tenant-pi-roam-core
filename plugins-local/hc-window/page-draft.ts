// The pages of the right rail as the person sees them: the saved order, and the edit that is not saved yet. The edit is
// in a slot of this browser tab, so it is still there when the rail folded or the person was on another page.

import {
	type Hold,
	plugin,
	type RegisteredApp,
	useAction,
	useHeld,
	useMe,
	useMessages,
	usePageSlot,
} from "@earendil-works/pi-roam/v1/web";
import { useMemo } from "react";
import { isKnownNonOwner, useOnline } from "./hold.ts";
import { messages } from "./messages.ts";
import {
	HcWindowPages,
	type ListName,
	movedTo,
	NO_LISTS,
	type PageLists,
	type PageSection,
	withPages,
} from "./page-lists.ts";
import { usePages } from "./pages.ts";
import { hcWindowPlugin } from "./plugin.ts";

/** An edit that is not saved. `failure`: why the last save did not work, in the words of the page. */
export type Draft = { readonly lists: PageLists; readonly failure: string | null };

/**
 * The edit of this tab; `null`: nobody edits. Not stored: a new tab would start in the middle of the edit of another one.
 */
export const PagesDraft = plugin(hcWindowPlugin.name).pageSlot<Draft | null>("pages-sections-draft", { initial: null });

const SAVED = ["saved"] as const;

/** The saved order as a page holds it, gated by `enabled` so it can wait until the first terminal is live. */
export function useSavedPages(enabled = true): Hold<typeof HcWindowPages, typeof SAVED> {
	const me = useMe();
	return useHeld(HcWindowPages, enabled && !isKnownNonOwner(me) ? {} : undefined, SAVED);
}

/** The pages of this Pi in each of the four lists. */
export type PagesIn = { readonly [list in ListName]: readonly RegisteredApp[] };

/** The pages of this Pi in the three visible sections of the menu. */
export type SectionPages = { readonly [section in PageSection]: readonly RegisteredApp[] };

/** The pages that this Pi has now, in the order of `lists`. */
export function usePagesIn(lists: PageLists): PagesIn {
	const pages = usePages();
	return useMemo(() => {
		const byId = new Map<string, RegisteredApp>(pages.map((page) => [page.id, page]));
		const here = (ids: readonly string[]) => ids.flatMap((id) => byId.get(id) ?? []);
		const all = withPages(lists, [...byId.keys()]);
		return {
			roam: here(all.roam),
			servr: here(all.servr),
			other: here(all.other),
			inactive: here(all.inactive),
		};
	}, [pages, lists]);
}

const NO_SECTION_PAGES: SectionPages = { roam: [], servr: [], other: [] };

/**
 * The pages for the menu, by section. None until the saved order is known: a page would change its place under the
 * pointer.
 */
export function useSectionPages(enabled = true): SectionPages {
	const hold = useSavedPages(enabled);
	const { roam, servr, other } = usePagesIn(hold.kind === "ready" ? hold.held.data.saved.lists : NO_LISTS);
	return useMemo(
		() => (hold.kind === "loading" ? NO_SECTION_PAGES : { roam, servr, other }),
		[hold.kind, roam, servr, other],
	);
}

/** The edit of the pages: what the person does with it. */
export type PagesEditing = {
	/** `null`: nobody edits. */
	readonly draft: Draft | null;
	/** The pages in the lists of the edit. */
	readonly pages: PagesIn;
	/** Starts an edit; none while the saved order is not known, or the administrator sets it. */
	readonly start: (() => void) | undefined;
	/** Puts a page into a list, before another one there; `null`: at its end. */
	readonly put: (id: string, to: ListName, before: string | null) => void;
	/** After a save that worked nobody edits, except when the edit changed meanwhile; else the edit says why. */
	readonly save: () => Promise<void>;
	readonly canSave: boolean;
	readonly isSaving: boolean;
	readonly discard: () => void;
	/** Whether the administrator sets the order. */
	readonly isFixed: boolean;
};

/** The edit of the pages of this tab. */
export function usePagesEditing(enabled = true): PagesEditing {
	const { t } = useMessages(messages);
	const hold = useSavedPages(enabled);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const saved = held?.data.saved;
	const action = useAction(held);
	const online = useOnline();
	const allPages = usePages();
	const known = useMemo(() => allPages.map(({ id }) => id), [allPages]);
	const [draft, setDraft] = usePageSlot(PagesDraft);
	const pages = usePagesIn(draft?.lists ?? NO_LISTS);
	const { run, pending } = action;
	return useMemo(
		() => ({
			draft,
			pages,
			start:
				saved === undefined || saved.fixed
					? undefined
					: () => setDraft({ lists: withPages(saved.lists, known), failure: null }),
			put: (id, to, before) =>
				setDraft((now) => now && { ...now, lists: movedTo(withPages(now.lists, known), id, to, before) }),
			save: async () => {
				if (held === undefined || draft === null) return;
				const lists = withPages(draft.lists, known);
				const done = await run((ctx) => held.plain.save(lists, ctx));
				if (done.kind === "busy") return;
				const failure =
					done.kind === "failed"
						? t("pagesFailed", done.error)
						: done.value.kind === "refused"
							? t("pagesNotSaved", done.value)
							: null;
				// The rail can fold and open while a slow save runs, so the edit can be a newer one: that one stays.
				// A refusal in that time makes a new draft with the same lists.
				if (failure === null) setDraft((now) => (now?.lists === draft.lists ? null : now));
				else setDraft((now) => now && { ...now, failure });
			},
			canSave: held !== undefined && online,
			isSaving: pending,
			discard: () => setDraft(null),
			isFixed: saved?.fixed === true,
		}),
		[draft, pages, saved, known, setDraft, held, run, t, online, pending],
	);
}
