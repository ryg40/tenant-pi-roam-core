// The rail and inbox stage of Commandr, matching servr's `/chat` (`Inbox.svelte` and `Rail.svelte`). While a thread is
// open only the rail mounts beside it; at the inbox address both the rail and the card stage mount as flex siblings.

import {
	ErrorLine,
	type Held,
	NotAvailable,
	useAction,
	useHeld,
	useHost,
	useLinkHref,
	useMessages,
	usePageSlot,
} from "@earendil-works/pi-roam/v1/web";
import {
	type MouseEvent,
	memo,
	type RefObject,
	useCallback,
	useEffect,
	useEffectEvent,
	useLayoutEffect,
	useMemo,
	useRef,
} from "react";
import { type AgentBlock, blocksOf } from "./blocks.ts";
import { answerKey } from "./chat-store.ts";
import { EndedTexts } from "./ended-view.tsx";
import { LIST_READ, useOnline } from "./hold.ts";
import styles from "./inbox-view.module.css";
import look from "./look.module.css";
import { messages, type Words } from "./messages.ts";
import { HcList, type InboxQuestion, type ListedAgent, type ListMeta, type Request } from "./own.ts";
import { AnswerSlot, clearAnswer, isLastFor, useRequestAnswer } from "./picks.ts";
import { RailView } from "./rail-view.tsx";
import { RequestCard, showsTypedField } from "./request-card.tsx";
import { type NavOrigin, useAgentPage, useTerminalPath } from "./route.ts";
import { Icon } from "./sprite.tsx";
import { AnswerNotice, MissingAnswers, UnsentAnswers } from "./unsent-answers.tsx";
import { problemText, programLabel, stateText } from "./words.ts";

type HeldList = Held<typeof HcList, typeof LIST_READ>;

const NOOP = () => {};
const EMPTY_SET: ReadonlySet<string> = new Set();
const RETURN_COALESCE_MS = 1_000;

type InboxProps = {
	/** Thread address when open, `null` for the inbox stage, `undefined` while the start address has not decided yet. */
	readonly open: string | null | undefined;
	readonly person: string;
	readonly drawerOpen?: boolean;
	readonly onOpenDrawer?: () => void;
	readonly onCloseDrawer?: () => void;
	readonly onNavigate?: (origin: NavOrigin, event: MouseEvent<HTMLAnchorElement>) => void;
	/** Non-null only on a real Back navigation from a thread to the inbox; `null` on polls and automatic home switches. */
	readonly returnOrigin?: NavOrigin | null;
};

/** The inbox: rail always, plus the card stage when `open === null` (never while `open === undefined` is undecided). */
export function InboxView(props: InboxProps) {
	const held = useHeld(HcList, {}, LIST_READ);
	switch (held.kind) {
		case "loading":
			return null;
		case "ready":
			return <InboxReady {...props} held={held.held} />;
		case "failed":
			return <InboxFailure open={props.open} text={held.error} />;
		case "unavailable":
			return props.open === null ? (
				<div className={styles.stage} data-hc-inbox="">
					<div className={styles.body}>
						<div className={styles.col}>
							<NotAvailable />
						</div>
					</div>
				</div>
			) : null;
	}
}

function InboxFailure({ open, text }: { readonly open: string | null | undefined; readonly text: string }) {
	const { t } = useMessages(messages);
	if (open !== null) {
		return (
			<nav aria-label={t("inbox")} data-hc-inbox="" tabIndex={-1}>
				<ErrorLine text={text} />
			</nav>
		);
	}
	return (
		<div className={styles.stage} data-hc-inbox="">
			<header className={styles.head}>
				<h1 className={styles.title}>{t("inbox")}</h1>
			</header>
			<div className={styles.body}>
				<div className={styles.col}>
					<div className={styles.notice} role="alert">
						<ErrorLine text={text} />
					</div>
				</div>
			</div>
		</div>
	);
}

