// The page: the setup, the settings, the savings report, the choice of the board, the board, and the ticket that is open beside it.

import { Button, EmptyState, Skeleton } from "@earendil-works/elanor-react";
import type { Context } from "@earendil-works/pi-roam/v1";
import {
	type AppProps,
	ErrorLine,
	NotAvailable,
	useAction,
	useLinks,
	useMe,
	useMessages,
	type ViewRoute,
} from "@earendil-works/pi-roam/v1/web";
import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import styles from "./board-page.module.css";
import { BoardView, type BoardViewProps } from "./board-view.tsx";
import {
	type HeldBoard,
	type HeldBoards,
	type Shown,
	useBoard,
	useBoards,
	useOnline,
	useSeen,
	useTicket,
} from "./hold.ts";
import look from "./look.module.css";
import { messages } from "./messages.ts";
import { settingsMessages } from "./messages-settings.ts";
import { PromptSheet } from "./prompt-sheets.tsx";
import type { OpenPrompt } from "./prompts.ts";
import { SavingsView } from "./savings-view.tsx";
import { SettingsView } from "./settings-view.tsx";
import { SetupView } from "./setup-view.tsx";
import { TicketPanel } from "./ticket-panel.tsx";

/** Where a thing that is opened inside this app goes: to its own page. */
const DEFAULTS = { kind: "default" } as const;

const STATE_PAGE = `${look.look} ${styles.statePage}`;

/** The page. */
export function BoardPage({ focus, route }: AppProps<Shown>) {
	const links = useLinks();
	const me = useMe();
	useLayoutEffect(() => {
		if (focus !== null) links.replace(focus, DEFAULTS);
	}, [focus, links]);
	if (focus !== null || me === undefined) return null;
	if (me.kind !== "person" || !me.owner) return <NotAvailable />;
	return <Chosen route={route} />;
}

