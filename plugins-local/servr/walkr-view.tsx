// The page of Walkr: the list of the sessions, the archive, or one session.

import { ButtonLink, Container, Heading, Link } from "@earendil-works/elanor-react";
import {
	type AppProps,
	ArrowBackIcon,
	ErrorLine,
	NotAvailable,
	useAction,
	useHeld,
	useLinkHref,
	useLinks,
	useMe,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useEffectEvent, useLayoutEffect } from "react";
import { CompareView } from "./compare-view.tsx";
import type { HeldSession } from "./content.tsx";
import { FeedbackView } from "./feedback-view.tsx";
import { useOnline, type WalkrShown, walkrPath } from "./hold.ts";
import { messages } from "./messages.ts";
import { Age, Empty, NotRead, ReadAt, Tag } from "./states.tsx";
import type { ReadState } from "./travelr-own.ts";
import styles from "./walkr.module.css";
import { SessionList } from "./walkr-list.tsx";
import { type Session, WalkrSession, WalkrSessions } from "./walkr-own.ts";

/** Where a thing that is opened inside this app goes: to its own page. */
const DEFAULTS = { kind: "default" } as const;

const LIST = ["read", "groups"] as const;
const SESSION = ["read", "session", "later"] as const;

/** The page. */
export function WalkrView({ focus, route }: AppProps<WalkrShown>) {
	const links = useLinks();
	const me = useMe();
	useLayoutEffect(() => {
		if (focus !== null) links.replace(focus, DEFAULTS);
	}, [focus, links]);
	if (focus !== null || me === undefined) return null;
	if (me.kind !== "person" || !me.owner) return <NotAvailable />;
	const shown = route.value;
	return (
		<Container className={styles.page} data-walkr={shown.kind}>
			{shown.kind === "session" ? (
				<SessionShown id={shown.id} key={shown.id} />
			) : (
				<ListShown archive={shown.kind === "archive"} key={shown.kind} />
			)}
		</Container>
	);
}

/** Whether what was read is what Walkr holds now, as far as this Pi knows. */
function isFresh(read: ReadState): boolean {
	return read.kind === "read" && read.failure === null;
}

function ListShown({ archive }: { readonly archive: boolean }) {
	const { t } = useMessages(messages);
	const linkHref = useLinkHref();
	return (
		<>
			<header className={styles.head}>
				<Heading level={1} size={3}>
					{t("walkr")}
				</Heading>
				<nav aria-label={t("sections")} className={styles.line}>
					{(["listed", "archive"] as const).map((kind) => {
						const current = archive === (kind === "archive");
						return (
							<ButtonLink
								aria-current={current ? "page" : undefined}
								data-walkr-section={kind}
								hierarchy={current ? "primary" : "tertiary"}
								href={linkHref(walkrPath({ kind }))}
								key={kind}
							>
								{t(kind)}
							</ButtonLink>
						);
					})}
				</nav>
			</header>
			<Rows archive={archive} />
		</>
	);
}

function Rows({ archive }: { readonly archive: boolean }) {
	const hold = useHeld(WalkrSessions, { place: archive ? "archive" : "listed" }, LIST);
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
			const { read, groups } = hold.held.data;
			if (!online) return <Empty title={t("offline")} />;
			if (groups === null) return <NotRead held={hold.held} read={read} />;
			return (
				<>
					<ReadAt held={hold.held} read={read} />
					<SessionList archive={archive} fresh={isFresh(read)} held={hold.held} groups={groups} />
				</>
			);
		}
	}
}

function SessionShown({ id }: { readonly id: string }) {
	const hold = useHeld(WalkrSession, { id }, SESSION);
	const online = useOnline();
	const { t } = useMessages(messages);
	const linkHref = useLinkHref();
	const back = (
		<div>
			<ButtonLink
				data-walkr-back=""
				hierarchy="tertiary"
				href={linkHref(walkrPath({ kind: "listed" }))}
				iconStart={<ArrowBackIcon />}
			>
				{t("walkr")}
			</ButtonLink>
		</div>
	);
	switch (hold.kind) {
		case "loading":
			return null;
		case "unavailable":
			return <NotAvailable />;
		case "failed":
			return <ErrorLine text={hold.error} />;
		case "ready": {
			const { read, session } = hold.held.data;
			if (session === null)
				return (
					<>
						{back}
						{online ? <NotRead held={hold.held} read={read} /> : <Empty title={t("offline")} />}
					</>
				);
			// What the owner writes stays on the page while the connection is away: only its sending waits.
			const fresh = online && isFresh(read);
			return (
				<>
					{back}
					{online ? <ReadAt held={hold.held} read={read} /> : <p className={styles.label}>{t("offline")}</p>}
					<SessionHead session={session} />
					{fresh ? <Seen held={hold.held} session={session} /> : null}
					{session.mode === "compare" ? (
						<CompareView fresh={fresh} held={hold.held} session={session} />
					) : (
						<FeedbackView fresh={fresh} held={hold.held} session={session} />
					)}
				</>
			);
		}
	}
}

function SessionHead({ session: { title, mode, round, repo, at, previous } }: { readonly session: Session }) {
	const { t } = useMessages(messages);
	const linkHref = useLinkHref();
	return (
		<header className={styles.sessionHead}>
			<div className={styles.line}>
				<Heading level={1} size={3}>
					{title || t("untitled")}
				</Heading>
				<Tag>{t("mode", mode)}</Tag>
				{round > 1 ? <Tag>{t("round", round)}</Tag> : null}
			</div>
			<span className={styles.facts}>
				{repo === null ? null : <span>{repo}</span>}
				<Age at={at} />
				{previous === null ? null : (
					<Link href={linkHref(walkrPath({ kind: "session", id: previous }))}>{t("roundBefore")}</Link>
				)}
			</span>
		</header>
	);
}

/** Tells Walkr one time that the owner opened a new session, as its own page does. */
function Seen({ held, session }: { readonly held: HeldSession; readonly session: Session }) {
	const action = useAction(held);
	const tell = useEffectEvent(() => {
		// A failure says nothing to the owner: the session only stays new in the list.
		if (session.fresh) void action.overlap((ctx) => held.plain.act({ kind: "seen" }, ctx));
	});
	useEffect(() => tell(), []);
	return null;
}
