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
	// A link to the terminal or the chat of a terminal stays in the window; every other link is the page's.
	const onClick = (event: MouseEvent) => {
		if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
		const link = event.target instanceof Element ? event.target.closest("a") : null;
		const asked = link === null ? undefined : viewAt(link.href);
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
	const piece = useMemo(() => shape?.parse(address.split("/")), [shape, address]);
	const to = (value: never, inner: readonly string[] = []) => {
		const segments = [...(shape?.format(value) ?? []), ...inner];
		if (segments.length === 0) navigate(homePath([], app.id));
		else onOpen(segments.join("/"));
	};
	return (
		<Page
			focus={null}
			path={[]}
			root={null}
			route={{ value: piece?.value, inner: piece?.inner ?? [], go: to, replace: to }}
		/>
	);
}

/** The terminal and the view that an address of this Pi names, if it names one. */
function viewAt(href: string): { readonly address: string; readonly view: View } | undefined {
	const url = new URL(href, location.href);
	const app = url.searchParams.get("app");
	const [, piece] = url.pathname.split("/-/");
	if (url.origin !== location.origin || piece === undefined || piece === "") return undefined;
	const address = piece.split("/").map(decodeURIComponent).join("/");
	if (app === VIEWS.terminal) return { address, view: "terminal" };
	return app === VIEWS.chat ? { address, view: "chat" } : undefined;
}
