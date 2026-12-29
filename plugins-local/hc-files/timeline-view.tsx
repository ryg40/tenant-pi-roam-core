// The prompts of the session in this terminal, the newest first, each with what came of it and a link to the chat.

import { ErrorLine, NotAvailable, useHeld, useLinkHref, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useState } from "react";
import styles from "./files-view.module.css";
import { HcTimeline, type Problem, type Prompt, type Timeline, useChatPath } from "./hc-chat.ts";
import { useOnline } from "./hold.ts";
import { messages, type Words } from "./messages.ts";
import { Empty, Warning } from "./states.tsx";

/** The longest wait for the timeline: a `tenant.hc-chat` that has it gives it at once. */
const WAIT_MS = 6_000;

/** The timeline of `address`. */
export function TimelineView({ address }: { readonly address: string }) {
	const { t } = useMessages(messages);
	const chatPath = useChatPath();
	const hold = useHeld(HcTimeline, { address }, ["timeline"]);
	// Pi waits for a plugin that is not there, without an end and without an error.
	if (chatPath === undefined) return <Empty title={t("noChats")} />;
	if (hold.kind === "unavailable") return <NotAvailable />;
	if (hold.kind === "failed") return <ErrorLine text={hold.error} />;
	if (hold.kind === "loading") return <Waiting />;
	return <Shown chat={chatPath(address)} timeline={hold.held.data.timeline} />;
}

/** Pi waits without an end for a timeline that an older `tenant.hc-chat` does not have. */
function Waiting() {
	const online = useOnline();
	const [late, setLate] = useState(false);
	const { t } = useMessages(messages);
	useEffect(() => {
		setLate(false);
		if (!online) return;
		const timer = setTimeout(() => setLate(true), WAIT_MS);
		return () => clearTimeout(timer);
	}, [online]);
	if (!online) return <Empty title={t("pageOffline")} />;
	return <Empty title={t(late ? "oldChats" : "reading")} />;
}

function Shown({ chat, timeline }: { readonly chat: string; readonly timeline: Timeline }) {
	const { link, prompts, problem, earlier, guessed, none } = timeline;
	const online = useOnline();
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	const live = online && link === "live";
	const why = problem === null ? "" : problemText(problem, t);
	return (
		<div className={styles.scroller} data-tenant-parts="">
			<div className={styles.column} data-tenant-parts="" data-hc-files-timeline={online ? link : "offline"}>
				{online ? null : <Warning>{t("pageOffline")}</Warning>}
				{online && link === "lost" ? (
					<Warning>{`${t(prompts.length > 0 ? "lost" : "lostEmpty")} ${why}`}</Warning>
				) : null}
				{online && link === "ended" ? <Warning>{t("ended")}</Warning> : null}
				{guessed && prompts.length > 0 ? <Warning>{t("guessed")}</Warning> : null}
				<div className={styles.panel} data-tenant-card="">
					{prompts.length > 0 ? null : link === "connecting" ? (
						<Empty title={t("reading")} />
					) : live ? (
						<Empty title={t("noPrompts")}>{none ? t("noSession") : undefined}</Empty>
					) : null}
					<ol className={styles.rows} data-tenant-list="" reversed>
						{prompts.map((prompt) => (
							<li key={prompt.turn}>
								<a className={styles.prompt} data-hc-files-prompt={prompt.turn} href={linkHref(chat)}>
									<PromptFacts live={live} prompt={prompt} />
									<span className={styles.promptText}>{prompt.text}</span>
									{prompt.reply === "" ? null : <span className={styles.reply}>{prompt.reply}</span>}
								</a>
							</li>
						))}
					</ol>
					{earlier > 0 ? <p className={styles.note}>{t("earlier", earlier)}</p> : null}
				</div>
			</div>
		</div>
	);
}

/** When the prompt came, from whom, and what the agent did; whether it still works only on a live link. */
function PromptFacts({ prompt, live }: { readonly prompt: Prompt; readonly live: boolean }) {
	const { t } = useMessages(messages);
	const { at, end, from, state, tools } = prompt;
	const today = at !== null && new Date(at).toDateString() === new Date().toDateString();
	const facts = [
		at === null ? "" : t(today ? "today" : "dated", at),
		from,
		state === "interrupted" ? t("interrupted") : state === "running" && live ? t("running") : "",
		at === null || end === null ? "" : t("took", end - at),
		tools === 0 ? "" : t("tools", tools),
	];
	return <span className={styles.facts}>{facts.filter(Boolean).join(" · ")}</span>;
}

function problemText({ code, text }: Problem, t: Words): string {
	switch (code) {
		case "old_node":
		case "missing":
		case "version":
		case "config":
		case "other":
			return t("problem.other", text);
		default:
			return t(`problem.${code}`);
	}
}
