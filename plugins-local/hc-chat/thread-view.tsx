// One agent's chat: who it is and what it does, its rows with the newest at the end, and below them what the reader must
// know and can do (`foot.tsx`).

import { Button, ButtonLink, Heading, IconButton, Notice } from "@earendil-works/elanor-react";
import {
	ArrowBackIcon,
	ArrowDownwardIcon,
	ErrorLine,
	NotAvailable,
	TerminalIcon,
	useAction,
	useHeld,
	useLinkHref,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { Empty } from "./empty.tsx";
import { Foot } from "./foot.tsx";
import { useOnline } from "./hold.ts";
import { useKeepEnd } from "./keep-end.ts";
import look from "./look.module.css";
import { Mark } from "./mark.tsx";
import { messages } from "./messages.ts";
import { HcInbox, HcThread, type Head, type Row } from "./own.ts";
import { listPath, useTerminalPath } from "./route.ts";
import { type HeldThread, RowView, StepsLine } from "./row-view.tsx";
import { entriesOf } from "./steps.ts";
import { Again, Warning } from "./thread-parts.tsx";
import styles from "./thread-view.module.css";
import { problemText, stateText } from "./words.ts";

const READ = ["head", "list"] as const;

/** Within this many viewports of the start, older rows load. */
const OLDER_WITHIN = 1;

/** The thread of `address`. */
export function ThreadView({ address }: { readonly address: string }) {
	const thread = useHeld(HcThread, { address }, READ);
	return (
		<div className={styles.thread} data-hc-thread={address}>
			<ThreadHead address={address} head={thread.kind === "ready" ? thread.held.data.head : null} />
			{thread.kind === "ready" ? <ThreadShown address={address} held={thread.held} /> : null}
			{thread.kind === "failed" ? <ErrorLine text={thread.error} /> : null}
			{thread.kind === "unavailable" ? <NotAvailable /> : null}
		</div>
	);
}

function ThreadHead({ address, head }: { readonly address: string; readonly head: Head | null }) {
	const linkHref = useLinkHref();
	const terminalPath = useTerminalPath();
	const online = useOnline();
	const { t } = useMessages(messages);
	// The inbox is read again and again, so a new title shows here too. A list with a problem is old: it names nobody.
	const held = useHeld(HcInbox, {}, ["inbox"]);
	const inbox = held.kind === "ready" ? held.held.data.inbox : undefined;
	const who =
		inbox?.kind === "list" && inbox.problem === null
			? inbox.agents.find((agent) => agent.address === address)
			: undefined;
	// The state of a lost link is not the state now.
	const state = online && head?.link === "live" ? head.state : "unknown";
	const name = who?.title || who?.name || address;
	const facts = [
		name === address ? "" : address,
		who?.role,
		head?.program,
		who?.space,
		who?.machine,
		head?.model,
	].filter(Boolean);
	return (
		<header className={`${look.glass} ${styles.head}`} data-hc-thread-head="">
			{/* Shows only where the inbox does not (`chat-view.module.css`). */}
			<ButtonLink
				aria-label={t("allChats")}
				data-hc-back=""
				hierarchy="tertiary"
				href={linkHref(listPath())}
				iconStart={<ArrowBackIcon />}
			/>
			<div className={styles.who}>
				<Heading className={styles.name} level={2} size={5}>
					{name}
				</Heading>
				<p className={styles.facts}>{facts.join(" · ")}</p>
			</div>
			<span className={styles.state} data-state={state}>
				<Mark state={state} />
				{stateText(state, head?.waitsFor ?? "", t)}
			</span>
			{terminalPath === undefined ? null : (
				<ButtonLink
					aria-label={t("terminal")}
					data-hc-terminal-link=""
					hierarchy="tertiary"
					href={linkHref(terminalPath(address))}
					iconStart={<TerminalIcon />}
				/>
			)}
		</header>
	);
}

function ThreadShown({ address, held }: { readonly address: string; readonly held: HeldThread }) {
	const { head, list } = held.data;
	const rows = useMemo(() => list.rows.toReversed(), [list.rows]);
	const end = useKeepEnd(rows[0]?.key);
	const older = useAction(held);
	const live = useOnline() && head.link === "live";
	const { t } = useMessages(messages);
	// A question that waits shows once: in the foot, with its choices. The bridge names no row for it: the text does.
	const asked = live ? head.requests.map(({ questions }) => questions[0]?.text) : [];
	const shown = rows.filter(
		({ item }) => item.kind !== "question" || item.state !== "open" || !asked.includes(item.questions[0]?.text ?? ""),
	);
	// Scroll events come faster than a render shows that a page is on its way.
	const loading = useRef(false);
	/** The older pages that came. */
	const [pages, setPages] = useState(0);
	const loadOlder = async () => {
		if (loading.current || !list.moreAfter) return;
		loading.current = true;
		end.beforeOlder();
		const { kind } = await older.run((ctx) => held.plain.more(ctx));
		loading.current = false;
		if (kind === "done") setPages((before) => before + 1);
	};
	const loadNear = () => {
		const element = end.scroller.current;
		if (element !== null && element.scrollTop < OLDER_WITHIN * element.clientHeight) void loadOlder();
	};
	// After a refusal only the reader asks again, not each row that comes.
	const loadUnasked = () => {
		if (older.error === undefined) loadNear();
	};
	// Folded steps can leave a page of rows shorter than the window, and then nothing scrolls.
	const fill = useEffectEvent(loadUnasked);
	// biome-ignore lint/correctness/useExhaustiveDependencies: looks again when rows came
	useEffect(() => fill(), [pages, rows.length]);
	const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
	const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(new Set());
	const setOpen = (steps: readonly Row[], open: boolean) => {
		const keys = steps.map(({ key }) => key);
		setOpened((before) => withKeys(before, keys, open));
		if (!open) setUnfolded((before) => withKeys(before, keys, false));
	};
	// One function for the life of the view: a row is drawn again only when its props change.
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
							{list.moreAfter ? (
								<Button hierarchy="tertiary" onClick={loadOlder} pending={older.pending}>
									{t("earlier")}
								</Button>
							) : head.earlierTurns > 0 ? (
								<p>{t("notShown", head.earlierTurns)}</p>
							) : null}
							<ErrorLine text={older.error} />
						</div>
						{head.guessed && rows.length > 0 ? <Warning title={t("guessed")} /> : null}
						{entriesOf(shown, opened, unfolded, list.moreAfter).map((entry) =>
							entry.kind === "steps" ? (
								<StepsLine
									count={entry.rows.length}
									key={`steps ${entry.key}`}
									ms={entry.ms}
									onOpen={(open) => setOpen(entry.rows, open)}
									open={entry.open}
								/>
							) : (
								<RowView
									current={live || !isOpen(entry.row)}
									held={held}
									key={entry.row.key}
									leaves={entry.leaves}
									local={!address.includes("/")}
									onFold={onFold}
									open={unfolded.has(entry.row.key)}
									row={entry.row}
									step={entry.step}
								/>
							),
						)}
						{rows.length === 0 ? <NoRows head={head} held={held} /> : null}
					</div>
				</section>
			</div>
			<div className={styles.dock} ref={end.dock}>
				{end.away ? (
					<IconButton
						aria-label={t("toEnd")}
						className={`${look.glass} ${styles.toEnd}`}
						data-hc-to-end=""
						density="default"
						onClick={end.toEnd}
					>
						<ArrowDownwardIcon />
					</IconButton>
				) : null}
				<Foot address={address} held={held} />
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
				<Notice.Root semantic="information">
					<Notice.Icon />
					<Notice.Title>
						{t("screenAt", screen.at)} {screen.cut ? t("screenCut") : ""}
					</Notice.Title>
				</Notice.Root>
				{/* biome-ignore lint/a11y/noNoninteractiveTabindex: a scroller must take the keyboard */}
				<pre tabIndex={0}>{screen.text.trim() === "" ? t("screenEmpty") : screen.text.trimEnd()}</pre>
				<Again held={held} />
			</div>
		);
	if (screen?.kind === "failed") return <Empty title={t("screenFailed")}>{problemText(screen.problem, t)}</Empty>;
	if (head.link === "live") return <Empty title={t("empty")} />;
	return head.link === "connecting" ? <Empty title={t("connecting")} /> : null;
}
