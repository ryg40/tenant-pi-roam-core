// One stored page: its facts, archive and restore, and its content. HTML shows at once in a sandboxed frame of the page
// route, and its scripts run only after a click. Markdown shows as Elanor draws text from anyone: raw HTML in it stays text.

import { Markdown } from "@earendil-works/elanor-markdown/react";
import { Button, ButtonLink, Chip, Heading, IconButton } from "@earendil-works/elanor-react";
import { isChordError } from "@earendil-works/pi-roam/v1";
import {
	ArrowBackIcon,
	ErrorLine,
	type Held,
	NotAvailable,
	RefreshIcon,
	useAction,
	useLinkHref,
	useMessages,
	usePageSlot,
} from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from "react";
import styles from "./artifacts-view.module.css";
import { pathTo, ReturnFocus, useShows } from "./hold.ts";
import { messages } from "./messages.ts";
import type { Failure, Opened, Scripts, StoredPage, StoredPages } from "./own.ts";
import { SplitLink } from "./split-link.tsx";
import { Empty, Stale } from "./states.tsx";

export type HeldPages = Held<typeof StoredPages, readonly []>;

/** How long Archive/Restore stays guarded after a press or fast reply (matches servr's `REPEAT_MS`). */
const REPEAT_MS = 500;

type ShownContent = { readonly page: StoredPage; readonly scripts: Scripts; readonly opened: Opened };

/** Active viewer mounts by token -> slug, so leaving a viewer for anything other than the list clears `ReturnFocus`. */
const activeViewers = new Map<symbol, string>();

/**
 * Clears `ReturnFocus` when a viewer leaves without handing back to the list (rail navigation, closing a panel).
 * A microtask defers the clear past same-commit transitions so `ServrList` consumes the target first on Back.
 */
export function useClearReturnFocus(slug: string, active: boolean): void {
	const [, setReturnFocus] = usePageSlot(ReturnFocus);
	const seen = useRef(false);
	useEffect(() => {
		const clear = () => setReturnFocus((cur) => (cur?.kind === "page" && cur.slug === slug ? null : cur));
		const id = Symbol();
		if (active) {
			activeViewers.set(id, slug);
			seen.current = true;
		} else if (seen.current) {
			seen.current = false;
			clear();
		}
		return () => {
			activeViewers.delete(id);
			queueMicrotask(() => {
				if (![...activeViewers.values()].includes(slug)) clear();
			});
		};
	}, [slug, active, setReturnFocus]);
}

/**
 * Loads and holds the displayed version of `page` for both `PageView` and `SplitPageView`. Keeps the currently shown
 * text until replacement content arrives, auto-refreshes once if an initial open is refused as `changed`, and lets
 * "Open again" refresh first and open the newest version with scripts off. Callers mount this only while online with a
 * read list holding `page`, so any reconnect or omission starts fresh and never reuses a consumed frame URL.
 */
export function usePageViewer(held: HeldPages, page: StoredPage, nth: number) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const { slug } = page;
	const [loaded, setLoaded] = useState<ShownContent>();
	const [error, setError] = useState<string>();
	const [wantNth, setWantNth] = useState<number>();
	const req = useRef(0);
	const started = useRef<string>(undefined);

	const refresh = useEffectEvent(() => {
		const mine = ++req.current;
		setError(undefined);
		void action
			.overlap((ctx) => held.plain.refresh(ctx))
			.then((res) => {
				if (mine !== req.current) return;
				if (res.kind === "failed") setError(res.error);
				else if (!res.value.ok) {
					const { failure } = res.value;
					setError(failure ? t("failure", failure.why, failure.detail) : t("notOpened"));
				} else setWantNth(res.value.nth);
			});
	});

	const openVersion = useEffectEvent((target: StoredPage, scripts: Scripts, retryChanged: boolean) => {
		const mine = ++req.current;
		setError(undefined);
		void action
			.overlap(async (ctx) => {
				try {
					return {
						kind: "done" as const,
						opened: await held.plain.open({ slug, version: target.version, scripts }, ctx),
					};
				} catch (failure) {
					if (isChordError(failure) && failure.code === "invalid" && failure.message === "artifacts: changed")
						return { kind: "changed" as const };
					throw failure;
				}
			})
			.then((res) => {
				if (mine !== req.current) return;
				if (res.kind === "failed") setError(res.error);
				else if (res.value.kind === "done") setLoaded({ page: target, scripts, opened: res.value.opened });
				else if (retryChanged) refresh();
				else setError(t("failure", "changed", ""));
			});
	});

	useEffect(
		() => () => {
			req.current++;
			started.current = undefined;
		},
		[],
	);
	useEffect(() => {
		if (started.current === slug) return;
		started.current = slug;
		openVersion(page, "off", true);
	}, [page, slug]);
	useEffect(() => {
		if (wantNth === undefined || nth < wantNth) return;
		setWantNth(undefined);
		openVersion(page, "off", false);
	}, [wantNth, nth, page]);

	const shown = loaded?.page.slug === slug ? loaded : undefined;
	const replaced = shown !== undefined && shown.page.version !== page.version;
	const shownPage = replaced ? shown.page : page;
	return {
		shownPage,
		shown,
		error,
		busy: action.pending || wantNth !== undefined,
		replaced,
		reload: refresh,
		showNewVersion: () => openVersion(page, "off", true),
		runScripts: () => {
			if (shown !== undefined && !replaced) openVersion(shown.page, "on", false);
		},
	};
}

