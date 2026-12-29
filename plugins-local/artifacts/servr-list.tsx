// The list of the stored pages: servr's own page (`servr-ui/`), drawn into a part of the Pi's page.

import { isChordError } from "@earendil-works/pi-roam/v1";
import {
	type Held,
	navigate,
	slotOf,
	useAction,
	useHost,
	useLinkHref,
	usePageSlot,
	type ViewRoute,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useEffectEvent, useLayoutEffect, useRef } from "react";
import styles from "./artifacts-view.module.css";
import {
	ListResult,
	Looking,
	pathTo,
	ReturnFocus,
	type ReturnTarget,
	type Shown,
	shownAt,
	useOnline,
	useShows,
	useSplitPath,
	useUnopenedSlugs,
} from "./hold.ts";
import type { ListPageData, ListQuery, StoredPages } from "./own.ts";
import { type Calls, Desk, type ListHold, type ReadSummary } from "./servr-desk.ts";
import { listQueryFromView } from "./servr-page.ts";
import { fromFragment, mountArtifactr } from "./servr-ui/artifactr-ui.js";

/** Input types that take no typed text: plain keys on them belong to the page's shortcuts, not the input. */
const NO_TEXT_INPUTS: ReadonlySet<string> = new Set([
	"button",
	"checkbox",
	"color",
	"file",
	"image",
	"radio",
	"range",
	"reset",
	"submit",
]);

/** A function key's `event.key`. */
const FUNCTION_KEY = /^F([1-9]|1[0-2])$/;

/** Whether `event` is a plain key typed into a text field or select inside the shadow root. */
function isShadowFieldKey(event: KeyboardEvent): boolean {
	if (event.ctrlKey || event.metaKey || event.altKey || event.key === "Escape" || FUNCTION_KEY.test(event.key))
		return false;
	const target = event.composedPath()[0];
	if (!(target instanceof HTMLElement)) return false;
	if (target.tagName === "TEXTAREA" || target.tagName === "SELECT") return true;
	return target.tagName === "INPUT" && !NO_TEXT_INPUTS.has(target.getAttribute("type") ?? "text");
}