function InboxReady({
	held,
	open,
	person,
	drawerOpen = false,
	onOpenDrawer = NOOP,
	onCloseDrawer = NOOP,
	onNavigate,
	returnOrigin,
}: InboxProps & { readonly held: HeldList }) {
	const online = useOnline();
	const { plain } = held;
	const action = useAction(plain);
	const { meta, agents } = held.data;
	const railRef = useRef<HTMLElement>(null);
	// Standalone callers omit `returnOrigin` (`undefined`), refreshing on any thread->inbox switch; `ChatView` passes `null`
	// on automatic home poll transitions so a poll that just ended does not immediately trigger a second read.
	useFresh(plain, open, meta.kind === "reading", returnOrigin !== null);
	const { t } = useMessages(messages);
	const refresh = useCallback(() => {
		if (!document.hidden) void action.overlap((ctx) => plain.again(ctx));
	}, [action, plain]);
	const old = meta.kind === "list" && (!online || meta.problem !== null);
	const problem = problemLine(meta, online, t);
	const isList = meta.kind === "list";
	const otherLabel = t("noSpace");
	const blocks = useMemo(() => (isList ? blocksOf(agents.rows, otherLabel) : []), [isList, agents.rows, otherLabel]);
	const listAt = meta.kind === "list" ? meta.at : null;
	return (
		<>
			<RailView
				blocks={blocks}
				drawerOpen={drawerOpen}
				listAt={listAt}
				navRef={railRef}
				old={old}
				onCloseDrawer={onCloseDrawer}
				onNavigate={onNavigate}
				onRefresh={refresh}
				open={open ?? null}
				problem={problem}
				refreshing={action.pending}
			/>
			{open === null ? (
				<InboxStage
					blocks={blocks}
					meta={meta}
					old={old}
					onNavigate={onNavigate}
					onOpenDrawer={onOpenDrawer}
					onRefresh={refresh}
					online={online}
					person={person}
					plain={plain}
					problem={problem}
					railRef={railRef}
					refreshing={action.pending}
					returnOrigin={returnOrigin ?? null}
				/>
			) : null}
		</>
	);
}

function problemLine(meta: ListMeta, online: boolean, t: Words): string {
	if (!online) return t("offline");
	if (meta.kind === "failed") return `${t("noList")}: ${problemText(meta.problem, t)}`;
	if (meta.kind === "list" && meta.problem !== null) return problemText(meta.problem, t);
	return "";
}