function Chosen({ route }: { readonly route: ViewRoute<Shown> }) {
	const boards = useBoards();
	const online = useOnline();
	const { t } = useMessages(messages);
	const list = boards.kind === "ready" ? boards.held.data.list : undefined;
	const setup = boards.kind === "ready" ? boards.held.data.setup : undefined;
	const shown = route.value;
	/** The board that a person left for the settings. */
	const [left, setLeft] = useState<string | null>(null);
	const first = list?.kind === "list" ? list.first : null;
	/** Then the board of an address is not to be had either. */
	const hasNone = list?.kind === "list" && first === null;
	/** The way back goes there only while its project is still ticked. */
	const back = list?.kind === "list" && list.boards.some((one) => one.id === left) ? left : null;
	const id = hasNone ? null : ((shown.kind === "board" ? shown.board : back) ?? first);
	const hold = useBoard(setup?.kind === "ready" && shown.kind === "board" ? id : null);
	const { readAgain, readTicketAgain } = useSeenBoard(shown, id, hold);
	const { go, replace } = route;
	const open = useCallback((ticket: string | null) => go({ kind: "board", board: id, ticket }), [go, id]);
	const openBoard = useCallback((board: string | null) => go({ kind: "board", board, ticket: null }), [go]);
	const openSettings = useCallback(() => {
		setLeft(id);
		go({ kind: "settings" });
	}, [go, id]);
	const openSavings = useCallback(() => {
		setLeft(id);
		go({ kind: "savings" });
	}, [go, id]);
	// Without a board there is only one thing to do. The address changes too: so the page stays at the first tick, and
	// the person goes to the board when they are done.
	const hasNoBoard = setup?.kind === "ready" && shown.kind === "board" && hasNone;
	useEffect(() => {
		if (hasNoBoard) replace({ kind: "settings" });
	}, [hasNoBoard, replace]);

	// The counts of before can be read also while there is no way to Jira.
	if (shown.kind === "savings") return <SavingsView onSettings={openSettings} />;

	switch (boards.kind) {
		case "loading":
			return <BoardSkeleton label={t("loadingBoard")} />;
		case "unavailable":
			return (
				<div className={STATE_PAGE} data-jb-page="unavailable">
					<NotAvailable />
				</div>
			);
		case "failed":
			return (
				<div className={STATE_PAGE} data-jb-page="failed">
					<ErrorLine text={boards.error} />
				</div>
			);
		case "ready":
			break;
	}

	const { data } = boards.held;
	if (data.setup.kind !== "ready") return <SetupView setup={data.setup} />;

	if (shown.kind === "settings" || hasNoBoard) {
		return (
			<SettingsView boards={boards.held} onBoard={openBoard} onSavings={openSavings} setup={data.setup} start={id} />
		);
	}

	if (list?.kind === "reading") return <BoardSkeleton label={t("loadingBoard")} />;
	if (list?.kind === "failed") {
		return (
			<div className={STATE_PAGE} data-jb-page="failed">
				<EmptyState.Root>
					<EmptyState.Body>
						<EmptyState.Copy>
							<EmptyState.Title level={1}>{t("title")}</EmptyState.Title>
							<EmptyState.Description>
								{t("trouble", list.trouble.why, list.trouble.detail)}
							</EmptyState.Description>
						</EmptyState.Copy>
						<EmptyState.Actions>
							<RetryBoards held={boards.held} />
							<SettingsButton onClick={openSettings} />
						</EmptyState.Actions>
					</EmptyState.Body>
				</EmptyState.Root>
			</div>
		);
	}

	switch (hold.kind) {
		case "loading":
			return <BoardSkeleton label={t("loadingBoard")} />;
		case "unavailable":
			return (
				<div className={STATE_PAGE} data-jb-page="unavailable">
					<NotAvailable />
				</div>
			);
		case "failed":
			return (
				<div className={STATE_PAGE} data-jb-page="failed">
					<ErrorLine text={hold.error} />
				</div>
			);
		case "ready":
			break;
	}

	const now = hold.held.data.now;
	if (now === undefined || now.kind === "reading") return <BoardSkeleton label={t("loadingBoard")} />;
	if (now.kind === "failed") {
		return (
			<div className={STATE_PAGE} data-jb-page="failed">
				<EmptyState.Root>
					<EmptyState.Body>
						<EmptyState.Copy>
							<EmptyState.Title level={1}>{t("title")}</EmptyState.Title>
							<EmptyState.Description>
								{t("trouble", now.trouble.why, now.trouble.detail)}
							</EmptyState.Description>
						</EmptyState.Copy>
						<EmptyState.Actions>
							<RetryBoard held={hold.held} readAgain={readAgain} />
							<SettingsButton onClick={openSettings} />
						</EmptyState.Actions>
					</EmptyState.Body>
				</EmptyState.Root>
			</div>
		);
	}

	// With another Jira all of it begins again: a card in the hand or an open dialog belongs to the one before.
	return (
		<div className={`${look.look} ${styles.page}`} data-jb-page="board" key={now.board.project.site}>
			<OpenBoard
				at={now.at}
				board={now.board}
				boards={list?.kind === "list" ? list.boards : []}
				held={hold.held}
				isDemo={setup?.kind === "ready" && setup.way === "demo"}
				onOpen={open}
				onSelectBoard={openBoard}
				onSettings={openSettings}
				online={online}
				open={shown.ticket}
				partial={now.partial}
				readAgain={readAgain}
				readTicketAgain={readTicketAgain}
				trouble={now.trouble}
			/>
		</div>
	);
}

type OpenBoardProps = Omit<BoardViewProps, "onPrompt"> & {
	readonly readTicketAgain: (ctx: Context) => Promise<void>;
};

/** The board, the ticket beside it and the window of a prompt, which ends with the board that it was opened on. */
function OpenBoard({ readTicketAgain, ...props }: OpenBoardProps) {
	const { board, held, open, onOpen } = props;
	const [prompt, setPrompt] = useState<OpenPrompt | null>(null);
	const [under, setUnder] = useState(board.id);
	// Before anything is drawn: the window would begin its work for the ticket of the board before.
	if (under !== board.id) {
		setUnder(board.id);
		setPrompt(null);
	}
	return (
		<>
			<BoardView {...props} onPrompt={setPrompt} />
			{open === null ? null : (
				<TicketPanel
					board={board}
					held={held}
					onOpen={onOpen}
					onPrompt={setPrompt}
					readAgain={readTicketAgain}
					ticketKey={open}
				/>
			)}
			{prompt === null ? null : (
				<PromptSheet board={board} held={held} onClose={() => setPrompt(null)} prompt={prompt} />
			)}
		</>
	);
}

