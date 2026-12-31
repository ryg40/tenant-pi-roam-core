// The page side: the pages of Travelr and Walkr, and the owner's links to them in the title bar (which also publish
// Walkr's right-rail count and arrival toasts).

import { ButtonLink } from "@earendil-works/elanor-react";
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import {
	appView,
	HowToVoteIcon,
	pageHold,
	StepsIcon,
	slotOf,
	useHost,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import { useEffect, useEffectEvent, useRef } from "react";
import {
	isWalkrListVisible,
	type PageCount,
	PageCounts,
	TravelrApp,
	travelrRoute,
	useBarLink,
	useOwner,
	WalkrApp,
	walkrPath,
	walkrRoute,
} from "./hold.ts";
import { messages } from "./messages.ts";
import { servrPlugin } from "./plugin.ts";
import { type Toast, ToastItems } from "./toast-slot.ts";
import { TravelrView } from "./travelr-view.tsx";
import { usePageEntry } from "./use-page-entry.ts";
import type { WalkrArrival } from "./walkr-own.ts";
import { useVisibleWalkrWaiting, WalkrView } from "./walkr-view.tsx";
import styles from "./web.module.css";

export default defineFacet((_host, self) => {
	// Not listed: a listed app shows for everyone, and these are for owners. They get the links in the title bar.
	appView(self, {
		id: TravelrApp,
		title: messages.message("travelr"),
		icon: StepsIcon,
		component: TravelrView,
		route: travelrRoute,
		listed: false,
	});
	appView(self, {
		id: WalkrApp,
		title: messages.message("walkr"),
		icon: HowToVoteIcon,
		component: WalkrView,
		route: walkrRoute,
		listed: false,
	});
	pageHold(self, Links);
	self.contribute(Translations, messages.translations);
});

const PAGES = [TravelrApp, WalkrApp];

/** The links; nothing for a person who is not an owner, or without a servr. */
function Links() {
	return usePageEntry(useOwner(), PAGES) ? <OwnerLinks /> : null;
}

/** Updates only Walkr's key in `PageCounts`, returning the previous map unchanged when count and label match. */
function writePageCount(host: ReturnType<typeof useHost>, next: PageCount | undefined): void {
	slotOf(host, PageCounts).set((before) => {
		const had = before[WalkrApp];
		if (next === undefined) {
			if (had === undefined) return before;
			const { [WalkrApp]: _, ...rest } = before;
			return rest;
		}
		if (had !== undefined && had.count === next.count && had.label === next.label) return before;
		return { ...before, [WalkrApp]: next };
	});
}

function OwnerLinks() {
	const host = useHost();
	const travelr = useBarLink(TravelrApp);
	const walkr = useBarLink(WalkrApp);
	const { t } = useMessages(messages);
	const { count, failed, arrivals } = useVisibleWalkrWaiting();
	const none = !failed && (count ?? 0) === 0;
	const railCount = failed || count === null ? 0 : count;
	const railLabel = railCount > 0 ? t("waitingCount", railCount) : "";

	useEffect(() => {
		writePageCount(host, railCount > 0 ? { count: railCount, label: railLabel } : undefined);
	}, [host, railCount, railLabel]);
	useEffect(() => () => writePageCount(host, undefined), [host]);

	const lastSeq = useRef<number | null>(null);
	const emitArrivals = useEffectEvent((seq: number, items: readonly WalkrArrival[]) => {
		const added: Toast[] = items.map((item) => ({
			id: `servr:walkr:${seq}:${item.id}`,
			source: { name: t("walkr"), icon: "how_to_vote" },
			title: item.title || t("untitled"),
			...(item.repo === "" ? {} : { body: item.repo }),
			kind: "new",
			tag: t("waiting"),
			link: { path: walkrPath({ kind: "session", id: item.id }), label: t("open") },
		}));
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
		if (lastSeq.current === null) {
			lastSeq.current = arrivals.seq;
			return;
		}
		if (arrivals.seq === lastSeq.current) return;
		lastSeq.current = arrivals.seq;
		if (document.visibilityState !== "visible") return;
		if (isWalkrListVisible()) return;
		if (arrivals.items.length > 0) emitArrivals(arrivals.seq, arrivals.items);
	}, [failed, arrivals]);

	return (
		<>
			<TitleBarItem id={servrPlugin.id("open-travelr")}>
				<ButtonLink
					{...travelr}
					aria-label={t("travelr")}
					data-servr-link="travelr"
					hierarchy="tertiary"
					iconStart={<StepsIcon />}
				>
					<span className={styles.name}>{t("travelr")}</span>
				</ButtonLink>
			</TitleBarItem>
			<TitleBarItem id={servrPlugin.id("open-walkr")}>
				<ButtonLink
					{...walkr}
					aria-label={none ? t("walkr") : t("walkrWaiting", failed ? null : count)}
					data-servr-link="walkr"
					hierarchy="tertiary"
					iconStart={<HowToVoteIcon />}
				>
					<span className={styles.name}>{t("walkr")}</span>
					{none ? null : (
						<span className={styles.count} data-tenant-bar-count="">
							{failed ? "?" : count}
						</span>
					)}
				</ButtonLink>
			</TitleBarItem>
		</>
	);
}
