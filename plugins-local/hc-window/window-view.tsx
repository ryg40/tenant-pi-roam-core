// The two pages, the window and the team: who may see them, and what there is to show. A lost link keeps the views where they are, marked as old:
// each terminal and chat says for itself whether it is live, and must not start anew because of a short loss.

import { EmptyState } from "@earendil-works/elanor-react";
import { type AppProps, ErrorLine, NotAvailable, useLinks, useMe, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useLayoutEffect, useState } from "react";
import styles from "./desk.module.css";
import { Desk } from "./desk.tsx";
import { type HeldWindow, type TeamPlace, useOnline, useWindow } from "./hold.ts";
import { messages } from "./messages.ts";
import type { Live } from "./own.ts";
import { TeamDesk } from "./team-desk.tsx";

/** Where a thing that is opened inside this app goes: to its own page. */
const DEFAULTS = { kind: "default" } as const;

/** Draws a page with at least one terminal. `old`: why what it shows is not the state now. */
type Draw = (live: Live, old: string | undefined, held: HeldWindow) => ReactNode;

/** The window. */
export function WindowView({ focus, route }: AppProps<string | undefined>) {
	return (
		<ForOwner draw={(live, old, held) => <Desk held={held} live={live} old={old} route={route} />} focus={focus} />
	);
}

/** The team of a space. */
export function TeamView({ focus, route }: AppProps<TeamPlace | undefined>) {
	return <ForOwner draw={(live, old) => <TeamDesk live={live} old={old} route={route} />} focus={focus} />;
}

function ForOwner({ focus, draw }: Pick<AppProps, "focus"> & { readonly draw: Draw }) {
	const links = useLinks();
	const me = useMe();
	const hold = useWindow();
	useLayoutEffect(() => {
		if (focus !== null) links.replace(focus, DEFAULTS);
	}, [focus, links]);
	if (focus !== null) return null;
	if (me?.kind === "person" && !me.owner) return <NotAvailable />;
	switch (hold.kind) {
		case "loading":
			return null;
		case "unavailable":
			return <NotAvailable />;
		case "failed":
			return <ErrorLine text={hold.error} />;
		case "ready":
			return <OverviewShown draw={draw} held={hold.held} />;
	}
}

function OverviewShown({ held, draw }: { readonly held: HeldWindow; readonly draw: Draw }) {
	const { overview } = held.data;
	const online = useOnline();
	const { t } = useMessages(messages);
	const [last, setLast] = useState<Live>();
	if (overview.kind === "live" && overview !== last) setLast(overview);
	const live = overview.kind === "live" ? overview : last;
	const lost = overview.kind === "lost" ? t(overview.why) : "";
	if (live === undefined || live.terminals.length === 0) {
		if (!online) return <Empty title={t("pageOffline")} />;
		if (live !== undefined) return <Empty title={t("none")} what={t("noneWhat")} />;
		return lost === "" ? <Empty title={t("connecting")} /> : <Empty title={t("lostEmpty")} what={lost} />;
	}
	const old = online ? (lost === "" ? undefined : `${t("lost")} ${lost}`) : t("pageOffline");
	return draw(live, old, held);
}

function Empty({ title, what }: { readonly title: string; readonly what?: string }) {
	return (
		<EmptyState.Root className={styles.empty} data-hc-window-empty="">
			<EmptyState.Body>
				<EmptyState.Copy>
					<EmptyState.Title level={1}>{title}</EmptyState.Title>
					{what === undefined ? null : <EmptyState.Description>{what}</EmptyState.Description>}
				</EmptyState.Copy>
			</EmptyState.Body>
		</EmptyState.Root>
	);
}
