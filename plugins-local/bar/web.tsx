// The page side: the window's title bar, replaced by the built-in one over fewer entries. An entry's content renders where
// its plugin declares it; the bar and "Pages" only give it a place. So what an entry opened stays open when it moves
// between them, or when "Pages" closes.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { Components, componentOf, LinkBase, usePageSlot, useRegistry } from "@earendil-works/pi-roam/v1/web";
import {
	HostKeepsSignIn,
	type TitleBarEntry,
	TitleBarItem,
	TitleBarView,
	type TitleBarViewProps,
} from "@earendil-works/pi-roam/v1/web/chrome";
import { type Place, placeOf, rankOf } from "./entries.ts";
import { type EntryGroup, Group } from "./group.tsx";
import { PagesInRail } from "./hold.ts";
import { messages } from "./messages.ts";
import { PagesMenu } from "./pages-menu.tsx";
import styles from "./web.module.css";

export default defineFacet((_host, self) => {
	self.contribute(Components, [componentOf(TitleBarView, ShortBar, { replaces: true })]);
	self.contribute(Translations, messages.translations);
});

/**
 * The bar: the way Home or ☰, the alarms, the entries that stay, then "Live" and "Preview", which the built-in bar folds
 * from the end, each as one item. "Pages" is beside the account, where nothing folds; on a phone it has the groups too.
 */
function ShortBar(model: TitleBarViewProps) {
	const { BuiltIn, connection, form, home, items } = model;
	const shape = form === "phone" ? "phone" : "desktop";
	// As Pi's own bar finds its `host`: a program around the page gives a link base, keeps the sign-in, or both.
	const linkBase = useRegistry(LinkBase);
	const hosted = useRegistry(HostKeepsSignIn);
	const inBrowser = linkBase == null && hosted !== true;
	const [inRail] = usePageSlot(PagesInRail);
	const at = (place: Place) => items.filter(({ id }) => placeOf(id) === place);
	const groups = (["live", "preview"] as const).flatMap((name): EntryGroup[] => {
		const entries = at(name).sort((a, b) => rankOf(name, a.id) - rankOf(name, b.id));
		return entries.length === 0 ? [] : [{ name, entries }];
	});
	return (
		<>
			{/* The built-in bar sorts its entries by where they are declared, and this is before every page and plugin. */}
			{/* The mark to Home is one of them: the built-in bar leaves it out when it counts the room, so on a phone the
			 * account would go over the edge. */}
			{home === null ? null : <TitleBarItem>{home}</TitleBarItem>}
			{at("start").map(({ id, node }) => (
				<TitleBarItem key={id}>{node}</TitleBarItem>
			))}
			{at("alarm")
				.sort(byId)
				.map(({ id, node }) => (
					<TitleBarItem key={id}>
						<span className={styles.alarm} data-tenant-bar-alarm={shape}>
							{node}
						</span>
					</TitleBarItem>
				))}
			{at("stay")
				.sort(byId)
				.map(({ id, node }) => (
					<TitleBarItem key={id}>{node}</TitleBarItem>
				))}
			{shape === "phone"
				? null
				: groups.map((group) => (
						<TitleBarItem key={group.name}>
							<Group {...group} />
						</TitleBarItem>
					))}
			<BuiltIn
				{...model}
				connection={
					<>
						{connection}
						{inRail ? null : (
							<PagesMenu
								entries={at("pages").sort(byId)}
								form={shape}
								groups={shape === "phone" ? groups : []}
							/>
						)}
					</>
				}
				// The mark of the band (web.module.css), in the one place that is a child of the bar itself.
				home={inBrowser ? <span data-tenant-bar-band="" hidden /> : null}
				items={at("bar")}
			/>
		</>
	);
}

/** An entry that was an alarm mounts again as the last one: by id each one keeps its place. */
function byId(a: TitleBarEntry, b: TitleBarEntry): number {
	return (a.id ?? "") < (b.id ?? "") ? -1 : 1;
}
