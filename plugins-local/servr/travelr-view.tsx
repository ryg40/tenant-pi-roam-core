// The Travelr view: mounts servr's compiled Travelr pages (`travelr-ui/`) inside a shadow root, with Pi Roam handling
// ownership, offline state, failed refresh banners, and in-app Back/Forward navigation.

import { Container, Notice } from "@earendil-works/elanor-react";
import {
	type AppProps,
	ErrorLine,
	type Held,
	NotAvailable,
	useAction,
	useHeld,
	useLinkHref,
	useLinks,
	useMe,
	useMessages,
	type ViewRoute,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useEffectEvent, useLayoutEffect, useRef } from "react";
import { TravelrApp, type TravelrShown, travelrOnServr, travelrPath, travelrRoute, useOnline } from "./hold.ts";
import light from "./light-page.module.css";
import { messages } from "./messages.ts";
import { PopOut } from "./pop-out.tsx";
import { Empty } from "./states.tsx";
import { type TravelrCalls, TravelrDesk } from "./travelr-desk.ts";
import styles from "./travelr-host.module.css";
import { TravelrOverview } from "./travelr-own.ts";
import { mountTravelr } from "./travelr-ui/travelr-ui.js";

/** Where a thing that is opened inside this app goes: to its own page. */
const DEFAULTS = { kind: "default" } as const;

const OVERVIEW = ["read", "overview"] as const;

function sameShown(a: TravelrShown, b: TravelrShown): boolean {
	if (a.kind === "overview" || a.kind === "repos") return b.kind === a.kind;
	return b.kind === a.kind && a.id === b.id;
}

/** Parses a Pi Roam link URL back into a `TravelrShown` when it targets this Pi and app. */
function travelrShownAt(href: string, base: string): TravelrShown | undefined {
	let url: URL;
	let home: URL;
	try {
		url = new URL(href, location.href);
		home = new URL(base, location.href);
	} catch {
		return undefined;
	}
	if (url.origin !== home.origin || url.searchParams.get("app") !== TravelrApp) return undefined;
	const before = home.pathname.replace(/\/$/, "");
	if (!url.pathname.startsWith(`${before}/`)) return undefined;
	const path = url.pathname.slice(before.length);
	if (path !== "/" && !path.startsWith("/-/")) return undefined;
	const piece = path === "/" ? "" : path.slice("/-/".length);
	const parts =
		piece === ""
			? []
			: piece.split("/").map((part) => {
					try {
						return decodeURIComponent(part);
					} catch {
						return part;
					}
				});
	return travelrRoute.parse(parts)?.value;
}

/** The Travelr app view. */
export function TravelrView({ focus, route }: AppProps<TravelrShown>) {
	const links = useLinks();
	const me = useMe();
	useLayoutEffect(() => {
		if (focus !== null) links.replace(focus, DEFAULTS);
	}, [focus, links]);
	return (
		<div className={`${light.light} ${styles.ground}`} data-servr-page="">
			{focus !== null || me === undefined ? null : me.kind === "person" && me.owner ? (
				<>
					<PopOut app={TravelrApp} path={travelrOnServr(route.value)} />
					<TravelrHeld route={route} />
				</>
			) : (
				<NotAvailable />
			)}
		</div>
	);
}

function TravelrHeld({ route }: { readonly route: ViewRoute<TravelrShown> }) {
	const hold = useHeld(TravelrOverview, {}, OVERVIEW);
	const online = useOnline();
	const { t } = useMessages(messages);
	switch (hold.kind) {
		case "loading":
			return null;
		case "unavailable":
			return <NotAvailable />;
		case "failed":
			return <ErrorLine text={hold.error} />;
		case "ready": {
			const { read, overview } = hold.held.data;
			if (!online && overview === null) {
				return (
					<Container className={styles.statePage} data-travelr="offline">
						<Empty title={t("offline")} />
					</Container>
				);
			}
			if (online && read.kind === "reading" && overview === null) {
				return (
					<Container className={styles.statePage} data-travelr="loading">
						<Empty title={t("reading")} />
					</Container>
				);
			}
			return <TravelrFrame held={hold.held} online={online} route={route} />;
		}
	}
}

