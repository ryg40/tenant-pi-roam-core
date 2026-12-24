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
import { type ComponentProps, type ReactNode, useState } from "react";
import styles from "./artifacts-view.module.css";
import { pathTo, useOnline } from "./hold.ts";
import { messages } from "./messages.ts";
import { StoredPages } from "./own.ts";
import { Content } from "./page-view.tsx";
import type { SplitPage } from "./split-page.ts";
import { Empty, NotRead } from "./states.tsx";

/** The stored page `slug` with its line. The line is there in each state: the person can always close it. */
export function SplitPageView({ slug, onBack, onClose }: ComponentProps<typeof SplitPage>) {
	const hold = useHeld(StoredPages, {}, ["list"]);
	const online = useOnline();
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	const [asked, setAsked] = useState(0);
	const list = hold.kind === "ready" ? hold.held.data.list : undefined;
	const page = list?.kind === "read" ? list.pages.find((each) => each.slug === slug) : undefined;
	const title = page === undefined ? t("title") : page.title || t("untitled");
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
				return <Content asked={asked} held={hold.held} key={slug} onAsk={() => setAsked(asked + 1)} slug={slug} />;
			}
		}
	};
	return (
		<article className={styles.split} data-artifacts-split-page={slug}>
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
