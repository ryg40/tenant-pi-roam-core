// One agent's chat: its head, the messages, and what stands below them (`foot.tsx`).
// Built from `topic/gui-chatpage`'s version to preserve its row memoization and warm code color rules.

import {
	ErrorLine,
	NotAvailable,
	useAction,
	useHeld,
	useHost,
	useLinkHref,
	useMessages,
	useWarmCodeColors,
} from "@earendil-works/pi-roam/v1/web";
import { memo, useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Empty } from "./empty.tsx";
import { isAgentAway, isInFront, isTerminalGone } from "./ended.ts";
import { Foot } from "./foot.tsx";
import { LIST_READ, useOnline } from "./hold.ts";
import { useKeepEnd } from "./keep-end.ts";
import look from "./look.module.css";
import { messages } from "./messages.ts";
import { markUsed, useOpenBox } from "./open-box.ts";
import { type Earlier, HcList, HcThread, type Head, listedAgentIn, type ChatRow as Row } from "./own.ts";
import { listPath, useTerminalPath } from "./route.ts";
import { type HeldThread, RowView, StepsLine } from "./row-view.tsx";
import { Icon } from "./sprite.tsx";
import { entriesOf } from "./steps.ts";
import { Again, Warning } from "./thread-parts.tsx";
import styles from "./thread-view.module.css";
import { problemText, stateText } from "./words.ts";

const READ = ["head", "list"] as const;

/** Within this many viewports of the start, older rows load. */
const OLDER_WITHIN = 1;

/** The thread of `address`. */
export function ThreadView({
	address,
	name,
	onOpenDrawer,
	focusToken,
	takeFocus,
}: {
	readonly address: string;
	readonly name?: string | undefined;
	readonly onOpenDrawer?: () => void;
	readonly focusToken?: number;
	readonly takeFocus?: () => boolean;
}) {
	const thread = useHeld(HcThread, { address }, READ);
	const host = useHost();
	const threadRef = useRef<HTMLDivElement>(null);
	const onUse = useCallback(() => markUsed(host, address), [host, address]);
	// biome-ignore lint/correctness/useExhaustiveDependencies: focus runs only on deliberate navigation (`focusToken`), never polls
	useLayoutEffect(() => {
		if (takeFocus?.()) threadRef.current?.focus();
	}, [address, focusToken, takeFocus]);
	return (
		<div
			className={styles.thread}
			data-hc-thread={address}
			onFocusCapture={onUse}
			onPointerDownCapture={onUse}
			ref={threadRef}
			tabIndex={-1}
		>
			<ThreadHead
				address={address}
				name={name}
				head={thread.kind === "ready" ? thread.held.data.head : null}
				onOpenDrawer={onOpenDrawer}
			/>
			{thread.kind === "ready" ? <ThreadShown address={address} held={thread.held} /> : null}
			{thread.kind === "failed" ? <ErrorLine text={thread.error} /> : null}
			{thread.kind === "unavailable" ? <NotAvailable /> : null}
		</div>
	);
}

const ThreadHead = memo(function ThreadHead({
	address,
	head,
	name: fallback,
	onOpenDrawer,
}: {
	readonly address: string;
	readonly head: Head | null;
	readonly name: string | undefined;
	readonly onOpenDrawer: (() => void) | undefined;
}) {
	const linkHref = useLinkHref();
	const terminalPath = useTerminalPath();
	const online = useOnline();
	const { t } = useMessages(messages);
	// The inbox is read again and again, so a new title shows here too.
	const held = useHeld(HcList, {}, LIST_READ);
	const who =
		held.kind === "ready"
			? listedAgentIn(held.held.data.meta, held.held.data.agents.rows, address, head?.terminal ?? "")
			: undefined;
	const away = online && head?.link === "live" && isAgentAway(head);
	const ended = online && head !== null && isTerminalGone(head);
	const live = online && head?.link === "live" && !away;
	// The state of a lost link is not the state now.
	const state = live ? head.state : "unknown";
	const name = who?.name || who?.title || fallback || address;
	const ref = useRef<HTMLElement>(null);
	useOpenBox(ref, address, name, who, head);
	const crumb =
		who?.machine !== undefined && who.machine !== ""
			? address
			: name === address
				? ""
				: [who?.space, address].filter(Boolean).join(" / ");
	const conn =
		!online || away || head?.link === "lost" || head?.link === "refused" || head?.link === "ended"
			? "disconnected"
			: live
				? "live"
				: "connecting";
	return (
		<header className={styles.head} data-hc-thread-head="" ref={ref}>
			{onOpenDrawer === undefined ? null : (
				<>
					<button
						aria-label={t("openConversations")}
						className={`${look.button} ${look.quiet} ${styles.menuBtn}`}
						data-hc-thread-menu=""
						onClick={onOpenDrawer}
						type="button"
					>
						<Icon name="menu" size="small" />
					</button>
					<a
						aria-label={t("allChats")}
						className={`${look.button} ${look.quiet}`}
						data-hc-back=""
						href={linkHref(listPath())}
						title={t("allChats")}
					>
						<Icon name="back" size="small" />
					</a>
				</>
			)}
			<div className={styles.identity} data-hc-thread-identity="">
				<h2 className={styles.threadTitle}>{name}</h2>
				{crumb === "" ? null : <span className={styles.crumb}>{crumb}</span>}
				<span className={look.stateTag} data-state={state}>
					{away
						? t("awayState")
						: ended
							? t("endedState")
							: state === "blocked"
								? t("state.blocked")
								: stateText(state, head?.waitsFor ?? "", t)}
				</span>
			</div>
			<span
				className={conn === "live" ? `${styles.connection} ${styles.online}` : styles.connection}
				data-hc-thread-conn=""
			>
				{t(conn)}
			</span>
			{terminalPath === undefined ? null : (
				<a
					aria-label={t("openTerminal")}
					className={`${look.button} ${look.quiet}`}
					data-hc-terminal-link=""
					href={linkHref(terminalPath(address))}
					title={t("openTerminal")}
				>
					<Icon name="term" size="small" />
					{t("terminal")}
				</a>
			)}
		</header>
	);
});

