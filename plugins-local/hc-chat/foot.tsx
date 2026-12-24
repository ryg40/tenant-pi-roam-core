// What stays in view below the rows of a chat: when what is shown is old, a question or a permission that waits, and the
// message box.

import { Button, ButtonLink, Notice } from "@earendil-works/elanor-react";
import {
	plugin,
	slotOf,
	useAction,
	useHost,
	useLinkHref,
	useMe,
	useMessages,
	usePageSlot,
} from "@earendil-works/pi-roam/v1/web";
import { Composer } from "./composer.tsx";
import { outcomeOf } from "./draft.ts";
import styles from "./foot.module.css";
import { useOnline } from "./hold.ts";
import { messages } from "./messages.ts";
import type { Outcome, Request } from "./own.ts";
import { PicksSlot } from "./picks.ts";
import { hcChatPlugin } from "./plugin.ts";
import { type Answer, answerText, RequestCard, readsAs } from "./request-card.tsx";
import { useTerminalPath } from "./route.ts";
import type { HeldThread } from "./row-view.tsx";
import { Again, Warning } from "./thread-parts.tsx";
import { problemText } from "./words.ts";

/** The last answer of this page in one chat: the request as the owner read it, and what came of it (`null`: on its way). */
type LastAnswer = { readonly request: Request; readonly outcome: Outcome | null };

const AnswerSlot = plugin(hcChatPlugin.name).pageSlot<LastAnswer | undefined>("answer", { initial: undefined });

/** The foot of the chat of `address`. */
export function Foot({ address, held }: { readonly address: string; readonly held: HeldThread }) {
	const online = useOnline();
	const me = useMe();
	const { t } = useMessages(messages);
	const { head, list } = held.data;
	const hasRows = list.rows.length > 0;
	const why = head.problem === null ? "" : problemText(head.problem, t);
	const live = online && head.link === "live";
	// `tenant.hc-agents` takes this mark for a look at the agent: only its own chat as it is now counts, and only with rows.
	const current = live && head.confirmed && !head.guessed && hasRows;
	return (
		<div className={styles.stand} data-main-foot="">
			<div className={styles.foot} data-hc-current={current ? "" : undefined}>
				{online ? null : <Warning title={t("pageOffline")} />}
				{online && head.link === "connecting" && hasRows ? <Warning title={t("connecting")} /> : null}
				{online && head.link === "lost" ? <Warning title={`${t(hasRows ? "lost" : "lostEmpty")} ${why}`} /> : null}
				{online && head.link === "refused" && head.screen === null ? (
					<>
						<Warning title={`${t("notRead")}. ${why}`} />
						<Again held={held} />
					</>
				) : null}
				{online && head.link === "ended" ? (
					<>
						<Warning title={t("ended")} />
						<Again held={held} />
					</>
				) : null}
				<Waiting address={address} held={held} live={live} />
			</div>
			{me?.kind === "person" ? <Composer address={address} held={held} live={live} person={me.person} /> : null}
		</div>
	);
}

/** The questions and permissions that wait, and what came of an answer whose request is gone. */
function Waiting({
	address,
	held,
	live,
}: {
	readonly address: string;
	readonly held: HeldThread;
	readonly live: boolean;
}) {
	const linkHref = useLinkHref();
	const terminalPath = useTerminalPath();
	const { t } = useMessages(messages);
	const action = useAction(held);
	const [last, setLast] = usePageSlot(AnswerSlot, address);
	const lastSlot = slotOf(useHost(), AnswerSlot, address);
	const [picks, setPicks] = usePageSlot(PicksSlot, address);
	const { head } = held.data;
	// Nothing answers a chat that is a guess, so its requests show as text.
	const open = live ? head.requests : [];
	const requests = head.guessed ? open.map((request) => ({ ...request, decisions: [] })) : open;
	const answer = (request: Request, given: Answer) => {
		// Read anew: another view of this chat on the page can have answered just before the press.
		if (lastSlot.read()?.outcome === null) return;
		void action.run(async (ctx) => {
			setLast({ request, outcome: null });
			const named = { session: head.session, request: request.id, rev: request.rev, ...given };
			const outcome = await outcomeOf(held.plain.answer(named, ctx));
			setLast({ request, outcome });
			if (outcome.result !== "accepted") return;
			setPicks((now) => {
				const made = now[request.id];
				return made === undefined ? now : { ...now, [request.id]: { ...made, answered: true } };
			});
		});
	};
	const outcome = last?.outcome ?? undefined;
	const gone = last !== undefined && !requests.some((request) => readsAs(request, last.request));
	const picksOn = (request: Request) => {
		const made = picks[request.id];
		return made !== undefined && readsAs(made.on, request) ? made.picks : [];
	};
	return (
		<>
			{gone && outcome !== undefined && outcome.result !== "accepted" ? (
				<Notice.Root data-hc-answer={outcome.result} semantic="warning">
					<Notice.Icon />
					<Notice.Title>{t("lastAnswer", answerText(outcome, t))}</Notice.Title>
					<Notice.Actions>
						<Button density="compact" hierarchy="tertiary" onClick={() => setLast(undefined)}>
							{t("dismiss")}
						</Button>
					</Notice.Actions>
				</Notice.Root>
			) : null}
			{live && (head.state === "blocked" || requests.length > 0) ? (
				<div className={styles.requests} data-hc-waits="">
					<Warning title={t(`waits.${head.waitsFor || (requests[0]?.kind ?? "")}`)} />
					{requests.length === 0 && head.note !== "" ? <p>{head.note}</p> : null}
					{requests.map((request) => (
						<RequestCard
							key={request.id}
							onAnswer={(given) => answer(request, given)}
							onPick={(next) =>
								setPicks((now) => ({ ...now, [request.id]: { on: request, picks: next, answered: false } }))
							}
							outcome={last !== undefined && readsAs(request, last.request) ? outcome : undefined}
							picks={picksOn(request)}
							request={request}
							sending={last?.outcome === null}
						/>
					))}
					<p>{t(requests.some(({ decisions }) => decisions.length > 0) ? "moreInTerminal" : "inTerminal")}</p>
					{terminalPath === undefined ? null : (
						<ButtonLink hierarchy="tertiary" href={linkHref(terminalPath(address))}>
							{t("terminal")}
						</ButtonLink>
					)}
				</div>
			) : null}
		</>
	);
}