/** One quiet line shown above the content when the list brought a newer version of this page. */
export function ReplacedLine({ onShowNew, disabled }: { readonly onShowNew: () => void; readonly disabled: boolean }) {
	const { t } = useMessages(messages);
	return (
		<output className={styles.replaced} data-artifacts-replaced="">
			<span>{t("replaced")}</span>
			<Button
				data-artifacts-show-new=""
				density="compact"
				disabled={disabled}
				hierarchy="secondary"
				onClick={onShowNew}
			>
				{t("showNewVersion")}
			</Button>
		</output>
	);
}

/** Back link for `slug`: honours `ReturnFocus` when present, else falls back to `archived`. */
function BackLink({ slug, archived }: { readonly slug: string; readonly archived: boolean }) {
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	const [returnFocus] = usePageSlot(ReturnFocus);
	const fromArchive = returnFocus?.kind === "page" && returnFocus.slug === slug ? returnFocus.archived : archived;
	const backTo = fromArchive ? ({ kind: "archive" } as const) : ({ kind: "pages" } as const);
	return (
		<ButtonLink
			data-artifacts-back=""
			hierarchy="tertiary"
			href={linkHref(pathTo(backTo))}
			iconStart={<ArrowBackIcon />}
		>
			{t("back")}
		</ButtonLink>
	);
}

/** Page `slug` from its held single-page entry. Mounts the viewer only while `page` exists, so reappearing opens anew. */
export function PageView({
	held,
	slug,
	nth,
	page,
	failure = null,
}: {
	readonly held: HeldPages;
	readonly slug: string;
	readonly nth: number;
	readonly page: StoredPage | null;
	readonly failure?: Failure | null;
}) {
	useClearReturnFocus(slug, useShows());
	const { t } = useMessages(messages);
	const stale =
		failure === null ? null : (
			<Stale
				failure={failure}
				target={{ kind: "pages", held }}
				what={t(page === null ? "stalePageMissing" : "stalePage")}
			/>
		);
	if (page === null) {
		return (
			<article className={styles.view} data-tenant-parts="">
				<header className={styles.viewHead} data-tenant-head="">
					<BackLink archived={false} slug={slug} />
				</header>
				{stale ?? <NotAvailable />}
			</article>
		);
	}
	return <PresentPage held={held} key={slug} nth={nth} page={page} stale={stale} />;
}

/** Mounted only while `page` is in the read list, so leaving and returning drops any consumed frame URL. */
function PresentPage({
	held,
	nth,
	page,
	stale,
}: {
	readonly held: HeldPages;
	readonly nth: number;
	readonly page: StoredPage;
	readonly stale: ReactNode;
}) {
	const { t } = useMessages(messages);
	const { slug } = page;
	const { shownPage, shown, error, busy, replaced, reload, showNewVersion, runScripts } = usePageViewer(
		held,
		page,
		nth,
	);
	return (
		<article className={styles.view} data-tenant-parts="">
			<div className={styles.viewTop} data-tenant-head="">
				<header className={styles.viewHead}>
					<BackLink archived={shownPage.archived} slug={slug} />
					<div className={styles.viewActions}>
						<SplitLink slug={slug} title={shownPage.title || t("untitled")} />
						<IconButton
							aria-label={t("reload")}
							data-artifacts-reload=""
							disabled={busy}
							hierarchy="tertiary"
							onClick={reload}
						>
							<RefreshIcon />
						</IconButton>
						<ArchiveButton
							disabled={replaced}
							held={held}
							key={`${slug}\0${shownPage.version}`}
							page={shownPage}
						/>
					</div>
				</header>
				{stale}
				<div className={styles.pageMeta}>
					<Heading className={styles.pageTitle} level={1} size={4}>
						{shownPage.title || t("untitled")}{" "}
						{shownPage.archived ? (
							<Chip.Root className={styles.archivedMark} data-artifacts-is-archived="" density="compact">
								<Chip.Label>{t("archived")}</Chip.Label>
							</Chip.Root>
						) : null}
					</Heading>
					<PageFacts page={shownPage} />
				</div>
			</div>
			{replaced ? <ReplacedLine disabled={busy} onShowNew={showNewVersion} /> : null}
			<Content
				busy={busy}
				error={error}
				onAsk={reload}
				onRunScripts={runScripts}
				replaced={replaced}
				shown={shown}
			/>
		</article>
	);
}