function InboxStage({
	plain,
	meta,
	blocks,
	online,
	old,
	problem,
	refreshing,
	onRefresh,
	onOpenDrawer,
	onNavigate,
	returnOrigin,
	railRef,
	person,
}: {
	readonly plain: HeldList["plain"];
	readonly meta: ListMeta;
	readonly blocks: readonly AgentBlock[];
	readonly online: boolean;
	readonly old: boolean;
	readonly problem: string;
	readonly refreshing: boolean;
	readonly onRefresh: () => void;
	readonly onOpenDrawer: () => void;
	readonly onNavigate: ((origin: NavOrigin, event: MouseEvent<HTMLAnchorElement>) => void) | undefined;
	readonly returnOrigin: NavOrigin | null;
	readonly railRef: RefObject<HTMLElement | null>;
	readonly person: string;
}) {
	const { t } = useMessages(messages);
	const stageRef = useRef<HTMLDivElement>(null);
	const pendingOriginRef = useRef<NavOrigin | null>(null);
	const shownAddresses = useMemo(
		() => new Set(blocks.flatMap((block) => block.entries.map(({ agent }) => agent.address))),
		[blocks],
	);
	useLayoutEffect(() => {
		if (returnOrigin !== null) pendingOriginRef.current = returnOrigin;
		if (meta.kind === "reading") return;
		const origin = pendingOriginRef.current;
		if (origin === null) return;
		pendingOriginRef.current = null;
		const stage = stageRef.current;
		const rail = railRef.current;
		const candidates: (HTMLElement | null)[] = [];
		switch (origin.kind) {
			case "openThread":
				candidates.push(
					findByAttr(stage, "data-hc-open-thread", origin.address),
					findByAttr(stage, "data-hc-agent", origin.address),
				);
				break;
			case "agent":
				candidates.push(findByAttr(stage, "data-hc-agent", origin.address));
				break;
			case "rail":
				candidates.push(
					findByAttr(rail, "data-hc-agent", origin.address),
					findByAttr(stage, "data-hc-agent", origin.address),
				);
				break;
			case "oldest":
				candidates.push(
					findByAttr(rail, "data-hc-oldest-waiting", origin.address),
					findByAttr(stage, "data-hc-agent", origin.address),
					findByAttr(rail, "data-hc-agent", origin.address),
				);
				break;
		}
		candidates.push(stage);
		for (const candidate of candidates) {
			if (focusVisible(candidate)) break;
		}
	}, [meta.kind, returnOrigin, railRef]);
	return (
		<div className={styles.stage} data-hc-inbox-stage="" ref={stageRef} tabIndex={-1}>
			<header className={styles.head}>
				<button
					aria-label={t("openConversations")}
					className={`${look.button} ${styles.menuBtn}`}
					onClick={onOpenDrawer}
					type="button"
				>
					<Icon name="menu" />
				</button>
				<h1 className={styles.title}>{t("inbox")}</h1>
			</header>
			<div className={styles.body}>
				<div className={styles.col}>
					{meta.kind === "reading" ? (
						<output className={styles.empty}>{online ? t("reading") : t("pageOffline")}</output>
					) : null}
					{meta.kind === "failed" ? (
						<>
							<div className={styles.notice} role="alert">
								{t("noList")}: {problemText(meta.problem, t)}{" "}
								<button className={look.button} disabled={refreshing} onClick={onRefresh} type="button">
									{t("retry")}
								</button>
							</div>
							<MissingAnswers person={person} shownAddresses={EMPTY_SET} />
						</>
					) : null}
					{meta.kind === "list" ? (
						<>
							<p className={styles.age} data-fetched-at={meta.at}>
								{old ? t("listOld", meta.at) : t("listOf", meta.at)}
								{refreshing ? ` · ${t("refreshing")}` : ""}
							</p>
							{old ? (
								<div className={`${styles.notice} ${styles.refreshError}`} data-hc-old="" role="alert">
									{problem}{" "}
									<button className={look.button} disabled={refreshing} onClick={onRefresh} type="button">
										{t("retry")}
									</button>
								</div>
							) : null}
							{blocks.length === 0 ? <p className={styles.empty}>{t("noneWhat")}</p> : null}
							{blocks.map((block) => (
								<section
									aria-label={block.machine === null ? `Space ${block.label}` : `Machine ${block.label}`}
									className={styles.spaceBlock}
									data-machine={block.machine ?? undefined}
									data-old={old ? "" : undefined}
									key={block.key}
								>
									<h2 className={styles.spaceHead}>
										<Icon name={block.machine === null ? "folder" : "term"} />
										<span>{block.label}</span>
										<span className={styles.spaceMeta}>
											{block.waiting > 0 ? `${t("waitingMeta", block.waiting)} · ` : ""}
											{block.machine === null
												? t("paneCount", block.entries.length)
												: t("coordinatorCount", block.entries.length)}
										</span>
									</h2>
									<ul className={styles.paneList}>
										{block.entries.map(({ agent, linked }) => (
											<AgentCard
												agent={agent}
												key={agent.address}
												linked={linked}
												onNavigate={onNavigate}
												online={online}
												person={person}
												plain={plain}
											/>
										))}
									</ul>
								</section>
							))}
							<MissingAnswers person={person} shownAddresses={shownAddresses} />
							<EndedTexts listAt={meta.at} person={person} />
						</>
					) : null}
				</div>
			</div>
		</div>
	);
}

function findByAttr(root: ParentNode | null, attr: string, value: string): HTMLElement | null {
	if (root === null) return null;
	for (const element of root.querySelectorAll<HTMLElement>(`[${attr}]`)) {
		if (element.getAttribute(attr) === value) return element;
	}
	return null;
}

