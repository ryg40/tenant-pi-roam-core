// What stays in view below the rows of a chat: notices when what is shown is old, a question or permission card that waits,
// kept typed answers whose question is gone or replaced, and the message box.

import { useHost, useLinkHref, useMe, useMessages } from "@earendil-works/pi-roam/v1/web";
import { memo, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { answerKey, chatStore } from "./chat-store.ts";
import { Composer } from "./composer.tsx";
import { useSettleSends } from "./draft.ts";
import { isAgentAway, isInFront } from "./ended.ts";
import styles from "./foot.module.css";
import { useOnline } from "./hold.ts";
import { KeptFor } from "./kept-for.tsx";
import look from "./look.module.css";
import { messages } from "./messages.ts";
import type { Head, Row } from "./own.ts";
import { activeTypedOf, forgetPicks, isLastFor, useRequestAnswer } from "./picks.ts";
import { RequestCard } from "./request-card.tsx";
import { useTerminalPath } from "./route.ts";
import type { HeldThread } from "./row-view.tsx";
import { Again, Warning } from "./thread-parts.tsx";
import { AnswerNotice, UnsentAnswers, UnsentInNotice } from "./unsent-answers.tsx";
import { problemText } from "./words.ts";

/**
 * The foot of the chat of `address`. Extracts `head`, `hasRows` and `plain` so streamed row chunks do not re-render
 * notices, waiting cards, `KeptFor`, or the composer.
 */
export function Foot({ address, held }: { readonly address: string; readonly held: HeldThread }) {
	const me = useMe();
	const { head, list } = held.data;
	const hasRows = list.rows.length > 0;
	const person = me?.kind === "person" ? me.person : undefined;
	return (
		<>
			{person !== undefined && (head.link !== "connecting" || head.write !== "unknown") ? (
				<SettleSends address={address} person={person} rows={list.rows} session={head.session} />
			) : null}
			<FootBody address={address} hasRows={hasRows} head={head} person={person} plain={held.plain} />
		</>
	);
}

function SettleSends({
	address,
	person,
	session,
	rows,
}: {
	readonly address: string;
	readonly person: string;
	readonly session: string;
	readonly rows: readonly Row[];
}) {
	useSettleSends(address, person, session, rows);
	return null;
}

const FootBody = memo(function FootBody({
	address,
	head,
	hasRows,
	person,
	plain,
}: {
	readonly address: string;
	readonly head: Head;
	readonly hasRows: boolean;
	readonly person: string | undefined;
	readonly plain: HeldThread["plain"];
}) {
	const online = useOnline();
	const { t } = useMessages(messages);
	const standRef = useRef<HTMLDivElement>(null);
	const focusThread = useCallback(() => {
		standRef.current?.closest<HTMLElement>("[data-hc-thread]")?.focus();
	}, []);
	// Not before the first word on the terminal: the texts in the store can be of an earlier one with this address. After a
	// lost line that word comes anew. Until then the box is out of sight, but an editor that is open over the page stays.
	const isKnown = head.link !== "connecting" || head.write !== "unknown";
	const [known, setKnown] = useState<Head>();
	if (isKnown && known !== head) setKnown(head);
	const why = head.problem === null ? "" : problemText(head.problem, t);
	const live = online && head.link === "live";
	// `tenant.hc-agents` takes this mark for a look at the agent: only its own chat as it is now counts, and only with rows.
	const current = live && head.confirmed && !head.guessed && hasRows;
	return (
		<div className={styles.stand} data-main-foot="" ref={standRef}>
			<div className={styles.foot} data-hc-current={current ? "" : undefined}>
				{online ? null : <Warning title={t("pageOffline")} />}
				{online && head.link === "connecting" && hasRows ? <Warning title={t("connecting")} /> : null}
				{online && head.link === "lost" ? <Warning title={`${t(hasRows ? "lost" : "lostEmpty")} ${why}`} /> : null}
				{online && head.link === "refused" && (hasRows || head.screen?.kind !== "text") ? (
					<>
						<Warning title={`${t("notRead")}. ${why}`} />
						<Again plain={plain} />
					</>
				) : null}
				{online && head.link === "ended" ? (
					<>
						<Warning title={t("ended")} />
						<Again plain={plain} />
					</>
				) : null}
				{live && isAgentAway(head) ? <Warning title={t("agentAway")} /> : null}
				{person === undefined ? null : (
					<Waiting
						address={address}
						focusThread={focusThread}
						head={head}
						live={live}
						person={person}
						plain={plain}
					/>
				)}
			</div>
			{person !== undefined && isKnown ? (
				<KeptFor address={address} person={person} terminal={head.terminal} />
			) : null}
			{person !== undefined && known !== undefined ? (
				<Composer
					address={address}
					head={isKnown ? head : known}
					hidden={!isKnown}
					live={live}
					person={person}
					plain={plain}
				/>
			) : null}
		</div>
	);
});

/** The questions and permissions that wait, what came of an answer whose request is gone, and any kept typed answers. */
function Waiting({
	person,
	address,
	head,
	plain,
	live,
	focusThread,
}: {
	readonly person: string;
	readonly address: string;
	readonly head: Head;
	readonly plain: HeldThread["plain"];
	readonly live: boolean;
	readonly focusThread: () => void;
}) {
	const host = useHost();
	const linkHref = useLinkHref();
	const terminalPath = useTerminalPath();
	const { t } = useMessages(messages);
	const inNotice = useContext(UnsentInNotice);
	const { last, clearLast, cardProps } = useRequestAnswer(person, address, plain, (request, given, ctx) =>
		plain.answer({ session: head.session, request: request.id, rev: request.rev, ...given }, ctx),
	);
	const inFront = live && isInFront(head);
	// An agent that does not name its chat can wait too: only that is known then, as the requests can be of the one before.
	const waits = live && !isAgentAway(head) && head.state === "blocked";
	// Nothing answers a chat that is a guess, so its requests show as text.
	const open = inFront ? head.requests : [];
	const requests = head.guessed ? open.map((request) => ({ ...request, decisions: [] })) : open;
	const outcome = last?.outcome ?? undefined;
	const gone = last !== undefined && !requests.some((request) => isLastFor(last, head.session, request));
	// Only cards that actually render a typed-answer field hide that draft from the kept-answers block.
	const active = useMemo(() => activeTypedOf(head, inFront), [head, inFront]);
	useEffect(() => {
		// Only the live chat knows which questions still wait.
		if (!inFront || head.guessed) return;
		const waiting = head.requests.map(({ id, digest }) => answerKey(head.session, id, digest));
		forgetPicks(chatStore(host, person, address), waiting);
	}, [host, person, address, head, inFront]);
	return (
		<>
			{gone && outcome !== undefined && outcome.result !== "accepted" ? (
				<AnswerNotice className={styles.status} onClose={clearLast} outcome={outcome} />
			) : null}
			{waits || requests.length > 0 ? (
				<div className={styles.requests} data-hc-waits="">
					{requests.length === 0 ? (
						<>
							<Warning title={t(`waits.${head.waitsFor || ""}`)} />
							{inFront && head.note !== "" ? <p className={styles.status}>{head.note}</p> : null}
						</>
					) : (
						<>
							<span className={styles.srOnly}>{t(`waits.${head.waitsFor || (requests[0]?.kind ?? "")}`)}</span>
							{requests.map((request) => (
								<RequestCard
									{...cardProps(head.session, request)}
									key={answerKey(head.session, request.id, request.digest)}
									onUnmountFocused={focusThread}
								/>
							))}
						</>
					)}
					{requests.length > 0 && requests.every(({ decisions }) => decisions.length > 0) ? (
						<p className={styles.srOnly}>{t("moreInTerminal")}</p>
					) : (
						<div className={styles.metaRow}>
							<p>
								{t(requests.some(({ decisions }) => decisions.length > 0) ? "moreInTerminal" : "inTerminal")}
							</p>
							{terminalPath === undefined ? null : (
								<a className={look.button} href={linkHref(terminalPath(address))}>
									{t("openTerminal")}
								</a>
							)}
						</div>
					)}
				</div>
			) : null}
			{inNotice ? null : <UnsentAnswers active={active} address={address} person={person} />}
		</>
	);
}