function ThreadShown({ address, held }: { readonly address: string; readonly held: HeldThread }) {
	useWarmCodeColors();
	const linkHref = useLinkHref();
	const terminalPath = useTerminalPath();
	const screenHref = terminalPath === undefined ? undefined : linkHref(terminalPath(address));
	const { head, list } = held.data;
	// A new terminal at this address must not inherit a focused message box.
	const [start, setStart] = useState(head.terminal);
	if (head.terminal !== "" && head.terminal !== start) setStart(head.terminal);
	const { requests, terminal } = head;
	// Keep the past out of the live list: only prompts there can confirm a send.
	const [loaded, setLoaded] = useState<Earlier & { terminal: string }>();
	const past = head.hasParent && !list.moreAfter && loaded?.terminal === terminal ? loaded : undefined;
	const more = list.moreAfter || (past?.more ?? head.hasParent);
	const rows = useMemo(() => [...list.rows, ...(past?.rows ?? [])].reverse(), [list.rows, past]);
	// Read at each draw: the rows draw again when the first new one of another day comes.
	const day = new Date().toDateString();
	const older = useAction(held);
	const live = useOnline() && head.link === "live" && isInFront(head);
	const { t } = useMessages(messages);
	// A question that waits shows once: in the foot, with its choices. The bridge names no row for it: the text does.
	const shown = useMemo(() => {
		const asked = live ? requests.map(({ questions }) => questions[0]?.text) : [];
		return rows.filter(
			({ item, n }) =>
				n < 0 ||
				item.kind !== "question" ||
				item.state !== "open" ||
				!asked.includes(item.questions[0]?.text ?? ""),
		);
	}, [rows, live, requests]);
	const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
	const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(new Set());
	const entries = useMemo(() => entriesOf(shown, opened, unfolded, more), [shown, opened, unfolded, more]);
	const end = useKeepEnd(rows[0]?.key, entries, head);
	// Scroll events come faster than a render shows that a page is on its way.
	const loading = useRef(false);
	/** The older pages that came. */
	const [pages, setPages] = useState(0);
	const loadOlder = async () => {
		if (loading.current || !more) return;
		loading.current = true;
		end.beforeOlder();
		const before = list.moreAfter ? null : { terminal, offset: past?.rows.length ?? 0 };
		const result = await older.run((ctx) => held.plain.more(before, ctx));
		loading.current = false;
		if (result.kind !== "done") return;
		if (result.value === null) setPages((count) => count + 1);
		else setLoaded({ terminal, more: result.value.more, rows: [...(past?.rows ?? []), ...result.value.rows] });
	};
	const loadNear = () => {
		const element = end.scroller.current;
		if (element !== null && element.scrollTop < OLDER_WITHIN * element.clientHeight) void loadOlder();
	};
	// Only a scroll or a press can enter another chat. A short live page can fill itself, but not after a refusal.
	const loadUnasked = () => {
		if (list.moreAfter && older.error === undefined) loadNear();
	};
	// Folded steps can leave a page of rows shorter than the window, and then nothing scrolls.
	const fill = useEffectEvent(loadUnasked);
	// biome-ignore lint/correctness/useExhaustiveDependencies: looks again when rows came or folded
	useEffect(() => fill(), [pages, rows.length, entries.length]);
	/** The entries on the page, for a press on the line of a run. */
	const drawn = useRef(entries);
	useLayoutEffect(() => {
		drawn.current = entries;
	}, [entries]);
	// One function each for the life of the view: a line or a row is drawn again only when its props change.
	const onOpen = useCallback((run: string, open: boolean) => {
		const entry = drawn.current.find((each) => each.kind === "steps" && each.key === run);
		if (entry?.kind !== "steps") return;
		const keys = entry.rows.map(({ key }) => key);
		setOpened((before) => withKeys(before, keys, open));
		if (!open) setUnfolded((before) => withKeys(before, keys, false));
	}, []);
	const onFold = useCallback(
		(key: string, open: boolean) => setUnfolded((before) => withKeys(before, [key], open)),
		[],
	);
	const onScroll = () => {
		// A row that comes scrolls too, for a reader at the end.
		if (end.onScroll()) loadNear();
		else loadUnasked();
	};
	return (
		<>
			<div className={styles.list}>
				<section
					aria-label={t("messages")}
					className={styles.scroller}
					onScroll={onScroll}
					ref={end.scroller}
					// biome-ignore lint/a11y/noNoninteractiveTabindex: a scroller must take the keyboard
					tabIndex={0}
				>
					<div
						className={styles.column}
						onClickCapture={(event) => {
							if ((event.target as Element).closest("[data-hc-fold]") !== null) end.letGo();
						}}
						ref={end.content}
					>
						<div className={styles.start}>
							{more ? (
								<button
									className={look.divider}
									disabled={older.pending}
									onClick={() => void loadOlder()}
									type="button"
								>
									{t("earlier")}
								</button>
							) : head.earlierTurns > 0 && !past?.rows.length ? (
								<p>{t("notShown", head.earlierTurns)}</p>
							) : null}
							<ErrorLine text={older.error} />
						</div>
						{head.guessed && rows.length > 0 ? <Warning title={t("guessed")} /> : null}
						{entries.map((entry) =>
							entry.kind === "steps" ? (
								<StepsLine
									current={live}
									key={`steps ${entry.key}`}
									ms={entry.ms}
									onOpen={onOpen}
									open={entry.open}
									rows={entry.rows}
									run={entry.key}
								/>
							) : (
								<RowView
									current={live || !isOpen(entry.row)}
									day={day}
									gap={entry.row.n === -1 ? head.earlierTurns : 0}
									key={entry.row.key}
									leaves={entry.leaves}
									local={!address.includes("/")}
									mounted={end.mounted}
									ms={entry.ms}
									onFold={onFold}
									open={unfolded.has(entry.row.key)}
									plain={held.plain}
									row={entry.row}
									screenHref={entry.row.n < 0 ? undefined : screenHref}
									step={entry.step}
								/>
							),
						)}
						{list.rows.length === 0 ? <NoRows head={head} held={held} /> : null}
					</div>
				</section>
			</div>
			<div className={styles.dock}>
				{end.away ? (
					<button
						aria-label={t("toEnd")}
						className={`${look.button} ${styles.toEnd}`}
						data-hc-to-end=""
						onClick={end.toEnd}
						type="button"
					>
						<Icon name="up" size="small" />
						{t("toEnd")}
					</button>
				) : null}
				<Foot address={address} held={held} key={start} />
			</div>
		</>
	);
}