function focusVisible(element: HTMLElement | null): boolean {
	if (element === null) return false;
	element.scrollIntoView?.({ block: "nearest" });
	element.focus();
	return document.activeElement === element;
}

/**
 * Has the list read when the page opens (only when a follower is not already doing its initial read), once when the
 * owner comes back to the window (`focus` and `visibilitychange` coalesced), and when the thread beside it closes.
 */
function useFresh(
	plain: HeldList["plain"],
	open: string | null | undefined,
	reading: boolean,
	refreshOnReturn: boolean,
): void {
	const action = useAction(plain);
	const lastReturn = useRef(performance.now());
	const again = useEffectEvent(() => {
		if (!document.hidden) void action.overlap((ctx) => plain.again(ctx));
	});
	const mountCheck = useEffectEvent(() => {
		lastReturn.current = performance.now();
		if (!reading) again();
	});
	useEffect(() => {
		mountCheck();
		const onReturn = () => {
			if (document.hidden) {
				lastReturn.current = 0;
				return;
			}
			const now = performance.now();
			if (now - lastReturn.current < RETURN_COALESCE_MS) return;
			lastReturn.current = now;
			again();
		};
		const onLeave = () => {
			lastReturn.current = 0;
		};
		window.addEventListener("focus", onReturn);
		window.addEventListener("blur", onLeave);
		document.addEventListener("visibilitychange", onReturn);
		return () => {
			window.removeEventListener("focus", onReturn);
			window.removeEventListener("blur", onLeave);
			document.removeEventListener("visibilitychange", onReturn);
		};
	}, []);
	const before = useRef(open);
	useEffect(() => {
		if (open === null && typeof before.current === "string" && refreshOnReturn) {
			lastReturn.current = performance.now();
			again();
		}
		before.current = open;
	}, [open, refreshOnReturn]);
}

function toneOf(state: ListedAgent["state"]): string {
	switch (state) {
		case "blocked":
			return "waiting";
		case "working":
			return "working";
		case "done":
			return "done";
		case "error":
			return "error";
		default:
			return "idle";
	}
}

function requestOf(question: InboxQuestion): Request {
	return {
		id: question.id,
		rev: 0,
		item: "",
		digest: question.digest,
		kind: "question",
		summary: question.summary,
		tool: "",
		arg: "",
		argCut: false,
		questions: question.questions,
		decisions: ["accept"],
		freeText: question.freeText,
	};
}