function TravelrFrame({
	held,
	online,
	route,
}: {
	readonly held: Held<typeof TravelrOverview, typeof OVERVIEW>;
	readonly online: boolean;
	readonly route: ViewRoute<TravelrShown>;
}) {
	const box = useRef<HTMLDivElement>(null);
	const { overlap, pending } = useAction(held);
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	const { read, overview } = held.data;
	const shown = route.value;

	const calls: TravelrCalls = {
		sessions: (cursor) => overlap((ctx) => held.plain.sessions(cursor, ctx)),
		repo: (name) => overlap((ctx) => held.plain.repo(name, ctx)),
		initiative: (id) => overlap((ctx) => held.plain.initiative(id, ctx)),
		refresh: async () => {
			await overlap((ctx) => held.plain.refresh(ctx));
		},
		hrefOf: (target) => linkHref(travelrPath(target)),
		formatFailure: (failure) => t("failure", failure.why, failure.detail),
	};
	const newest = useRef(calls);
	const pendingNav = useRef<{ readonly fresh: boolean; readonly opener: HTMLElement } | undefined>(undefined);
	const mounted = useRef<{
		readonly desk: TravelrDesk;
		readonly ui: ReturnType<typeof mountTravelr>;
		lastShown: TravelrShown;
		wasOnline: boolean;
	}>(undefined);

	const follow = useEffectEvent((event: MouseEvent) => {
		if (
			event.defaultPrevented ||
			event.button !== 0 ||
			event.ctrlKey ||
			event.metaKey ||
			event.altKey ||
			event.shiftKey
		)
			return;
		const link = event.composedPath().find((each) => each instanceof HTMLAnchorElement);
		if (link === undefined) return;
		if ((link.target !== "" && link.target !== "_self") || link.hasAttribute("download")) return;
		const rawHref = link.getAttribute("href");
		if (rawHref === null) return;
		if (rawHref.startsWith("#")) {
			event.preventDefault();
			mounted.current?.ui.scrollTo(rawHref.slice(1));
			return;
		}
		const target = travelrShownAt(link.href, linkHref("/"));
		if (target === undefined) return;
		event.preventDefault();
		if (!sameShown(target, shown)) {
			pendingNav.current = { fresh: true, opener: link };
			route.go(target);
		}
	});

	const create = useEffectEvent((root: ShadowRoot) => {
		const desk = new TravelrDesk(() => newest.current, read, overview);
		return { desk, ui: mountTravelr(root, desk, shown), lastShown: shown, wasOnline: online };
	});

	useLayoutEffect(() => {
		newest.current = calls;
		const current = mounted.current;
		if (current === undefined) return;
		const reconnected = !current.wasOnline && online;
		current.wasOnline = online;
		if (current.desk.show(read, overview)) current.ui.update();
		else if (reconnected) current.ui.retryFailed();
		if (!sameShown(current.lastShown, shown)) {
			const nav = pendingNav.current;
			pendingNav.current = undefined;
			current.lastShown = shown;
			current.ui.navigate(shown, nav ?? { fresh: false });
		}
	});

	useEffect(() => {
		const host = box.current;
		if (host === null) return;
		const root = host.shadowRoot ?? host.attachShadow({ mode: "open" });
		const onClick = (event: Event) => follow(event as MouseEvent);
		root.addEventListener("click", onClick);
		const instance = create(root);
		mounted.current = instance;
		return () => {
			mounted.current = undefined;
			root.removeEventListener("click", onClick);
			instance.ui.unmount();
		};
	}, []);

	const staleFailure =
		online && read.kind === "read" && read.failure !== null ? { at: read.at, failure: read.failure } : null;

	return (
		<div className={styles.root} data-travelr={shown.kind}>
			{!online ? (
				<Notice.Root data-servr-offline="" semantic="warning">
					<Notice.Icon />
					<Notice.Title>{t("offline")}</Notice.Title>
				</Notice.Root>
			) : staleFailure !== null ? (
				<Notice.Root data-servr-old="" semantic="warning">
					<Notice.Icon />
					<Notice.Title>
						{t("old", staleFailure.at)} {t("failure", staleFailure.failure.why, staleFailure.failure.detail)}
					</Notice.Title>
					<Notice.Actions>
						<Notice.Action data-servr-retry="" disabled={pending} onClick={() => void calls.refresh()}>
							{t("retry")}
						</Notice.Action>
					</Notice.Actions>
				</Notice.Root>
			) : null}
			<div className={styles.servr} data-travelr-ui="" ref={box} />
		</div>
	);
}
