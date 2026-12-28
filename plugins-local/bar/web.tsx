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
import { isValidElement, memo, type ReactNode, useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { type Place, placeOf, rankOf, URGENT_MARK } from "./entries.ts";
import { type EntryGroup, Group } from "./group.tsx";
import { PagesInRail } from "./hold.ts";
import { messages } from "./messages.ts";
import { PagesMenu } from "./pages-menu.tsx";
import styles from "./web.module.css";

/** The mark of the band (web.module.css), in the one place that is a child of the bar itself. */
const BAND = <span data-tenant-bar-band="" hidden />;

const EMPTY_GROUPS: readonly EntryGroup[] = [];

export default defineFacet((_host, self) => {
	self.contribute(Components, [componentOf(TitleBarView, ShortBar, { replaces: true })]);
	self.contribute(Translations, messages.translations);
});

/**
 * The bar: the way Home or ☰, the alarms, the entries that stay, then "Live" and "Preview", which the built-in bar folds
 * from the end, each as one item. "Pages" is beside the account, where nothing folds; on a phone it has the groups too.
 */
function ShortBar(model: TitleBarViewProps) {
	const { BuiltIn, account, connection, form, home, items, plugins, title } = model;
	const shape = form === "phone" ? "phone" : "desktop";
	// As Pi's own bar finds its `host`: a program around the page gives a link base, keeps the sign-in, or both.
	const linkBase = useRegistry(LinkBase);
	const hosted = useRegistry(HostKeepsSignIn);
	const inBrowser = linkBase == null && hosted !== true;
	const [inRail] = usePageSlot(PagesInRail);
	const [urgent, setUrgent] = useState<ReadonlySet<string>>(() => new Set());
	const onUrgent = useCallback((id: string, isUrgent: boolean) => {
		setUrgent((now) => {
			if (now.has(id) === isUrgent) return now;
			const next = new Set(now);
			if (isUrgent) next.add(id);
			else next.delete(id);
			return next;
		});
	}, []);
	const barItems = useStableEntries(useMemo(() => items.filter(({ id }) => placeOf(id) === "bar"), [items]));
	const at = (place: Place) => items.filter(({ id }) => placeOf(id, urgent) === place);
	const groups = (["live", "preview"] as const).flatMap((name): EntryGroup[] => {
		const entries = at(name).sort((a, b) => rankOf(name, a.id) - rankOf(name, b.id));
		return entries.length === 0 ? [] : [{ name, entries }];
	});
	// Alarms and staying entries share one keyed list so a stable-id entry promoted to alarm moves without remounting
	// its `TitleBarItem` or mutating `TitleBarContext`.
	const pinned = [
		...at("alarm")
			.sort(byId)
			.map((entry) => ({ entry, alarm: true })),
		...at("stay")
			.sort(byId)
			.map((entry) => ({ entry, alarm: false })),
	];
	const order = pinned.map(({ entry: { id } }) => id ?? "");
	const pagesEntries = at("pages").sort(byId);
	return (
		<>
			{/* The built-in bar sorts its entries by where they are declared, and this is before every page and plugin. */}
			{/* The mark to Home is one of them: the built-in bar leaves it out when it counts the room, so on a phone the
			 * account would go over the edge. */}
			{home === null ? null : <TitleBarItem>{home}</TitleBarItem>}
			{at("start").map(({ id, node }) => (
				<TitleBarItem key={id}>{node}</TitleBarItem>
			))}
			{pinned.map(({ entry: { id, node }, alarm }) => (
				<TitleBarItem key={id}>
					<WatchedEntry alarm={alarm} id={id ?? ""} onUrgent={onUrgent} shape={shape}>
						{node}
					</WatchedEntry>
				</TitleBarItem>
			))}
			{shape === "phone"
				? null
				: groups.map((group) => (
						<TitleBarItem key={group.name}>
							<Group {...group} />
						</TitleBarItem>
					))}
			<BuiltInBar
				account={account}
				BuiltIn={BuiltIn}
				connection={connection}
				form={form}
				inBrowser={inBrowser}
				inRail={inRail}
				items={barItems}
				order={order}
				pagesEntries={pagesEntries}
				pagesGroups={shape === "phone" ? groups : EMPTY_GROUPS}
				plugins={plugins}
				title={title}
			/>
		</>
	);
}

/** Wraps a pinned entry, marking alarms and watching for `data-tenant-bar-urgent` on stable-id entries. */
function WatchedEntry({
	id,
	alarm,
	shape,
	onUrgent,
	children,
}: {
	readonly id: string;
	readonly alarm: boolean;
	readonly shape: "desktop" | "phone";
	readonly onUrgent: (id: string, isUrgent: boolean) => void;
	readonly children: ReactNode;
}) {
	const ref = useRef<HTMLSpanElement>(null);
	useLayoutEffect(() => {
		const element = ref.current;
		if (element === null) return;
		const check = () => onUrgent(id, element.querySelector(`[${URGENT_MARK}]`) !== null);
		check();
		const observer = new MutationObserver(check);
		observer.observe(element, {
			attributes: true,
			attributeFilter: [URGENT_MARK],
			childList: true,
			subtree: true,
		});
		return () => {
			observer.disconnect();
			onUrgent(id, false);
		};
	}, [id, onUrgent]);
	return (
		<span className={styles.alarm} data-tenant-bar-alarm={alarm ? shape : undefined} ref={ref}>
			{children}
		</span>
	);
}

type BuiltInBarProps = {
	readonly BuiltIn: TitleBarViewProps["BuiltIn"];
	readonly account: TitleBarViewProps["account"];
	readonly connection: TitleBarViewProps["connection"];
	readonly form: TitleBarViewProps["form"];
	readonly inBrowser: boolean;
	readonly inRail: boolean;
	readonly items: readonly TitleBarEntry[];
	readonly order: readonly string[];
	readonly pagesEntries: readonly TitleBarEntry[];
	readonly pagesGroups: readonly EntryGroup[];
	readonly plugins: TitleBarViewProps["plugins"];
	readonly title: TitleBarViewProps["title"];
};

/** Skips re-rendering the built-in title bar (and its `useFold` layout reads and observer re-binds) on unchanged switches. */
const BuiltInBar = memo(function BuiltInBar({
	BuiltIn,
	account,
	connection,
	form,
	inBrowser,
	inRail,
	items,
	pagesEntries,
	pagesGroups,
	plugins,
	title,
}: BuiltInBarProps) {
	const shape = form === "phone" ? "phone" : "desktop";
	return (
		<BuiltIn
			account={account}
			BuiltIn={BuiltIn}
			connection={
				<>
					{connection}
					{inRail ? null : <PagesMenu entries={pagesEntries} form={shape} groups={pagesGroups} />}
				</>
			}
			form={form}
			home={inBrowser ? BAND : null}
			items={items}
			plugins={plugins}
			title={title}
		/>
	);
}, sameBuiltIn);

function sameBuiltIn(a: BuiltInBarProps, b: BuiltInBarProps): boolean {
	if (
		a.BuiltIn !== b.BuiltIn ||
		a.form !== b.form ||
		a.inBrowser !== b.inBrowser ||
		a.inRail !== b.inRail ||
		!sameEntries(a.items, b.items) ||
		!sameStrings(a.order, b.order) ||
		!sameNode(a.title, b.title) ||
		!sameNode(a.connection, b.connection) ||
		!sameNode(a.plugins, b.plugins) ||
		!sameNode(a.account, b.account)
	)
		return false;
	if (a.inRail) return true;
	return sameEntries(a.pagesEntries, b.pagesEntries) && sameGroups(a.pagesGroups, b.pagesGroups);
}

/** Keeps the previous array identity while its entries are the same objects in the same order. */
function useStableEntries(entries: readonly TitleBarEntry[]): readonly TitleBarEntry[] {
	const kept = useRef(entries);
	if (!sameEntries(kept.current, entries)) kept.current = entries;
	return kept.current;
}

function sameEntries(a: readonly TitleBarEntry[], b: readonly TitleBarEntry[]): boolean {
	return a.length === b.length && a.every((entry, i) => entry === b[i]);
}

function sameStrings(a: readonly string[], b: readonly string[]): boolean {
	return a.length === b.length && a.every((value, i) => value === b[i]);
}

function sameGroups(a: readonly EntryGroup[], b: readonly EntryGroup[]): boolean {
	if (a.length !== b.length) return false;
	for (let i = 0; i < a.length; i++) {
		const left = a[i];
		const right = b[i];
		if (left === undefined || right === undefined) return false;
		if (left.name !== right.name || !sameEntries(left.entries, right.entries)) return false;
	}
	return true;
}

/** Conservative equality for elements the chrome passes fresh on every route change (`account`, `plugins`). */
function sameNode(a: ReactNode, b: ReactNode): boolean {
	if (Object.is(a, b)) return true;
	if (!isValidElement(a) || !isValidElement(b)) return false;
	if (a.type !== b.type || a.key !== b.key) return false;
	return sameProps(a.props, b.props);
}

function sameProps(a: unknown, b: unknown): boolean {
	if (Object.is(a, b)) return true;
	if (typeof a !== "object" || a === null || typeof b !== "object" || b === null) return false;
	const left = Object.entries(a);
	const right = Object.entries(b);
	if (left.length !== right.length) return false;
	const rightMap = b as Record<string, unknown>;
	return left.every(([key, value]) => Object.hasOwn(b, key) && Object.is(value, rightMap[key]));
}

/** An entry that was an alarm mounts again as the last one: by id each one keeps its place. */
function byId(a: TitleBarEntry, b: TitleBarEntry): number {
	return (a.id ?? "") < (b.id ?? "") ? -1 : 1;
}
