// One view: the page of another plugin for one terminal, drawn here by its registered app. Pi Roam's registry of apps
// (`Apps`) gives the component, so the view is part of this page: it shares its connection, its sign-in, its commands
// and its reloads, which a frame would not.

import { EmptyState } from "@earendil-works/elanor-react";
import {
	Apps,
	homePath,
	navigate,
	plugin,
	type RegisteredApp,
	useLinkHref,
	useMessages,
	useNarrowViewport,
	usePageSlot,
	useRegistry,
} from "@earendil-works/pi-roam/v1/web";
import { type MouseEvent, memo, useCallback, useLayoutEffect, useMemo, useRef } from "react";
import { RESUME_PROGRAMS } from "./first-look.ts";
import { Chats, NoChats, REMEMBERED, StartedChats } from "./hold.ts";
import { messages } from "./messages.ts";
import styles from "./pane-view.module.css";
import type { Places } from "./places.ts";

/** The two views of a terminal, by the ids of the pages that draw them. */
const VIEWS = {
	terminal: plugin("tenant.hc-terminal").app("terminal"),
	chat: plugin("tenant.hc-chat").app("chat"),
} as const;

/** Shared empty arrays so `Drawn` never breaks `memo` on the hosted terminal or chat page. */
const EMPTY_PATH: readonly never[] = [];
const EMPTY_INNER: readonly string[] = [];

/** One of the views of a terminal. */
export type View = keyof typeof VIEWS;

/** Which terminals show as a chat (none without `hasChat`): decided when one opens in `shown`, then only by the person. */
export function useViews(
	places: Places,
	shown: readonly string[],
): {
	readonly hasChat: boolean;
	readonly viewOf: (address: string) => View;
	readonly setView: (address: string, view: View) => void;
} {
	const hasChat = useRegistry(Apps)?.byId.has(VIEWS.chat) ?? false;
	const [chats, setChats] = usePageSlot(Chats);
	const [noChats, setNoChats] = usePageSlot(NoChats);
	const [started, setStarted] = usePageSlot(StartedChats);
	const narrow = useNarrowViewport();
	/** What showed after the last render: the view of these is decided. */
	const opened = useRef<readonly string[]>([]);
	/** The coordinator that opens as a chat with this render. A narrow page shows one terminal at most. */
	const starting = shown.find((one) => {
		if (!narrow || opened.current.includes(one) || started.includes(one)) return false;
		const terminal = places.get(one)?.terminal;
		return terminal?.role === "coordinator" && terminal.group !== null && RESUME_PROGRAMS.has(terminal.program);
	});
	const viewOf = useCallback(
		(address: string): View => {
			const isStarted = address === starting || started.includes(address);
			return hasChat && (chats.includes(address) || (isStarted && !noChats.includes(address))) ? "chat" : "terminal";
		},
		[hasChat, chats, noChats, started, starting],
	);
	const setView = useCallback(
		(address: string, view: View) => {
			const without = (now: readonly string[]) => now.filter((one) => one !== address);
			const withIt = (now: readonly string[]) => [address, ...without(now)].slice(0, REMEMBERED);
			setChats(view === "chat" ? withIt : without);
			setNoChats(view === "chat" ? without : withIt);
		},
		[setChats, setNoChats],
	);
	useLayoutEffect(() => {
		opened.current = shown;
		if (starting !== undefined) setStarted((now) => [...now, starting]);
	});
	return useMemo(() => ({ hasChat, viewOf, setView }), [hasChat, viewOf, setView]);
}

