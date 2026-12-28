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
import { pathTo, useOnline } from "./hold.ts";
import light from "./light-page.module.css";
import { messages } from "./messages.ts";
import { type StoredPage, StoredPages } from "./own.ts";
import { Content, type HeldPages, ReplacedLine, useClearReturnFocus, usePageViewer } from "./page-view.tsx";
import type { SplitPage } from "./split-page.ts";
import { Empty, NotRead } from "./states.tsx";

/** The stored page `slug` with its line. The line is there in each state: the person can always close it. */
export function SplitPageView({ slug, onBack, onClose }: ComponentProps<typeof SplitPage>) {
	const hold = useHeld(StoredPages, {}, ["list"]);
	const online = useOnline();
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	useClearReturnFocus(slug, true);
	const [shownPage, setShownPage] = useState<StoredPage>();
	const page =
		online && hold.kind === "ready" && hold.held.data.list.kind === "read"
			? hold.held.data.list.pages.find((each) => each.slug === slug)
			: undefined;
	const displayed = page !== undefined && shownPage?.slug === slug ? shownPage : page;
	const title = displayed === undefined ? t("title") : displayed.title || t("untitled");
	const content = (): ReactNode => {
		switch (hold.kind) {
			case "loading":
				return null;
			case "unavailable":
				return <NotAvailable />;
			case "failed":
				return <ErrorLine text={hold.error} />;
			case "ready": {
				if (!online) return <Empty title={t("pageOffline")} />;
				const { list } = hold.held.data;
				if (list.kind !== "read") return <NotRead held={hold.held} list={list} />;
				if (page === undefined) return <NotAvailable />;
				return <SplitContent held={hold.held} key={slug} onShown={setShownPage} page={page} />;
			}
		}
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
	page,
	onShown,
}: {
	readonly held: HeldPages;
	readonly page: StoredPage;
	readonly onShown: (page: StoredPage | undefined) => void;
}) {
	const { shownPage, shown, error, busy, replaced, reload, showNewVersion, runScripts } = usePageViewer(held, page);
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
