// The sessions of Walkr: those that wait for the owner first, then those that wait for the agent, then the closed ones.

import { Button, Heading, Link } from "@earendil-works/elanor-react";
import {
	ConfirmPopover,
	ErrorLine,
	type Held,
	useAction,
	useHeld,
	useLinkHref,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { walkrPath } from "./hold.ts";
import { messages } from "./messages.ts";
import { Age, Empty, Tag, Warning } from "./states.tsx";
import styles from "./walkr.module.css";
import {
	FIRST_ROWS,
	type Group,
	MORE_ROWS,
	type Phase,
	WalkrMore,
	type WalkrRow,
	type WalkrSessions,
} from "./walkr-own.ts";

type HeldSessions = Held<typeof WalkrSessions, readonly ["read", "groups"]>;

type ListProps = {
	readonly held: HeldSessions;
	readonly archive: boolean;
	/** The list is what Walkr holds now. */
	readonly fresh: boolean;
};

/** The list, or the archive. */
export function SessionList({ groups, ...list }: ListProps & { readonly groups: readonly Group[] }) {
	const { t } = useMessages(messages);
	if (groups.length === 0) return <Empty title={t(list.archive ? "noArchived" : "noSessions")} />;
	return groups.map((group) => <GroupView group={group} key={group.phase} {...list} />);
}

function GroupView({ group: { phase, total, rows }, ...list }: ListProps & { readonly group: Group }) {
	const { t } = useMessages(messages);
	const [more, setMore] = useState(0);
	const rest = total - FIRST_ROWS - more * MORE_ROWS;
	return (
		<section className={styles.group} data-walkr-phase={phase}>
			<Heading level={2} size={5}>
				{t("phase", phase, total)}
			</Heading>
			<ul className={styles.rows}>
				<Rows rows={rows} {...list} />
				{Array.from({ length: more }, (_, nth) => FIRST_ROWS + nth * MORE_ROWS).map((from) => (
					<MoreRows from={from} key={from} phase={phase} {...list} />
				))}
			</ul>
			{rest > 0 ? (
				<div className={styles.foot}>
					<Button data-walkr-more="" hierarchy="secondary" onClick={() => setMore(more + 1)}>
						{t("more", rest)}
					</Button>
				</div>
			) : null}
		</section>
	);
}

/** The rows of a group after its first `from`. They follow the reads as the first rows do. */
function MoreRows({ phase, from, ...list }: ListProps & { readonly phase: Phase; readonly from: number }) {
	const { t } = useMessages(messages);
	const hold = useHeld(WalkrMore, { place: list.archive ? "archive" : "listed", phase, from }, ["rows"]);
	switch (hold.kind) {
		case "loading":
			return <li className={styles.label}>{t("reading")}</li>;
		case "unavailable":
			return null;
		case "failed":
			return (
				<li>
					<ErrorLine text={hold.error} />
				</li>
			);
		case "ready":
			return <Rows rows={hold.held.data.rows} {...list} />;
	}
}

function Rows({ rows, ...list }: ListProps & { readonly rows: readonly WalkrRow[] }) {
	return rows.map((row) => <Row key={`${row.mode} ${row.id}`} row={row} {...list} />);
}

function Row({ row, ...list }: ListProps & { readonly row: WalkrRow }) {
	const { t } = useMessages(messages);
	const linkHref = useLinkHref();
	const { id, mode, title, at, phase, round, repo, workflow, answered, asked, pick } = row;
	return (
		<li className={styles.row} data-walkr-session={id}>
			<div className={styles.rowMain}>
				<span className={styles.line}>
					{phase === "unreadable" ? (
						title
					) : (
						<Link href={linkHref(walkrPath({ kind: "session", id }))}>{title || t("untitled")}</Link>
					)}
					{row.fresh && phase === "waiting" ? <Tag semantic="warning">{t("new")}</Tag> : null}
				</span>
				<span className={styles.facts}>
					<span>{t("mode", mode)}</span>
					{round > 1 ? <span>{t("round", round)}</span> : null}
					{repo === null ? null : <span>{repo}</span>}
					{workflow === null || workflow === mode ? null : <span>{workflow}</span>}
					{answered === null || asked === null ? null : <span>{t("answeredOf", answered, asked)}</span>}
					{pick === null ? null : <span>{t("pickedOption", pick)}</span>}
					<Age at={at} />
				</span>
			</div>
			{phase === "unreadable" ? null : <Move row={row} {...list} />}
		</li>
	);
}

/** Archive or restore. A session that someone waits for goes only after a question. */
function Move({ held, row: { id, mode, phase, title }, archive, fresh }: ListProps & { readonly row: WalkrRow }) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	// The list shows what came of a move, unless no one knows it.
	const [unsure, setUnsure] = useState(false);
	const act = { kind: archive ? "restore" : "archive" } as const;
	const asks = !archive && phase !== "closed";
	const move = async (ctx: Parameters<typeof held.plain.act>[1]) =>
		setUnsure((await held.plain.act({ id, mode, act }, ctx)) === "unknown");
	const button = (
		<Button
			data-walkr-move={act.kind}
			disabled={!fresh}
			hierarchy="tertiary"
			pending={action.pending}
			{...(asks ? {} : { onClick: () => void action.run(move) })}
		>
			{t(act.kind)}
		</Button>
	);
	return (
		<div className={styles.move}>
			{asks ? (
				<ConfirmPopover act={t("archive")} onConfirm={move} text={title} title={t("archiveAsk")} trigger={button} />
			) : (
				button
			)}
			<ErrorLine text={action.error} />
			{unsure ? <Warning>{t("told", "unknown")}</Warning> : null}
		</div>
	);
}
