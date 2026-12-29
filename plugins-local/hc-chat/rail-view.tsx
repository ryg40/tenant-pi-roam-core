// ServR's Quiet Space Rail (`Rail.svelte`): collapsible sidebar on desktop, slide-over modal drawer on narrow widths.

import { useLinkHref, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type MouseEvent, memo, type RefObject, useEffect, useMemo, useRef, useState } from "react";
import type { AgentBlock } from "./blocks.ts";
import { CopyButton } from "./copy-button.tsx";
import look from "./look.module.css";
import { Mark } from "./mark.tsx";
import { messages } from "./messages.ts";
import type { ListedAgent } from "./own.ts";
import styles from "./rail-view.module.css";
import { type NavOrigin, useAgentPage, useTerminalPath } from "./route.ts";
import { Icon } from "./sprite.tsx";

const CLOCK_MS = 30_000;

/** Advances one 30 s clock only while the page is visible, driving both the refresh age and every row's change age. */
function useVisibleClock(listAt: number | null): number {
	const [now, setNow] = useState(() => Date.now());
	useEffect(() => {
		const tick = () => setNow(Date.now());
		let timer: ReturnType<typeof setInterval> | undefined;
		const start = () => {
			if (timer === undefined) timer = setInterval(tick, CLOCK_MS);
		};
		const stop = () => {
			if (timer !== undefined) {
				clearInterval(timer);
				timer = undefined;
			}
		};
		const sync = () => {
			if (document.hidden) stop();
			else {
				tick();
				start();
			}
		};
		if (!document.hidden) start();
		document.addEventListener("visibilitychange", sync);
		return () => {
			stop();
			document.removeEventListener("visibilitychange", sync);
		};
	}, []);
	return listAt !== null && listAt > now ? listAt : now;
}

