// The page of Travelr: how old its data is, then the first view or one part.

import { Container, Heading } from "@earendil-works/elanor-react";
import {
	type AppProps,
	ErrorLine,
	NotAvailable,
	useHeld,
	useLinks,
	useMe,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useLayoutEffect } from "react";
import { type TravelrShown, useNow, useOnline } from "./hold.ts";
import { messages } from "./messages.ts";
import { Age, Empty, NotRead, ReadAt, type Readable, Warning } from "./states.tsx";
import styles from "./travelr.module.css";
import { OverviewPage } from "./travelr-overview.tsx";
import { type PartKind, type ReadState, TravelrOverview, TravelrPart } from "./travelr-own.ts";
import { BackLink, PartPage } from "./travelr-parts.tsx";

/** Where a thing that is opened inside this app goes: to its own page. */
const DEFAULTS = { kind: "default" } as const;

const OVERVIEW = ["read", "overview"] as const;
const PART = ["read", "age", "part"] as const;

/** The page. */
export function TravelrView({ focus, route }: AppProps<TravelrShown>) {
	const links = useLinks();
	const me = useMe();
	useLayoutEffect(() => {
		if (focus !== null) links.replace(focus, DEFAULTS);
	}, [focus, links]);
	if (focus !== null || me === undefined) return null;
	if (me.kind !== "person" || !me.owner) return <NotAvailable />;
	const shown = route.value;
	return (
		<Container className={styles.page} data-travelr={shown.kind}>
			{shown.kind === "overview" ? (
				<OverviewShown />
			) : (
				<PartShown id={shown.id} key={`${shown.kind} ${shown.id}`} kind={shown.kind} />
			)}
		</Container>
	);
}

function OverviewShown() {
	const hold = useHeld(TravelrOverview, {}, OVERVIEW);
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
			return (
				<Aged age={overview} held={hold.held} read={read} title={t("travelr")}>
					{overview === null ? null : <OverviewPage held={hold.held} overview={overview} />}
				</Aged>
			);
		}
	}
}

function PartShown({ kind, id }: { readonly kind: PartKind; readonly id: string }) {
	const hold = useHeld(TravelrPart, { kind, id }, PART);
	switch (hold.kind) {
		case "loading":
			return null;
		case "unavailable":
			return <NotAvailable />;
		case "failed":
			return <ErrorLine text={hold.error} />;
		case "ready": {
			const { read, age, part } = hold.held.data;
			return (
				<Aged age={age} held={hold.held} read={read} title={undefined}>
					{part === null ? null : <PartPage part={part} />}
				</Aged>
			);
		}
	}
}

const HOUR = 3_600_000;

/**
 * The content under its age. Travelr's data has two: when servr wrote it, and when this Pi read it. Without the
 * connection to Pi nothing shows, since no one could say how old it is.
 */
function Aged({
	held,
	read,
	age,
	title,
	children,
}: {
	readonly held: Readable;
	readonly read: ReadState;
	/** `null`: never read. */
	readonly age: { readonly generated: number | null; readonly staleHours: number } | null;
	/** The page's title; `undefined`: the content has its own, and the way back stands here. */
	readonly title: string | undefined;
	readonly children: ReactNode;
}) {
	const { t } = useMessages(messages);
	const online = useOnline();
	const now = useNow();
	const old = age !== null && (age.generated === null || now - age.generated >= age.staleHours * HOUR);
	return (
		<>
			<div className={styles.head}>
				{title === undefined ? (
					<BackLink />
				) : (
					<Heading level={1} size={3}>
						{title}
					</Heading>
				)}
				{online && age !== null ? (
					<span className={styles.facts} data-travelr-age={old ? "old" : "new"}>
						<span>
							{t("dataOf")} <Age at={age.generated} />
						</span>
					</span>
				) : null}
			</div>
			{!online ? (
				<Empty title={t("offline")} />
			) : age === null ? (
				<NotRead held={held} read={read} />
			) : (
				<>
					{old ? (
						<Warning>{age.generated === null ? t("dataNoTime") : t("dataOld", age.generated)}</Warning>
					) : null}
					<ReadAt held={held} read={read} />
					{children}
				</>
			)}
		</>
	);
}
