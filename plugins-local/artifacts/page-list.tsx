// The list of the stored pages, with a search by title and repo; the archived ones are behind a switch.

import { Chip, Switch } from "@earendil-works/elanor-react";
import { SearchField, useLinkHref, useMessages, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";
import styles from "./artifacts-view.module.css";
import { Looking, pathTo, useSplit, useUnopenedSlugs } from "./hold.ts";
import { messages } from "./messages.ts";
import type { StoredPage } from "./own.ts";
import { SplitLink } from "./split-link.tsx";
import { Empty } from "./states.tsx";

/** The list. */
export function PageList({ pages, meta }: { readonly pages: readonly StoredPage[]; readonly meta?: ReactNode }) {
	const [looking, setLooking] = usePageSlot(Looking);
	const slugs = useUnopenedSlugs();
	const { t } = useMessages(messages);
	const words = looking.text.toLowerCase().split(/\s+/).filter(Boolean);
	const found = pages.filter(({ title, repo }) => {
		const text = `${title} ${repo ?? ""}`.toLowerCase();
		return words.every((word) => text.includes(word));
	});
	const shown = looking.archived ? found : found.filter(({ archived }) => !archived);
	const hidden = found.length - shown.length;
	return (
		<>
			<div className={styles.tools}>
				<div className={styles.search}>
					<SearchField
						autoFocus={false}
						clearLabel={t("clear")}
						data={{ "data-artifacts-search": "" }}
						onChange={(text) => setLooking({ ...looking, text })}
						placeholder={t("search")}
						value={looking.text}
					/>
				</div>
				{/* biome-ignore lint/a11y/noLabelWithoutControl: the switch in it is the control. */}
				<label className={styles.switch}>
					<Switch.Root
						checked={looking.archived}
						data-artifacts-archived=""
						onCheckedChange={(archived) => setLooking({ ...looking, archived })}
					>
						<Switch.Thumb />
					</Switch.Root>
					{t("showArchived")}
				</label>
			</div>
			{meta}
			{shown.length > 0 ? (
				<ul className={styles.rows}>
					{shown.map((page) => (
						<PageRow fresh={slugs?.includes(page.slug) === true} key={page.slug} page={page} />
					))}
				</ul>
			) : (
				<Empty title={t(pages.length === 0 ? "none" : "noneFound")}>
					{hidden === 0 ? undefined : t("archivedToo", hidden)}
				</Empty>
			)}
		</>
	);
}

function PageRow({ page, fresh }: { readonly page: StoredPage; readonly fresh: boolean }) {
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	const { onClick } = useSplit(page.slug);
	return (
		<li className={styles.item}>
			<a
				className={styles.row}
				data-artifacts-page={page.slug}
				href={linkHref(pathTo({ kind: "page", slug: page.slug }))}
				onClick={onClick}
			>
				<span className={page.archived ? `${styles.title} ${styles.titleArchived}` : styles.title}>
					<span className={styles.titleText}>{page.title || t("untitled")}</span>
					{fresh ? (
						<Chip.Root
							className={styles.fresh}
							data-artifacts-new=""
							density="compact"
							semantic="warning"
							variant="soft"
						>
							<Chip.Label>{t("new")}</Chip.Label>
						</Chip.Root>
					) : null}
					{page.archived ? (
						<Chip.Root className={styles.archivedMark} density="compact">
							<Chip.Label>{t("archived")}</Chip.Label>
						</Chip.Root>
					) : null}
				</span>
				<PageFacts page={page} />
			</a>
			<SplitLink slug={page.slug} title={page.title || t("untitled")} />
		</li>
	);
}

/** The repo, the date and the expiry of a page. */
export function PageFacts({ page }: { readonly page: StoredPage }) {
	const { t } = useMessages(messages);
	return (
		<span className={styles.facts}>
			{page.repo === null ? null : <span>{page.repo}</span>}
			<time dateTime={new Date(page.created).toISOString()}>{t("created", page.created)}</time>
			<span>{page.expires === null ? t("stays") : t("expires", page.expires)}</span>
		</span>
	);
}
