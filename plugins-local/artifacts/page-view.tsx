// One stored page: its facts, archive and restore, and its content. HTML shows at once in a sandboxed frame of the page
// route, and its scripts run only after a click. Markdown shows as Elanor draws text from anyone: raw HTML in it stays text.

import { Markdown } from "@earendil-works/elanor-markdown/react";
import { Button, ButtonLink, Chip, Heading, IconButton } from "@earendil-works/elanor-react";
import {
	ArrowBackIcon,
	ErrorLine,
	type Held,
	NotAvailable,
	RefreshIcon,
	useAction,
	useLinkHref,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import styles from "./artifacts-view.module.css";
import { pathTo } from "./hold.ts";
import { messages } from "./messages.ts";
import type { Opened, Scripts, StoredPage, StoredPages } from "./own.ts";
import { PageFacts } from "./page-list.tsx";
import { SplitLink } from "./split-link.tsx";
import { Empty } from "./states.tsx";

type HeldPages = Held<typeof StoredPages, readonly ["list"]>;

/** Page `slug` of `pages`. */
export function PageView({
	held,
	pages,
	slug,
}: {
	readonly held: HeldPages;
	readonly pages: readonly StoredPage[];
	readonly slug: string;
}) {
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	const [asked, setAsked] = useState(0);
	const page = pages.find((each) => each.slug === slug);
	return (
		<article className={styles.view}>
			<header className={styles.viewHead}>
				<ButtonLink
					data-artifacts-back=""
					hierarchy="tertiary"
					href={linkHref(pathTo({ kind: "pages" }))}
					iconStart={<ArrowBackIcon />}
				>
					{t("back")}
				</ButtonLink>
				{page === undefined ? null : (
					<div className={styles.viewActions}>
						<SplitLink slug={slug} title={page.title || t("untitled")} />
						<IconButton
							aria-label={t("reload")}
							data-artifacts-reload=""
							hierarchy="tertiary"
							onClick={() => setAsked(asked + 1)}
						>
							<RefreshIcon />
						</IconButton>
						<ArchiveButton held={held} page={page} />
					</div>
				)}
			</header>
			{page === undefined ? (
				<NotAvailable />
			) : (
				<>
					<div className={styles.pageMeta}>
						<Heading className={styles.pageTitle} level={1} size={4}>
							{page.title || t("untitled")}{" "}
							{page.archived ? (
								<Chip.Root className={styles.archivedMark} data-artifacts-is-archived="" density="compact">
									<Chip.Label>{t("archived")}</Chip.Label>
								</Chip.Root>
							) : null}
						</Heading>
						<PageFacts page={page} />
					</div>
					<Content asked={asked} held={held} key={slug} onAsk={() => setAsked(asked + 1)} slug={slug} />
				</>
			)}
		</article>
	);
}

/** Archive or restore; the page's state changes only when the store confirmed it. */
function ArchiveButton({ held, page }: { readonly held: HeldPages; readonly page: StoredPage }) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	return (
		<>
			<ErrorLine text={action.error} />
			<Button
				data-artifacts-archive={page.archived ? "restore" : "archive"}
				disabled={action.pending}
				hierarchy="secondary"
				onClick={() =>
					action.run((ctx) => held.plain.setArchived({ slug: page.slug, archived: !page.archived }, ctx))
				}
			>
				{t(page.archived ? "restore" : "archive")}
			</Button>
		</>
	);
}

/** What asking for the content answered, and which ask it was. */
type Answer = {
	readonly to: object;
	readonly opened: Opened | { readonly kind: "failed"; readonly error: string };
};

/** The content of a page, for a column that gives it its height. `asked`: it is asked for again with each new one. */
export function Content({
	held,
	slug,
	asked,
	onAsk,
}: {
	readonly held: HeldPages;
	readonly slug: string;
	readonly asked: number;
	readonly onAsk: () => void;
}) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	// Only for this showing of the page: the next one starts without scripts.
	const [scripts, setScripts] = useState<Scripts>("off");
	const open = useEffectEvent(() => action.overlap((ctx) => held.plain.open({ slug, scripts }, ctx)));
	const [answer, setAnswer] = useState<Answer>();
	// biome-ignore lint/correctness/useExhaustiveDependencies: each new `asked` is a new ask.
	const ask = useMemo(() => ({ scripts }), [asked, scripts]);
	useEffect(() => {
		let current = true;
		void open().then((result) => {
			if (current) setAnswer({ to: ask, opened: result.kind === "done" ? result.value : result });
		});
		return () => {
			current = false;
		};
	}, [ask]);
	const opened = answer?.to === ask ? answer.opened : undefined;
	switch (opened?.kind) {
		case undefined:
			return <Empty title={t("opening")} />;
		case "failed":
			return (
				<Empty
					action={
						<Button data-artifacts-retry="" onClick={onAsk}>
							{t("retry")}
						</Button>
					}
					title={t("notOpened")}
				>
					{opened.error}
				</Empty>
			);
		case "markdown":
			return (
				<div className={styles.markdown} data-artifacts-markdown="">
					<Markdown text={opened.text} />
				</div>
			);
		case "html":
			return (
				<>
					{scripts === "off" ? (
						<div className={styles.scripts}>
							<span>{t("scriptsOff")}</span>
							<Button data-artifacts-scripts="" hierarchy="secondary" onClick={() => setScripts("on")}>
								{t("runScripts")}
							</Button>
						</div>
					) : null}
					<Frame key={opened.url} onAsk={onAsk} scripts={scripts} url={opened.url} />
				</>
			);
	}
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