/** `before` with `keys` in it, or without them. */
function withKeys(before: ReadonlySet<string>, keys: readonly string[], present: boolean): ReadonlySet<string> {
	const next = new Set(before);
	for (const key of keys) {
		if (present) next.add(key);
		else next.delete(key);
	}
	return next;
}

/** Whether a row says that something goes on now: on a lost link nobody knows. */
function isOpen({ item }: Row): boolean {
	return (item.kind === "tool" && item.status === "running") || (item.kind === "question" && item.state === "open");
}

/** What stands in the place of the rows: that they come, that there are none, or the screen of the terminal. */
function NoRows({ head, held }: { readonly head: Head; readonly held: HeldThread }) {
	const { t } = useMessages(messages);
	const { screen } = head;
	if (screen?.kind === "text")
		return (
			<div className={styles.screen} data-hc-screen="">
				<Warning title={`${t("screenAt", screen.at)} ${screen.cut ? t("screenCut") : ""}`} />
				{/* biome-ignore lint/a11y/noNoninteractiveTabindex: a scroller must take the keyboard */}
				<pre tabIndex={0}>{screen.text.trim() === "" ? t("screenEmpty") : screen.text.trimEnd()}</pre>
				<Again plain={held.plain} />
			</div>
		);
	if (screen?.kind === "failed") return <Empty title={t("screenFailed")}>{problemText(screen.problem, t)}</Empty>;
	if (head.link === "live") return <Empty title={t("empty")} />;
	return head.link === "connecting" ? <Empty title={t("connecting")} /> : null;
}
