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
	usePageSlot,
	useRegistry,
} from "@earendil-works/pi-roam/v1/web";
import { type MouseEvent, useMemo } from "react";
import { Chats, REMEMBERED } from "./hold.ts";
import { messages } from "./messages.ts";
import styles from "./pane-view.module.css";

/** The two views of a terminal, by the ids of the pages that draw them. */
const VIEWS = {
	terminal: plugin("tenant.hc-terminal").app("terminal"),
	chat: plugin("tenant.hc-chat").app("chat"),
} as const;

/** One of the views of a terminal. */
export type View = keyof typeof VIEWS;

/** Which terminals show as a chat, as the person chose; a terminal always when this Pi has no chat page (`hasChat`). */
export function useViews(): {
	readonly hasChat: boolean;
	readonly viewOf: (address: string) => View;
	readonly setView: (address: string, view: View) => void;
} {
	const hasChat = useRegistry(Apps)?.byId.has(VIEWS.chat) ?? false;
	const [chats, setChats] = usePageSlot(Chats);
	return {
		hasChat,
		viewOf: (address) => (hasChat && chats.includes(address) ? "chat" : "terminal"),
		setView: (address, view) =>
			setChats((now) => {
				const others = now.filter((chat) => chat !== address);
				return view === "chat" ? [address, ...others].slice(0, REMEMBERED) : others;
			}),
	};
}

/** The view of the terminal at `address`. `onOpen`: a link or a step inside it asks for a view of a terminal. */
export function PaneView({
	address,
	view,
	onOpen,
}: {
	readonly address: string;
	readonly view: View;
	readonly onOpen: (address: string, view: View) => void;
}) {
	const app = useRegistry(Apps)?.byId.get(VIEWS[view])?.value;
	const { t } = useMessages(messages);
	const linkHref = useLinkHref();
	// A link to the terminal or the chat of a terminal stays in the window; every other link is the page's.
	const onClick = (event: MouseEvent) => {
		if (!isPlainClick(event)) return;
		const link = event.target instanceof Element ? event.target.closest("a") : null;
		const page = link === null ? undefined : pageAt(link.href, linkHref("/"));
		const asked = page && viewOfPage(page);
		if (asked === undefined) return;
		event.preventDefault();
		onOpen(asked.address, asked.view);
	};
	return (
		<div
			className={styles.pane}
			data-hc-pane={address}
			data-hc-view={app === undefined ? undefined : view}
			onClickCapture={onClick}
			tabIndex={-1}
		>
			{app === undefined ? (
				<EmptyState.Root>
					<EmptyState.Body>
						<EmptyState.Copy>
							<EmptyState.Title level={2}>{t("noPlugin", `tenant.hc-${view}`)}</EmptyState.Title>
						</EmptyState.Copy>
					</EmptyState.Body>
				</EmptyState.Root>
			) : (
				<Drawn address={address} app={app} key={view} onOpen={(asked) => onOpen(asked, view)} />
			)}
		</div>
	);
}

/** The page of `app`, as at its own address with the terminal's address as its piece. */
function Drawn({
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
	const to = (value: never, inner: readonly string[] = []) => {
		const piece = [...(shape?.format(value) ?? []), ...inner];
		const asked = viewOfPage({ app: app.id, piece });
		if (asked === undefined) navigate(homePath(piece, app.id));
		else onOpen(asked.address);
	};
	return (
		<Page
			focus={null}
			path={[]}
			root={null}
			route={{ value: parsed?.value, inner: parsed?.inner ?? [], go: to, replace: to }}
		/>
	);
}

/** Whether a click follows a link in this page: the browser has its own use for the others. */
export function isPlainClick({ button, ctrlKey, metaKey, shiftKey, altKey }: MouseEvent): boolean {
	return button === 0 && !ctrlKey && !metaKey && !shiftKey && !altKey;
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
