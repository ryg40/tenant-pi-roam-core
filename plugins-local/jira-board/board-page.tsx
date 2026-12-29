// The page: the setup, the choice of the board, the board, and the ticket that is open beside it.

import { Button, EmptyState, Skeleton } from "@earendil-works/elanor-react";
import {
	type AppProps,
	ErrorLine,
	type Held,
	NotAvailable,
	useAction,
	useLinks,
	useMe,
	useMessages,
	type ViewRoute,
} from "@earendil-works/pi-roam/v1/web";
import { useCallback, useLayoutEffect } from "react";
import styles from "./board-page.module.css";
import { BoardView } from "./board-view.tsx";
import { type HeldBoard, type Shown, useBoard, useBoards, useOnline } from "./hold.ts";
import { messages } from "./messages.ts";
import type { Boards } from "./own.ts";
import { SetupView } from "./setup-view.tsx";
import { TicketPanel } from "./ticket-panel.tsx";

/** Where a thing that is opened inside this app goes: to its own page. */
const DEFAULTS = { kind: "default" } as const;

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
	const id = route.value.board ?? (list?.kind === "list" ? list.first : null);
	const hold = useBoard(setup?.kind === "ready" ? id : null);
	const { go } = route;
	const open = useCallback((ticket: string | null) => go({ board: id, ticket }), [go, id]);
	const selectBoard = useCallback((nextId: string) => go({ board: nextId, ticket: null }), [go]);

	switch (boards.kind) {
		case "loading":
			return <BoardSkeleton label={t("loadingBoard")} />;
		case "unavailable":
			return (
				<div className={styles.statePage} data-jb-page="unavailable">
					<NotAvailable />
				</div>
			);
		case "failed":
			return (
				<div className={styles.statePage} data-jb-page="failed">
					<ErrorLine text={boards.error} />
				</div>
			);
		case "ready":
			break;
	}

	if (setup !== undefined && setup.kind !== "ready") {
		return <SetupView setup={setup} />;
	}

	if (list?.kind === "reading") return <BoardSkeleton label={t("loadingBoard")} />;
	if (list?.kind === "failed") {
		return (
			<div className={styles.statePage} data-jb-page="failed">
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
						</EmptyState.Actions>
					</EmptyState.Body>
				</EmptyState.Root>
			</div>
		);
	}
	if (list?.kind === "list" && id === null) {
		return (
			<div className={styles.statePage} data-jb-page="empty">
				<EmptyState.Root>
					<EmptyState.Body>
						<EmptyState.Copy>
							<EmptyState.Title level={1}>{t("noBoardsTitle")}</EmptyState.Title>
							<EmptyState.Description>{t("noBoardsBody")}</EmptyState.Description>
						</EmptyState.Copy>
						<EmptyState.Actions>
							<RetryBoards held={boards.held} />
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
				<div className={styles.statePage} data-jb-page="unavailable">
					<NotAvailable />
				</div>
			);
		case "failed":
			return (
				<div className={styles.statePage} data-jb-page="failed">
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
			<div className={styles.statePage} data-jb-page="failed">
				<EmptyState.Root>
					<EmptyState.Body>
						<EmptyState.Copy>
							<EmptyState.Title level={1}>{t("title")}</EmptyState.Title>
							<EmptyState.Description>
								{t("trouble", now.trouble.why, now.trouble.detail)}
							</EmptyState.Description>
						</EmptyState.Copy>
						<EmptyState.Actions>
							<RetryBoard held={hold.held} />
						</EmptyState.Actions>
					</EmptyState.Body>
				</EmptyState.Root>
			</div>
		);
	}

	const { ticket } = route.value;
	return (
		<div className={styles.page} data-jb-page="board">
			<BoardView
				at={now.at}
				board={now.board}
				boards={list?.kind === "list" ? list.boards : []}
				held={hold.held}
				isDemo={setup?.kind === "ready" && setup.way === "demo"}
				onOpen={open}
				onSelectBoard={selectBoard}
				online={online}
				open={ticket}
				partial={now.partial}
				trouble={now.trouble}
			/>
			{ticket === null ? null : <TicketPanel board={now.board} held={hold.held} onOpen={open} ticketKey={ticket} />}
		</div>
	);
}

function RetryBoards({ held }: { readonly held: Held<typeof Boards, readonly ["setup", "list"]> }) {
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

function RetryBoard({ held }: { readonly held: HeldBoard }) {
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

const SKELETON_COLUMNS = [4, 5, 3, 4, 2, 5];

function BoardSkeleton({ label }: { readonly label: string }) {
	return (
		<section aria-busy="true" aria-label={label} className={styles.skeletonPage} data-jb-page="reading">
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