const AgentCard = memo(function AgentCard({
	agent,
	linked,
	online,
	person,
	plain,
	onNavigate,
}: {
	readonly agent: ListedAgent;
	readonly linked: boolean;
	readonly online: boolean;
	readonly person: string;
	readonly plain: HeldList["plain"];
	readonly onNavigate: ((origin: NavOrigin, event: MouseEvent<HTMLAnchorElement>) => void) | undefined;
}) {
	const linkHref = useLinkHref();
	const terminalPath = useTerminalPath();
	const { t } = useMessages(messages);
	const rowLinkRef = useRef<HTMLAnchorElement>(null);
	const focusRow = useCallback(() => {
		rowLinkRef.current?.focus();
	}, []);
	const host = useHost();
	const [last] = usePageSlot(AnswerSlot, agent.address);
	const primary = agent.name || agent.title || agent.address;
	const facts = [programLabel(agent.program), primary === agent.title ? "" : agent.title, agent.role].filter(
		(fact) => fact !== "",
	);
	const waiting = agent.state === "blocked";
	const question = waiting && online ? agent.question : null;
	const page = useAgentPage()(agent);
	const pageHref = page === undefined ? undefined : linkHref(page.path);
	const threadHref = page?.kind === "chat" ? pageHref : undefined;
	const request = useMemo(() => (question === null ? null : requestOf(question)), [question]);
	const questionKey = question === null ? null : answerKey(question.session, question.id, question.digest);
	const active = useMemo(
		() =>
			request !== null && questionKey !== null && showsTypedField(request) ? [{ key: questionKey, request }] : [],
		[questionKey, request],
	);
	const outcome = last?.outcome ?? undefined;
	const gone =
		last !== undefined &&
		outcome !== undefined &&
		outcome.result !== "accepted" &&
		(request === null || question === null || !isLastFor(last, question.session, request));
	const classes = [
		styles.paneRow,
		waiting ? styles.isWaiting : "",
		linked ? styles.isLinked : "",
		request !== null ? styles.expanded : "",
	]
		.filter(Boolean)
		.join(" ");
	return (
		<li className={classes} data-linked={linked ? "" : undefined} data-state={agent.state}>
			<div className={styles.paneTop}>
				<div className={styles.paneHead}>
					<a
						className={`${styles.paneName} ${styles.paneLink}`}
						data-hc-agent={agent.address}
						data-state={agent.state}
						href={pageHref}
						onClick={(event) => {
							if (threadHref !== undefined) onNavigate?.({ kind: "agent", address: agent.address }, event);
						}}
						ref={rowLinkRef}
					>
						{primary}
					</a>
					{agent.machine === "" ? null : <span className={styles.hostPill}>{agent.machine}</span>}
					<span className={styles.statePill} data-tone={toneOf(agent.state)}>
						{waiting ? t("state.blocked") : stateText(agent.state, agent.waitsFor, t)}
					</span>
				</div>
				{terminalPath === undefined ? null : (
					<a
						aria-label={t("openTerminal")}
						className={styles.screenLink}
						href={linkHref(terminalPath(agent.address))}
						title={t("openTerminal")}
					>
						{t("terminal")}
					</a>
				)}
			</div>
			{facts.length === 0 ? null : <p className={styles.paneMsg}>{facts.join(" · ")}</p>}
			{gone ? <AnswerNotice onClose={() => clearAnswer(host, agent.address)} outcome={outcome} /> : null}
			{request !== null && question !== null && questionKey !== null && threadHref !== undefined ? (
				<InboxQuestionSlot
					address={agent.address}
					key={questionKey}
					onNavigate={onNavigate}
					onUnmountFocused={focusRow}
					person={person}
					plain={plain}
					question={question}
					request={request}
					threadHref={threadHref}
				/>
			) : waiting ? (
				<div className={styles.fallback}>
					<span className={styles.fallbackBadge}>{t(`waits.${agent.waitsFor}`)}</span>
					{threadHref === undefined ? null : (
						<a
							className={styles.threadLink}
							data-hc-open-thread={agent.address}
							href={threadHref}
							onClick={(event) => onNavigate?.({ kind: "openThread", address: agent.address }, event)}
						>
							{t("openThread")}
							<Icon name="chev" size="small" />
						</a>
					)}
				</div>
			) : null}
			<UnsentAnswers active={active} address={agent.address} person={person} />
		</li>
	);
});

/** Interactive in-place question card for one inbox row, sharing picks and send locks with the thread foot. */
function InboxQuestionSlot({
	person,
	address,
	plain,
	question,
	request,
	threadHref,
	onNavigate,
	onUnmountFocused,
}: {
	readonly person: string;
	readonly address: string;
	readonly plain: HeldList["plain"];
	readonly question: InboxQuestion;
	readonly request: Request;
	readonly threadHref: string;
	readonly onNavigate: ((origin: NavOrigin, event: MouseEvent<HTMLAnchorElement>) => void) | undefined;
	readonly onUnmountFocused: () => void;
}) {
	const { cardProps } = useRequestAnswer(person, address, plain, (_request, given, ctx) =>
		plain.answer(
			{ address, session: question.session, request: question.id, digest: question.digest, ...given },
			ctx,
		),
	);
	return (
		<div className={styles.qSlot} data-hc-inbox-question={address}>
			<RequestCard
				{...cardProps(question.session, request)}
				onOpenThread={(event) => onNavigate?.({ kind: "openThread", address }, event)}
				onUnmountFocused={onUnmountFocused}
				openThreadAddress={address}
				threadHref={threadHref}
			/>
		</div>
	);
}
