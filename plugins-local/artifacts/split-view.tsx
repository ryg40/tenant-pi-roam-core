// One stored page beside the coordinator, as a small browser window: a line with its title and buttons, and below it the
// page as `page-view.tsx` shows it. The window of `tenant.hc-window` draws it (`split-page.ts`).

import { ButtonLink, IconButton } from "@earendil-works/elanor-react";
import {
	ArrowBackIcon,
	CloseIcon,
	ErrorLine,
	NotAvailable,
	OpenInNewIcon,
	useHeld,
	useLinkHref,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { type ComponentProps, type ReactNode, useLayoutEffect, useState } from "react";
import styles from "./artifacts-view.module.css";
import { onServr, pathTo, useOnline } from "./hold.ts";
import light from "./light-page.module.css";
import { messages } from "./messages.ts";
import { ENTRY_SLUG_MAX, type StoredPage, StoredPageEntry, StoredPages } from "./own.ts";
import { Content, type HeldPages, ReplacedLine, useClearReturnFocus, usePageViewer } from "./page-view.tsx";
import { PopOutLink } from "./pop-out.tsx";
import type { SplitPage } from "./split-page.ts";
import { Empty, NotRead, Stale } from "./states.tsx";

const NO_STATE = [] as const;
const ENTRY = ["entry"] as const;

/** The stored page `slug` with its line. Holds only its single entry instead of the whole store. */
export function SplitPageView({ slug, onBack, onClose }: ComponentProps<typeof SplitPage>) {
	const validSlug = slug.length <= ENTRY_SLUG_MAX;
	const hold = useHeld(StoredPages, {}, NO_STATE);
	const entryHold = useHeld(StoredPageEntry, validSlug ? { slug } : undefined, ENTRY);
	const online = useOnline();
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	useClearReturnFocus(slug, true);
	const [shownPage, setShownPage] = useState<StoredPage>();
	const entry = entryHold.kind === "ready" ? entryHold.held.data.entry : undefined;
	const page = online && entry?.kind === "read" ? (entry.page ?? undefined) : undefined;
	const displayed = page !== undefined && shownPage?.slug === slug ? shownPage : page;
	const title = displayed === undefined ? t("title") : displayed.title || t("untitled");
	const content = (): ReactNode => {
		if (hold.kind === "unavailable" || entryHold.kind === "unavailable") return <NotAvailable />;
		if (hold.kind === "failed") return <ErrorLine text={hold.error} />;
		if (entryHold.kind === "failed") return <ErrorLine text={entryHold.error} />;
		if (hold.kind !== "ready") return null;
		if (!validSlug) return <NotAvailable />;
		if (entryHold.kind !== "ready") return null;
		if (!online) return <Empty title={t("pageOffline")} />;
		const { entry: current } = entryHold.held.data;
		if (current.kind !== "read") return <NotRead list={current} target={{ kind: "pages", held: hold.held }} />;
		const stale =
			current.failure === null ? null : (
				<Stale
					failure={current.failure}
					target={{ kind: "pages", held: hold.held }}
					what={t(current.page === null ? "stalePageMissing" : "stalePage")}
				/>
			);
		if (current.page === null) return stale ?? <NotAvailable />;
		return (
			<>
				{stale}
				<SplitContent held={hold.held} key={slug} nth={current.nth} onShown={setShownPage} page={current.page} />
			</>
		);
	};
	return (
		<article className={`${light.light} ${styles.split}`} data-artifacts-split-page={slug} data-servr-page="">
			<header className={styles.splitHead}>
				<IconButton
					aria-label={t("backToList")}
					data-artifacts-back=""
					density="compact"
					hierarchy="tertiary"
					onClick={onBack}
					title={t("backToList")}
				>
					<ArrowBackIcon />
				</IconButton>
				<h2 className={styles.splitTitle} title={title}>
					{title}
				</h2>
				<PopOutLink path={onServr({ kind: "page", slug })} />
				<ButtonLink
					aria-label={t("newTab")}
					data-artifacts-new-tab=""
					density="compact"
					hierarchy="tertiary"
					href={linkHref(pathTo({ kind: "page", slug }))}
					iconStart={<OpenInNewIcon />}
					rel="noopener"
					target="_blank"
					title={t("newTab")}
				/>
				<IconButton
					aria-label={t("closeSplit")}
					data-artifacts-close=""
					density="compact"
					hierarchy="tertiary"
					onClick={onClose}
					title={t("closeSplit")}
				>
					<CloseIcon />
				</IconButton>
			</header>
			<div className={styles.splitPage}>{content()}</div>
		</article>
	);
}

/** Mounted only while online with a ready hold and read list holding `page`, so any gap opens a fresh frame URL. */
function SplitContent({
	held,
	nth,
	page,
	onShown,
}: {
	readonly held: HeldPages;
	readonly nth: number;
	readonly page: StoredPage;
	readonly onShown: (page: StoredPage | undefined) => void;
}) {
	const { shownPage, shown, error, busy, replaced, reload, showNewVersion, runScripts } = usePageViewer(
		held,
		page,
		nth,
	);
	useLayoutEffect(() => {
		onShown(shownPage);
		return () => onShown(undefined);
	}, [onShown, shownPage]);
	return (
		<>
			{replaced ? <ReplacedLine disabled={busy} onShowNew={showNewVersion} /> : null}
			<Content
				busy={busy}
				error={error}
				onAsk={reload}
				onRunScripts={runScripts}
				replaced={replaced}
				shown={shown}
			/>
		</>
	);
}
