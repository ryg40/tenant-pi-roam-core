// The two pages, the window and the team: who may see them, and what there is to show. A lost link keeps the views where they are, marked as old:
// each terminal and chat says for itself whether it is live, and must not start anew because of a short loss.

import { EmptyState } from "@earendil-works/elanor-react";
import { type AppProps, ErrorLine, NotAvailable, useLinks, useMe, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useLayoutEffect, useState } from "react";
import { type Beside, besideOf, isAbout, OnItsOwn } from "./beside.ts";
import styles from "./desk.module.css";
import { Desk } from "./desk.tsx";
import { type HeldWindow, isKnownNonOwner, type TeamPlace, useOnline, useWindow } from "./hold.ts";
import { messages } from "./messages.ts";
import type { Live } from "./own.ts";
import { TeamDesk } from "./team-desk.tsx";

/** Where a thing that is opened inside this app goes: to its own page. */
const DEFAULTS = { kind: "default" } as const;

/** What a page with at least one terminal shows. */
type Shown = {
	readonly live: Live;
	/** Why `live` is not the state now. */
	readonly old: string | undefined;
	/** Whether each terminal of `live` ended. A lost link leaves this as it was. */
	readonly allEnded: boolean;
	readonly held: HeldWindow;
};

type Draw = (shown: Shown) => ReactNode;

/** The window. */
export function WindowView({ focus, route }: AppProps<string | undefined>) {
	const beside = besideOf(route.inner);
	return (
		<ForOwner
			draw={(shown) => <Desk {...shown} route={route} />}
			focus={focus}
			instead={route.value === undefined || isAbout(beside) ? beside : undefined}
			keeps={beside !== undefined}
		/>
	);
}

/** The team of a space. */
export function TeamView({ focus, route }: AppProps<TeamPlace | undefined>) {
	return <ForOwner draw={({ live, old }) => <TeamDesk live={live} old={old} route={route} />} focus={focus} />;
}

type Drawn = {
	readonly draw: Draw;
	/** The page that a link asked for in the window. It shows on its own when there are no terminals. */
	readonly instead?: Beside | undefined;
	/** Whether what was drawn stays when the last terminal ended: the person can have written in the page beside it. */
	readonly keeps?: boolean;
};

function ForOwner({ focus, draw, instead, keeps = false }: Pick<AppProps, "focus"> & Drawn) {
	const links = useLinks();
	const me = useMe();
	const hold = useWindow();
	useLayoutEffect(() => {
		if (focus !== null) links.replace(focus, DEFAULTS);
	}, [focus, links]);
	if (focus !== null) return null;
	// Until `Me` answers, the page cannot read what it keeps for the person, and a write would replace that. A person who
	// is no owner must not see another page either.
	if (me === undefined) return null;
	if (isKnownNonOwner(me)) return <NotAvailable />;
	switch (hold.kind) {
		case "loading":
			return null;
		case "unavailable":
			return instead === undefined ? <NotAvailable /> : <OnItsOwn page={instead} />;
		case "failed":
			return instead === undefined ? <ErrorLine text={hold.error} /> : <OnItsOwn page={instead} />;
		case "ready":
			return <OverviewShown draw={draw} held={hold.held} instead={instead} keeps={keeps} />;
	}
}

function OverviewShown({ held, draw, instead, keeps }: Drawn & { readonly held: HeldWindow }) {
	const { overview } = held.data;
	const online = useOnline();
	const { t } = useMessages(messages);
	const [last, setLast] = useState<Live>();
	if (overview.kind === "live" && overview !== last) setLast(overview);
	const live = overview.kind === "live" ? overview : last;
	const lost = overview.kind === "lost" ? t(overview.why) : "";
	/** What the last render drew. */
	const [before, setBefore] = useState<Live>();
	const hasNone = live?.terminals.length === 0;
	const drawn = hasNone ? (keeps ? before : undefined) : live;
	if (drawn !== before) setBefore(drawn);
	if (drawn === undefined) {
		const isReading = online && live === undefined && lost === "";
		if (instead !== undefined && !isReading) return <OnItsOwn page={instead} />;
		if (!online) return <Empty title={t("pageOffline")} />;
		if (live !== undefined) return <Empty title={t("none")} what={t("noneWhat")} />;
		return lost === "" ? <Empty title={t("connecting")} /> : <Empty title={t("lostEmpty")} what={lost} />;
	}
	const old = !online ? t("pageOffline") : lost !== "" ? `${t("lost")} ${lost}` : hasNone ? t("noneWhat") : undefined;
	return draw({ live: drawn, old, allEnded: hasNone, held });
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