/** Archive or restore; guarded by servr's 500 ms repeat guard so a quick second press never reverses a fast reply. */
function ArchiveButton({
	held,
	page,
	disabled,
}: {
	readonly held: HeldPages;
	readonly page: StoredPage;
	readonly disabled: boolean;
}) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const { slug, version, moveId, archived } = page;
	const [refused, setRefused] = useState<string>();
	const [guarded, setGuarded] = useState(false);
	const guardUntil = useRef(0);
	const guardTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
	useEffect(() => () => clearTimeout(guardTimer.current), []);
	const armGuard = () => {
		clearTimeout(guardTimer.current);
		guardUntil.current = Date.now() + REPEAT_MS;
		setGuarded(true);
		guardTimer.current = setTimeout(() => setGuarded(false), REPEAT_MS);
	};
	const change = async () => {
		if (disabled || Date.now() < guardUntil.current) return;
		armGuard();
		const actionKind = archived ? "restore" : "archive";
		const result = await action.run((ctx) =>
			held.plain.changes({ action: actionKind, items: [{ slug, version, moveId }] }, ctx),
		);
		if (result.kind !== "done") return;
		const [outcome] = result.value.outcomes;
		if (outcome?.kind === "done") armGuard();
		setRefused(outcome?.kind === "refused" ? t("notChanged", outcome.code) : undefined);
	};
	return (
		<>
			<ErrorLine text={action.error ?? refused} />
			<Button
				data-artifacts-archive={archived ? "restore" : "archive"}
				disabled={disabled || action.pending || guarded}
				hierarchy="secondary"
				onClick={change}
			>
				{t(archived ? "restore" : "archive")}
			</Button>
		</>
	);
}

/** The repo, the date and the expiry of a page. */
function PageFacts({ page: { repo, created, expires } }: { readonly page: StoredPage }) {
	const { t } = useMessages(messages);
	const until = expires === undefined ? Number.NaN : Date.parse(expires);
	return (
		<span className={styles.facts}>
			{repo === "" ? null : <span>{repo}</span>}
			<time dateTime={created}>{t("created", Date.parse(created))}</time>
			<span>{Number.isNaN(until) ? t("stays") : t("expires", until)}</span>
		</span>
	);
}

/** The content of a page, for a column that gives it its height. Never clears shown content while loading anew. */
export function Content({
	shown,
	error,
	busy,
	replaced,
	onAsk,
	onRunScripts,
}: {
	readonly shown: ShownContent | undefined;
	readonly error: string | undefined;
	readonly busy: boolean;
	readonly replaced: boolean;
	readonly onAsk: () => void;
	readonly onRunScripts: () => void;
}) {
	const { t } = useMessages(messages);
	if (shown === undefined) {
		if (error === undefined) return <Empty title={t("opening")} />;
		return (
			<Empty
				action={
					<Button data-artifacts-retry="" disabled={busy} onClick={onAsk}>
						{t("retry")}
					</Button>
				}
				title={t("notOpened")}
			>
				{error}
			</Empty>
		);
	}
	return (
		<>
			<ErrorLine text={error} />
			{shown.opened.kind === "markdown" ? (
				<div className={styles.markdown} data-artifacts-markdown="">
					<Markdown text={shown.opened.text} />
				</div>
			) : (
				<>
					{shown.scripts === "off" ? (
						<div className={styles.scripts}>
							<span>{t("scriptsOff")}</span>
							<Button
								data-artifacts-scripts=""
								disabled={replaced || busy}
								hierarchy="secondary"
								onClick={onRunScripts}
							>
								{t("runScripts")}
							</Button>
						</div>
					) : null}
					<Frame key={shown.opened.url} onAsk={onAsk} scripts={shown.scripts} url={shown.opened.url} />
				</>
			)}
		</>
	);
}

/**
 * The sandboxed frame at `url`, which is good for one load. A second load is a page that left itself or a moved frame,
 * and neither has content: only the owner asks again, as a page that always leaves would else be read without end.
 */
function Frame({
	url,
	scripts,
	onAsk,
}: {
	readonly url: string;
	readonly scripts: Scripts;
	readonly onAsk: () => void;
}) {
	const { t } = useMessages(messages);
	const loaded = useRef(false);
	const [left, setLeft] = useState(false);
	if (left)
		return (
			<Empty
				action={
					<Button data-artifacts-retry="" onClick={onAsk}>
						{t("reload")}
					</Button>
				}
				title={t("left")}
			/>
		);
	return (
		<iframe
			className={styles.frame}
			data-artifacts-frame=""
			onLoad={() => {
				if (loaded.current) setLeft(true);
				loaded.current = true;
			}}
			referrerPolicy="no-referrer"
			// The route's policy sandboxes it too; the attribute keeps it so should a proxy drop the header.
			sandbox={scripts === "on" ? "allow-scripts" : "allow-popups allow-popups-to-escape-sandbox"}
			src={url}
			title={t("frame")}
		/>
	);
}