/**
 * Tells the server which board and which ticket the person opened, once they show. The answers read the board or the
 * ticket again for a press.
 */
function useSeenBoard(shown: Shown, id: string | null, hold: ReturnType<typeof useBoard>) {
	const { board: named, ticket: key } = shown.kind === "board" ? shown : { board: null, ticket: null };
	const board = hold.kind === "ready" ? hold.held : undefined;
	const now = board?.data.now;
	/** The first board for an address without one: another file can name another, and nobody opened that. */
	const [first, setFirst] = useState<string | null>(null);
	if (first === null && id !== null) setFirst(id);
	const readAgain = useSeen(
		shown.kind === "board" ? (named ?? first) : null,
		now?.kind === "board" && now.trouble === null ? now.at : null,
		async (ctx) => board?.plain.seen({ what: "board" }, ctx),
		async (ctx) => (await board?.plain.again(ctx)) ?? false,
	);
	const ticketHold = useTicket(id ?? "", id === null ? null : key);
	const ticket = ticketHold.kind === "ready" ? ticketHold.held : undefined;
	const details = ticket?.data.now;
	const readTicketAgain = useSeen(
		key,
		details?.kind === "ticket" && details.trouble === null ? details.at : null,
		async (ctx) => ticket?.plain.seen({ by: "page" }, ctx),
		async (ctx) => (await ticket?.plain.again(ctx)) ?? false,
	);
	return { readAgain, readTicketAgain };
}

function RetryBoards({ held }: { readonly held: HeldBoards }) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	return (
		<Button
			disabled={action.pending}
			hierarchy="primary"
			onClick={() => void action.run((ctx) => held.plain.again(ctx))}
		>
			{t("retry")}
		</Button>
	);
}

function RetryBoard({
	held,
	readAgain,
}: {
	readonly held: HeldBoard;
	readonly readAgain: (ctx: Context) => Promise<void>;
}) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	return (
		<Button disabled={action.pending} hierarchy="primary" onClick={() => void action.run(readAgain)}>
			{t("retry")}
		</Button>
	);
}

/** The way to the settings where there is no board with its gear. */
function SettingsButton({ onClick }: { readonly onClick: () => void }) {
	const { t } = useMessages(settingsMessages);
	return (
		<Button data-jb-settings="" hierarchy="secondary" onClick={onClick}>
			{t("settingsTitle")}
		</Button>
	);
}

const SKELETON_COLUMNS = [4, 5, 3, 4, 2, 5];

function BoardSkeleton({ label }: { readonly label: string }) {
	return (
		<section
			aria-busy="true"
			aria-label={label}
			className={`${look.look} ${styles.skeletonPage}`}
			data-jb-page="reading"
		>
			<div className={styles.skeletonHead}>
				<div className={styles.skeletonHeadTop}>
					<Skeleton className={styles.skeletonTitle} />
					<Skeleton className={styles.skeletonMeta} />
				</div>
				<Skeleton className={styles.skeletonRail} />
			</div>
			<div className={styles.skeletonColumns}>
				{SKELETON_COLUMNS.map((cards, colIndex) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: static skeleton placeholders.
					<div className={styles.skeletonColumn} key={colIndex}>
						<Skeleton className={styles.skeletonColHead} />
						{Array.from({ length: cards }, (_, cardIndex) => (
							// biome-ignore lint/suspicious/noArrayIndexKey: static skeleton placeholders.
							<div className={styles.skeletonCard} key={cardIndex}>
								<Skeleton className={styles.skeletonLineShort} />
								<Skeleton className={styles.skeletonLineLong} />
								<Skeleton className={styles.skeletonLineMid} />
							</div>
						))}
					</div>
				))}
			</div>
		</section>
	);
}