/** The rail sidebar and its narrow-width modal drawer. */
export const RailView = memo(function RailView({
	blocks,
	open,
	listAt,
	old,
	problem,
	refreshing,
	onRefresh,
	drawerOpen,
	onCloseDrawer,
	onNavigate,
	navRef,
}: {
	readonly blocks: readonly AgentBlock[];
	readonly open: string | null;
	readonly listAt: number | null;
	readonly old: boolean;
	readonly problem: string;
	readonly refreshing: boolean;
	readonly onRefresh: () => void;
	readonly drawerOpen: boolean;
	readonly onCloseDrawer: () => void;
	readonly onNavigate?: (origin: NavOrigin, event: MouseEvent<HTMLAnchorElement>) => void;
	readonly navRef?: RefObject<HTMLElement | null>;
}) {
	const { t } = useMessages(messages);
	const linkHref = useLinkHref();
	const pageOf = useAgentPage();
	const [folded, setFolded] = useState(false);
	const [filter, setFilter] = useState("");
	const [opened, setOpened] = useState<Readonly<Record<string, boolean>>>({});
	const [searchOpened, setSearchOpened] = useState<Readonly<Record<string, boolean>>>({});
	const inputRef = useRef<HTMLInputElement>(null);
	const foldRef = useRef<HTMLButtonElement>(null);
	const drawerRef = useRef<HTMLDialogElement>(null);
	const clock = useVisibleClock(listAt);
	const search = filter.trim().toLowerCase();
	const visible = useMemo(
		() =>
			search === ""
				? blocks
				: blocks
						.map((block) => {
							const entries = block.entries.filter(({ agent }) =>
								[agent.title, agent.name, agent.address, block.label, agent.machine].some((value) =>
									value.toLowerCase().includes(search),
								),
							);
							let waiting = 0;
							for (const { agent } of entries) if (agent.state === "blocked") waiting += 1;
							return { ...block, entries, waiting };
						})
						.filter((block) => block.entries.length > 0),
		[blocks, search],
	);
	const isOpen = (block: AgentBlock) =>
		search === "" ? (opened[block.key] ?? !block.other) : (searchOpened[block.key] ?? true);
	const setBlockOpen = (key: string, next: boolean) => {
		if (search === "") setOpened((before) => ({ ...before, [key]: next }));
		else setSearchOpened((before) => ({ ...before, [key]: next }));
	};
	const toggleFold = (focusSearch = false) => {
		setFolded((before) => !before);
		queueMicrotask(() => (focusSearch ? inputRef.current : foldRef.current)?.focus());
	};
	useEffect(() => {
		const dialog = drawerRef.current;
		if (dialog === null) return;
		if (drawerOpen) {
			if (!dialog.open) dialog.showModal();
		} else if (dialog.open) {
			dialog.close();
		}
	}, [drawerOpen]);
	const age = listAt === null ? "" : t("listAgo", Math.max(0, clock - listAt));
	const waiting = useMemo(
		() =>
			blocks
				.flatMap((block) => block.entries.map(({ agent }) => agent))
				.filter((agent) => agent.state === "blocked")
				.toSorted(
					(a, b) => (a.waitingSince ?? Number.POSITIVE_INFINITY) - (b.waitingSince ?? Number.POSITIVE_INFINITY),
				),
		[blocks],
	);
	const oldest = waiting[0];
	const oldestPage = oldest === undefined ? undefined : pageOf(oldest);
	const body = (inDrawer: boolean) => {
		const compact = folded && !inDrawer;
		return (
			<div className={compact ? `${styles.rail} ${styles.compact}` : styles.rail}>
				<div className={styles.railHead}>
					{compact ? null : (
						<>
							<span className={styles.sprig}>
								<Icon name="sprig" />
							</span>
							<b>{t("title")}</b>
						</>
					)}
					{inDrawer ? (
						<button
							aria-label={t("closeConversations")}
							className={look.button}
							onClick={onCloseDrawer}
							type="button"
						>
							<Icon name="close" size="small" />
						</button>
					) : (
						<button
							aria-label={t(compact ? "expandRail" : "foldRail")}
							className={look.button}
							onClick={() => toggleFold(false)}
							ref={foldRef}
							type="button"
						>
							<Icon name="fold" size="small" />
						</button>
					)}
				</div>
				{compact ? (
					<button
						aria-label={t("filterConversations")}
						className={`${styles.railAction} ${styles.plainAction}`}
						onClick={() => toggleFold(true)}
						type="button"
					>
						<Icon name="find" />
					</button>
				) : (
					<label className={styles.filter}>
						<Icon name="find" />
						<input
							aria-label={t("filterConversations")}
							onChange={(event) => {
								const next = event.currentTarget.value;
								setFilter(next);
								if (next.trim() === "") setSearchOpened({});
							}}
							placeholder={t("filterConversations")}
							ref={inputRef}
							type="search"
							value={filter}
						/>
					</label>
				)}
				{oldest === undefined || oldestPage === undefined ? (
					<button
						aria-label={
							listAt === null
								? t("oldestWaiting")
								: `${t("oldestWaiting")}, ${t("waitingPanesCount", waiting.length)}`
						}
						className={`${look.button} ${styles.railAction}`}
						disabled
						title={t("oldestWaiting")}
						type="button"
					>
						<Icon name="clock" />
						{compact ? null : t("oldestWaiting")}
						{listAt === null ? null : (
							<span aria-hidden="true" className={styles.badge}>
								{waiting.length}
							</span>
						)}
					</button>
				) : (
					<a
						aria-label={`${t("oldestWaiting")}, ${t("waitingPanesCount", waiting.length)}`}
						className={`${look.button} ${styles.railAction}`}
						data-hc-oldest-waiting={oldest.address}
						href={linkHref(oldestPage.path)}
						onClick={(event) => {
							if (oldestPage.kind === "chat") onNavigate?.({ kind: "oldest", address: oldest.address }, event);
							if (inDrawer) onCloseDrawer();
						}}
						title={t("oldestWaiting")}
					>
						<Icon name="clock" />
						{compact ? null : t("oldestWaiting")}
						<span aria-hidden="true" className={styles.badge}>
							{waiting.length}
						</span>
					</a>
				)}
				<button
					aria-label={t("refreshList")}
					className={`${styles.railAction} ${styles.plainAction}`}
					disabled={refreshing}
					onClick={onRefresh}
					title={t("refreshList")}
					type="button"
				>
					<Icon name="again" />
					{compact ? null : (
						<>
							{t("refreshList")}
							<span
								className={styles.listAge}
								title={listAt === null ? undefined : new Date(listAt).toISOString()}
							>
								{refreshing ? t("refreshing") : age}
							</span>
						</>
					)}
				</button>
				{compact ? (
					problem === "" ? null : (
						<button
							aria-label={problem}
							className={`${styles.railAction} ${styles.plainAction}`}
							onClick={() => toggleFold(false)}
							title={problem}
							type="button"
						>
							<Icon name="err" />
						</button>
					)
				) : (
					<>
						{problem === "" ? null : (
							<p className={styles.railProblem} role="alert">
								{problem}
								<button className={look.button} onClick={onRefresh} type="button">
									{t("retry")}
								</button>
							</p>
						)}
						<div className={styles.railGroups} data-old={old ? "" : undefined}>
							{listAt !== null && visible.length === 0 ? (
								<p className={styles.empty}>{t(blocks.length > 0 ? "noMatches" : "noActiveAgents")}</p>
							) : null}
							{visible.map((block) => (
								<details
									className={styles.railBlock}
									key={block.key}
									onToggle={(event) => {
										const next = event.currentTarget.open;
										if (next !== isOpen(block)) setBlockOpen(block.key, next);
									}}
									open={isOpen(block)}
								>
									<summary>
										<Icon name={block.machine === null ? "folder" : "term"} />
										<span>{block.machine === null ? block.label : t("remotePrefix", block.machine)}</span>
										<small className={block.waiting > 0 ? styles.waiting : undefined}>
											{block.waiting > 0 ? `${t("waitingShort", block.waiting)} · ` : ""}
											{block.entries.length}
										</small>
									</summary>
									{block.entries.map(({ agent, linked }) => {
										const changed = agent.updatedAt;
										const ago =
											changed === null || changed - clock > 60_000
												? ""
												: t("ago", Math.max(0, clock - changed));
										return (
											<RailRow
												agent={agent}
												ago={ago}
												current={agent.address === open}
												inDrawer={inDrawer}
												key={agent.address}
												linked={linked}
												onCloseDrawer={onCloseDrawer}
												onNavigate={onNavigate}
											/>
										);
									})}
								</details>
							))}
						</div>
					</>
				)}
			</div>
		);
	};
	return (
		<nav aria-label={t("inbox")} className={styles.wrap} data-hc-inbox="" ref={navRef} tabIndex={-1}>
			{body(false)}
			<dialog
				aria-label={t("inbox")}
				className={styles.drawer}
				onCancel={(event) => {
					event.preventDefault();
					onCloseDrawer();
				}}
				onPointerDown={(event) => {
					if (
						event.target === drawerRef.current &&
						event.clientX >= drawerRef.current.getBoundingClientRect().right
					) {
						event.preventDefault();
						onCloseDrawer();
					}
				}}
				ref={drawerRef}
			>
				{drawerOpen ? body(true) : null}
			</dialog>
		</nav>
	);
});

