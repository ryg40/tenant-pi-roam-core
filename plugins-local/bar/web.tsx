// The page side: the window's title bar, replaced by the built-in one over fewer entries. An entry's content renders where
// its plugin declares it; the bar and "Pages" only give it a place. So what an entry opened stays open when it moves
// between them, or when "Pages" closes.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { Components, componentOf } from "@earendil-works/pi-roam/v1/web";
import {
	type TitleBarEntry,
	TitleBarItem,
	TitleBarView,
	type TitleBarViewProps,
} from "@earendil-works/pi-roam/v1/web/chrome";
import { type Place, placeOf } from "./entries.ts";
import { messages } from "./messages.ts";
import { PagesMenu } from "./pages-menu.tsx";
import styles from "./web.module.css";

export default defineFacet((_host, self) => {
	self.contribute(Components, [componentOf(TitleBarView, ShortBar, { replaces: true })]);
	self.contribute(Translations, messages.translations);
});

/** The bar: the way Home or ☰, the alarms, then the entries that stay, and "Pages" beside the account, where nothing folds. */
function ShortBar(model: TitleBarViewProps) {
	const { BuiltIn, connection, form, home, items } = model;
	const shape = form === "phone" ? "phone" : "desktop";
	const at = (place: Place) => items.filter(({ id }) => placeOf(id) === place);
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
			<BuiltIn
				{...model}
				connection={
					<>
						{connection}
						<PagesMenu entries={at("pages").sort(byId)} form={shape} />
					</>
				}
				home={null}
				items={at("bar")}
			/>
		</>
	);
}

/** An entry that was an alarm mounts again as the last one: by id each one keeps its place. */
function byId(a: TitleBarEntry, b: TitleBarEntry): number {
	return (a.id ?? "") < (b.id ?? "") ? -1 : 1;
}
