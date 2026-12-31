// The page side: the page of the stored pages, one of them for the window of terminals, and the owner's link to it in the
// title bar (which also publishes the right-rail count and arrival toasts).

import { ButtonLink } from "@earendil-works/elanor-react";
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import {
	appView,
	Components,
	componentOf,
	DescriptionIcon,
	pageHold,
	slotOf,
	useHost,
	useLinkHref,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import { useEffect, useEffectEvent, useRef } from "react";
import { ArtifactsView } from "./artifacts-view.tsx";
import {
	ArtifactsApp,
	type PageCount,
	PageCounts,
	pathTo,
	shownRoute,
	useOwner,
	useShows,
	useUnopened,
	useWayIn,
} from "./hold.ts";
import { messages } from "./messages.ts";
import type { Arrival } from "./own.ts";
import { artifactsPlugin } from "./plugin.ts";
import { SplitPage } from "./split-page.ts";
import { SplitPageView } from "./split-view.tsx";
import { type Toast, ToastItems } from "./toast-slot.ts";
import { usePageEntry } from "./use-page-entry.ts";
import styles from "./web.module.css";

export default defineFacet((_host, self) => {
	// Not listed: a listed app shows for everyone, and this one is for owners. They get the link in the title bar.
	appView(self, {
		id: ArtifactsApp,
		title: messages.message("title"),
		icon: DescriptionIcon,
		component: ArtifactsView,
		route: shownRoute,
		listed: false,
	});
	pageHold(self, ArtifactsLink);
	self.contribute(Components, [componentOf(SplitPage, SplitPageView)]);
	self.contribute(Translations, messages.translations);
});

const PAGES = [ArtifactsApp];

/** The link; nothing for a person who is not an owner, or without a store. */
function ArtifactsLink() {
	return usePageEntry(useOwner(), PAGES) ? <OwnerLink /> : null;
}

/** Updates only Artifactr's key in `PageCounts`, returning the previous map unchanged when count and label match. */
function writePageCount(host: ReturnType<typeof useHost>, next: PageCount | undefined): void {
	slotOf(host, PageCounts).set((before) => {
		const had = before[ArtifactsApp];
		if (next === undefined) {
			if (had === undefined) return before;
			const { [ArtifactsApp]: _, ...rest } = before;
			return rest;
		}
		if (had !== undefined && had.count === next.count && had.label === next.label) return before;
		return { ...before, [ArtifactsApp]: next };
	});
}

function OwnerLink() {
	const host = useHost();
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	const { slugs, failed, arrivals } = useUnopened();
	const way = useWayIn();
	const shows = useShows();
	const count = slugs?.length ?? 0;
	const none = !failed && count === 0;
	const railCount = failed ? 0 : count;
	const railLabel = railCount > 0 ? t("unopenedCount", railCount) : "";

	useEffect(() => {
		writePageCount(host, railCount > 0 ? { count: railCount, label: railLabel } : undefined);
	}, [host, railCount, railLabel]);
	useEffect(() => () => writePageCount(host, undefined), [host]);

	const lastSeq = useRef<number | null>(null);
	const sent = useRef(new Set<string>());
	const emitArrivals = useEffectEvent((items: readonly Arrival[]) => {
		const added: Toast[] = [];
		for (const item of items) {
			if (sent.current.has(item.slug)) continue;
			sent.current.add(item.slug);
			added.push({
				id: `artifacts:${item.slug}`,
				source: { name: t("title"), icon: "description" },
				title: item.title || t("untitled"),
				...(item.repo === "" ? {} : { body: item.repo }),
				kind: "new",
				link: { path: pathTo({ kind: "page", slug: item.slug }), label: t("open") },
			});
		}
		if (added.length === 0) return;
		// Reverse so `tenant.toasts`'s top-push leaves the newest arrival on top.
		added.reverse();
		const ids = new Set(added.map((one) => one.id));
		slotOf(host, ToastItems).set((before) => [...before.filter((one) => !ids.has(one.id)), ...added]);
	});

	useEffect(() => {
		if (failed || arrivals.seq === 0) {
			lastSeq.current = null;
			return;
		}
		const prev = lastSeq.current;
		lastSeq.current = arrivals.seq;
		if (prev === null || arrivals.seq === prev || arrivals.items.length === 0) return;
		if (
			document.visibilityState !== "visible" ||
			[...document.querySelectorAll<HTMLElement>('[data-artifacts-list="live"]')].some((el) => el.checkVisibility())
		) {
			return;
		}
		emitArrivals(arrivals.items);
	}, [failed, arrivals]);

	return (
		<TitleBarItem id={artifactsPlugin.id("open")}>
			<ButtonLink
				aria-current={shows ? "page" : undefined}
				aria-label={none ? t("title") : t("titleUnopened", failed ? null : count)}
				data-artifacts-link=""
				hierarchy="tertiary"
				href={linkHref(way)}
				iconStart={<DescriptionIcon />}
			>
				<span className={styles.name}>{t("title")}</span>
				{none ? null : (
					<span className={styles.count} data-tenant-bar-count="">
						{failed ? "?" : count}
					</span>
				)}
			</ButtonLink>
		</TitleBarItem>
	);
}