const RailRow = memo(function RailRow({
	agent,
	linked,
	current,
	ago,
	inDrawer,
	onCloseDrawer,
	onNavigate,
}: {
	readonly agent: ListedAgent;
	readonly linked: boolean;
	readonly current: boolean;
	readonly ago: string;
	readonly inDrawer: boolean;
	readonly onCloseDrawer: () => void;
	readonly onNavigate: ((origin: NavOrigin, event: MouseEvent<HTMLAnchorElement>) => void) | undefined;
}) {
	const linkHref = useLinkHref();
	const terminalPath = useTerminalPath();
	const page = useAgentPage()(agent);
	const { t } = useMessages(messages);
	const name = agent.name || agent.title || agent.address;
	const tag = agent.state === "blocked" ? t(`tag.${agent.waitsFor || "question"}`) : t(`tag.${agent.state}`);
	const shortAddress = agent.machine === "" ? agent.address : (agent.address.split("/").at(-1) ?? agent.address);
	const hint = [
		name,
		agent.address,
		agent.role,
		agent.program,
		ago === "" ? "" : `changed ${ago === "now" ? ago : `${ago} ago`}`,
	]
		.filter(Boolean)
		.join(" · ");
	const classes = [
		styles.railPane,
		linked ? styles.linked : "",
		agent.state === "blocked" ? styles.waiting : "",
		current ? styles.current : "",
	]
		.filter(Boolean)
		.join(" ");
	return (
		<div className={classes} data-linked={linked ? "" : undefined} data-state={agent.state}>
			<a
				aria-current={current ? "page" : undefined}
				aria-label={[hint, tag].filter(Boolean).join(" · ")}
				className={styles.railLink}
				data-hc-agent={agent.address}
				data-state={agent.state}
				href={page === undefined ? undefined : linkHref(page.path)}
				onClick={(event) => {
					if (page?.kind === "chat") onNavigate?.({ kind: "rail", address: agent.address }, event);
					if (inDrawer) onCloseDrawer();
				}}
				title={hint}
			>
				<Mark state={agent.state} />
				<span className={styles.railName}>{name}</span>
				<span className={styles.railMeta}>
					{current ? <span>{t("railOpen")}</span> : null}
					{tag === "" ? null : (
						<span className={look.stateTag} data-state={agent.state}>
							{tag}
						</span>
					)}
					{ago === "" ? null : <span>{ago}</span>}
					<span className={styles.address}>{shortAddress}</span>
				</span>
			</a>
			<div className={styles.rowActions}>
				{terminalPath === undefined ? null : (
					<a
						aria-label={t("openTerminal")}
						className={`${look.button} ${styles.actionBtn}`}
						href={linkHref(terminalPath(agent.address))}
						title={t("openTerminal")}
					>
						<Icon name="term" size="small" />
					</a>
				)}
				<CopyButton className={styles.actionBtn} compact label={t("copyAddress")} value={agent.address} />
			</div>
		</div>
	);
});