/** The view of the terminal at `address`. `onOpen`: a link or a step inside it asks for a view of a terminal. */
export const PaneView = memo(function PaneView({
	address,
	created = 0,
	view,
	onOpen,
}: {
	readonly address: string;
	/** When hc started this terminal (`created_ms`), or 0 when unknown. */
	readonly created?: number;
	readonly view: View;
	readonly onOpen: (address: string, view: View) => void;
}) {
	const app = useRegistry(Apps)?.byId.get(VIEWS[view])?.value;
	const { t } = useMessages(messages);
	const linkHref = useLinkHref();
	// A link to the terminal or the chat of a terminal stays in the window; every other link is the page's.
	const onClick = useCallback(
		(event: MouseEvent) => {
			if (!isPlainClick(event)) return;
			const link = event.target instanceof Element ? event.target.closest("a") : null;
			const page = link === null ? undefined : pageAt(link.href, linkHref("/"));
			const asked = page && viewOfPage(page);
			if (asked === undefined) return;
			event.preventDefault();
			onOpen(asked.address, asked.view);
		},
		[linkHref, onOpen],
	);
	const onDrawnOpen = useCallback((asked: string) => onOpen(asked, view), [onOpen, view]);
	return (
		<div
			className={styles.pane}
			data-hc-created={created || undefined}
			data-hc-pane={address}
			data-hc-view={app === undefined ? undefined : view}
			key={created}
			onClickCapture={onClick}
			tabIndex={-1}
		>
			{app === undefined ? (
				<EmptyState.Root data-tenant-empty="">
					<EmptyState.Body>
						<EmptyState.Copy>
							<EmptyState.Title level={2}>{t("noPlugin", `tenant.hc-${view}`)}</EmptyState.Title>
						</EmptyState.Copy>
					</EmptyState.Body>
				</EmptyState.Root>
			) : (
				<Drawn address={address} app={app} key={view} onOpen={onDrawnOpen} />
			)}
		</div>
	);
});

/** The page of `app`, as at its own address with the terminal's address as its piece. */
const Drawn = memo(function Drawn({
	app,
	address,
	onOpen,
}: {
	readonly app: RegisteredApp;
	readonly address: string;
	readonly onOpen: (address: string) => void;
}) {
	const { route: shape, component: Page } = app;
	const parsed = useMemo(() => shape?.parse(address.split("/")), [shape, address]);
	const to = useCallback(
		(value: never, inner: readonly string[] = []) => {
			const piece = [...(shape?.format(value) ?? []), ...inner];
			const asked = viewOfPage({ app: app.id, piece });
			if (asked === undefined) navigate(homePath(piece, app.id));
			else onOpen(asked.address);
		},
		[shape, app.id, onOpen],
	);
	const value = parsed?.value;
	const inner = parsed?.inner ?? EMPTY_INNER;
	const route = useMemo(() => ({ value, inner, go: to, replace: to }), [value, inner, to]);
	return <Page focus={null} path={EMPTY_PATH} root={null} route={route} />;
});

/** A click of React or of the browser. */
type Press = Pick<MouseEvent, "button" | "ctrlKey" | "metaKey" | "shiftKey" | "altKey">;

/** Whether a click follows a link in this page: the browser has its own use for the others. */
export function isPlainClick({ button, ctrlKey, metaKey, shiftKey, altKey }: Press): boolean {
	return button === 0 && !ctrlKey && !metaKey && !shiftKey && !altKey;
}

/** Whether a click has Shift and nothing else: a browser opens a window for it, when a link does not take it. */
export function isShiftClick({ button, ctrlKey, metaKey, shiftKey, altKey }: Press): boolean {
	return button === 0 && shiftKey && !ctrlKey && !metaKey && !altKey;
}

/** A page of this Pi: the id of its app, and its piece of the address. */
export type PageAt = { readonly app: string; readonly piece: readonly string[] };

/** The page of an app that `href` names, if it names one that can be read. `start`: what every address of this Pi starts with. */
export function pageAt(href: string, start: string): PageAt | undefined {
	const url = new URL(href, location.href);
	const home = new URL(start, location.href);
	const before = home.pathname.replace(/\/$/, "");
	const app = url.searchParams.get("app");
	if (app === null || url.origin !== home.origin || !url.pathname.startsWith(`${before}/`)) return undefined;
	const path = url.pathname.slice(before.length);
	if (path !== "/" && !path.startsWith("/-/")) return undefined;
	const segments = path.slice("/-/".length).split("/");
	try {
		return { app, piece: segments.filter((one) => one !== "").map(decodeURIComponent) };
	} catch {
		// A `%` that starts no character: the link stays the browser's.
		return undefined;
	}
}

/** The piece of the chat page's address that names the list of all chats (`tenant.hc-chat`, `route.ts`), and no terminal. */
const CHAT_LIST = "~list";

/** The terminal and the view that a page of this Pi is, if it is one. */
export function viewOfPage({ app, piece }: PageAt): { readonly address: string; readonly view: View } | undefined {
	if (piece.length === 0) return undefined;
	const address = piece.join("/");
	if (app === VIEWS.terminal) return { address, view: "terminal" };
	return app === VIEWS.chat && address !== CHAT_LIST ? { address, view: "chat" } : undefined;
}