/** The live or the archived list. */
export function ServrList({
	held,
	summary,
	activeQuery,
	listHold,
	initialPage,
	onSelectQuery,
	archived,
	alone,
	route,
}: {
	readonly held: Held<typeof StoredPages, readonly ["summary"]>;
	readonly summary: ReadSummary;
	readonly activeQuery: ListQuery;
	readonly listHold: ListHold;
	readonly initialPage: ListPageData;
	readonly onSelectQuery: (query: ListQuery) => void;
	readonly archived: boolean;
	readonly alone: boolean;
	readonly route: ViewRoute<Shown>;
}) {
	const box = useRef<HTMLDivElement>(null);
	const host = useHost();
	const { overlap } = useAction(held);
	const linkHref = useLinkHref();
	const splitPath = useSplitPath();
	const [looking, setLooking] = usePageSlot(Looking);
	const [returnFocus, setReturnFocus] = usePageSlot(ReturnFocus);
	const unopened = useUnopenedSlugs();
	const online = useOnline();
	const shows = useShows();
	const which = archived ? "archived" : "live";

	const parseQuery = (archive: boolean, query: string): ListQuery | null =>
		listQueryFromView(fromFragment(query, archive), archive);

	const calls: Calls = {
		parseQuery,
		select: onSelectQuery,
		online: () => online,
		changes: async (batch) => {
			const res = await overlap(async (ctx) => {
				try {
					return { kind: "done" as const, value: await held.plain.changes(batch, ctx) };
				} catch (error) {
					if (isChordError(error) && error.code === "forbidden") {
						return { kind: "refused" as const, code: "FORBIDDEN", error: error.message };
					}
					throw error;
				}
			});
			return res.kind === "failed" ? res : res.value;
		},
		entries: (query) => overlap((ctx) => held.plain.entries(query, ctx)),
		pictures: (query) => overlap((ctx) => held.plain.pictures(query, ctx)),
		download: (slug, version) => overlap((ctx) => held.plain.download({ slug, version }, ctx)),
		refresh: () => overlap((ctx) => held.plain.refresh(ctx)),
		sync: (when) => overlap((ctx) => held.plain.sync(when, ctx)),
		shows: () => box.current?.checkVisibility() === true,
		addressOf: (slug) => linkHref(pathTo({ kind: "page", slug })),
		listAddress: (archive) => linkHref(pathTo({ kind: archive ? "archive" : "pages" })),
		walkrAddress: () => (alone ? linkHref(pathTo({ kind: "walkr" })) : undefined),
		kept: (archive) => {
			const raw = looking[archive ? "archived" : "live"];
			return parseQuery(archive, raw) === null ? "" : raw;
		},
		keep: (archive, query) => {
			if (parseQuery(archive, query) === null) return;
			const key = archive ? "archived" : "live";
			setLooking((before) => (before[key] === query ? before : { ...before, [key]: query }));
		},
	};
	const newest = useRef(calls);
	const pendingFocus = useRef<ReturnTarget | null>(returnFocus);
	const page = useRef<{ readonly desk: Desk; readonly drawn: ReturnType<typeof mountArtifactr> }>(undefined);

	/** Applies any remembered return focus once after Back or switching Live/Archived, never at a poll. */
	const applyReturnFocus = (drawn: ReturnType<typeof mountArtifactr>) => {
		const target = pendingFocus.current;
		if (target === null || target.archived !== archived) return;
		pendingFocus.current = null;
		setReturnFocus(null);
		if (target.kind === "page") drawn.focusPageLink(target.slug, target.control);
		else drawn.focusList();
	};

	/** Follows a link of servr's page in place, as the host of this page moves it. Other presses stay the browser's. */
	const follow = useEffectEvent((event: MouseEvent) => {
		if (event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey) return;
		const link = event.composedPath().find((each) => each instanceof HTMLAnchorElement);
		const to = link === undefined || !link.hasAttribute("href") ? undefined : shownAt(link.href);
		if (to === undefined || (event.shiftKey && to.kind !== "page")) return;
		event.preventDefault();
		if (to.kind === "page") {
			const control = link?.classList.contains("primary") ? "open" : "title";
			setReturnFocus({ kind: "page", slug: to.slug, control, archived });
			const split = event.shiftKey ? splitPath(to.slug) : undefined;
			if (split === undefined) route.go(to);
			else navigate(split);
			return;
		}
		if (to.kind === "pages" || to.kind === "archive") {
			const nextArchived = to.kind === "archive";
			if (nextArchived === archived) {
				page.current?.drawn.focusList();
				return;
			}
			setReturnFocus({ kind: "list", archived: nextArchived });
		}
		route.go(to);
	});

	const draw = useEffectEvent((root: ShadowRoot) => {
		const desk = new Desk(() => newest.current, summary, activeQuery, listHold, unopened, slotOf(host, ListResult));
		return { desk, drawn: mountArtifactr(root, desk, archived, { ...initialPage, next: null }) };
	});

	const wasOnline = useRef(online);
	const wasShown = useRef(shows);
	useLayoutEffect(() => {
		newest.current = calls;
		pendingFocus.current = returnFocus;
		const reconnected = online && !wasOnline.current;
		const becameShown = shows && !wasShown.current;
		wasOnline.current = online;
		wasShown.current = shows;
		const current = page.current;
		if (current === undefined) return;
		const { listChanged, reloadView, marksChanged, recovered } = current.desk.show(
			summary,
			activeQuery,
			listHold,
			unopened,
		);
		if (marksChanged) current.drawn.marksChanged();
		if (reconnected) {
			current.drawn.retryPictures("all");
			void current.desk.reconnect(() => current.drawn.listChanged(true));
		} else {
			if (recovered) current.drawn.retryPictures("failed");
			if (reloadView || listChanged) current.drawn.listChanged(reloadView);
			if (becameShown) {
				current.desk.sync("open");
				if (!recovered) current.drawn.retryPictures("return");
				applyReturnFocus(current.drawn);
			}
		}
	});

	// The list and the marks reach the drawn page above: only the other list needs a new one.
	// biome-ignore lint/correctness/useExhaustiveDependencies: `archived` is read in `draw` and `applyReturnFocus`.
	useEffect(() => {
		const host = box.current;
		if (host === null) return;
		const root = host.shadowRoot ?? host.attachShadow({ mode: "open" });
		const onClick = (event: Event) => follow(event as MouseEvent);
		// Pi's window key dispatcher reads `document.activeElement`, which stops at the shadow host, so plain keys typed
		// in servr's filter or selects would otherwise start Pi shortcuts.
		const onKeyDown = (event: Event) => {
			if (isShadowFieldKey(event as KeyboardEvent)) event.stopPropagation();
		};
		root.addEventListener("click", onClick);
		root.addEventListener("keydown", onKeyDown);
		const drawn = draw(root);
		page.current = drawn;
		drawn.desk.sync("open");
		applyReturnFocus(drawn.drawn);
		return () => {
			page.current = undefined;
			root.removeEventListener("click", onClick);
			root.removeEventListener("keydown", onKeyDown);
			drawn.desk.dispose();
			drawn.drawn.unmount();
		};
	}, [archived]);

	return <div className={styles.servr} data-artifacts-list={which} ref={box} />;
}
