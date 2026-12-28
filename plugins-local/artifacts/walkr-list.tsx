// The Walkr sessions that wait for the owner, read only. Walkr serves its page on a loopback address of the computer
// that holds the session, so the address shows as text with that computer's name, not as a link that fails here.

import { Chip, CopyButton, InlineCode } from "@earendil-works/elanor-react";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useState } from "react";
import styles from "./artifacts-view.module.css";
import { messages } from "./messages.ts";
import type { WalkrSession } from "./own.ts";
import { Empty } from "./states.tsx";

/** How often the page counts the ages on. They show whole minutes. */
const TICK_MS = 10_000;

/** The list. */
export function WalkrList({ sessions }: { readonly sessions: readonly WalkrSession[] }) {
	const { t } = useMessages(messages);
	const now = useNow(sessions.length > 0);
	if (sessions.length === 0) return <Empty title={t("noSessions")} />;
	return (
		<ul className={styles.rows}>
			{sessions.map((session) => (
				<li className={styles.row} data-artifacts-session={session.id} key={`${session.host} ${session.id}`}>
					<span className={styles.title}>
						{session.title || t("untitled")}
						<Chip.Root className={styles.modeMark} density="compact">
							<Chip.Label>{t(session.mode)}</Chip.Label>
						</Chip.Root>
					</span>
					<span className={styles.facts}>
						{session.repo === null ? null : <span>{session.repo}</span>}
						{session.created === null ? null : (
							<time dateTime={new Date(session.created).toISOString()} title={t("created", session.created)}>
								{t("age", Math.max(0, now - session.created))}
							</time>
						)}
					</span>
					<span className={styles.address}>
						{t("opensOnly", session.host ?? t("here"))} <InlineCode>{session.address}</InlineCode>
						<CopyButton aria-label={t("copyAddress")} value={session.address} />
					</span>
				</li>
			))}
		</ul>
	);
}

/** The time now, counted on only while sessions exist and the tab is visible. */
function useNow(active: boolean): number {
	const [now, setNow] = useState(Date.now);
	useEffect(() => {
		if (!active) return;
		const tick = () => {
			if (!document.hidden) setNow(Date.now());
		};
		const timer = setInterval(tick, TICK_MS);
		document.addEventListener("visibilitychange", tick);
		return () => {
			clearInterval(timer);
			document.removeEventListener("visibilitychange", tick);
		};
	}, [active]);
	return now;
}
