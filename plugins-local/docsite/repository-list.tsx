// The list of the repositories, the one used last first.

import { Heading } from "@earendil-works/elanor-react";
import { useLinkHref, useMessages } from "@earendil-works/pi-roam/v1/web";
import styles from "./docsite.module.css";
import { type HeldDocs, useFollowed } from "./hold.ts";
import { messages } from "./messages.ts";
import type { RepositoriesRead } from "./own.ts";
import { pathTo } from "./route.ts";
import { Empty, Read, Warning } from "./states.tsx";

/** The wait between two reads of the list. */
const EVERY_MS = 10_000;

/** The repositories of this computer. */
export function RepositoryList({ held }: { readonly held: HeldDocs }) {
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	const followed = useFollowed<RepositoriesRead>("repositories", EVERY_MS, (_last, ctx) =>
		held.plain.repositories({}, ctx),
	);
	return (
		<>
			<header className={styles.head} data-tenant-head="">
				<Heading className={styles.pageTitle} level={1} size={3}>
					{t("title")}
				</Heading>
			</header>
			<Read followed={followed}>
				{({ repositories, unread, wrongOperations }) => (
					<>
						{unread.length === 0 ? null : <Warning>{t("unread", unread.join(", "))}</Warning>}
						{wrongOperations === null ? null : <Warning>{t("wrongOperations", wrongOperations)}</Warning>}
						{repositories.length === 0 ? (
							<Empty title={t("noRepository")}>{t("noRepositoryWhat")}</Empty>
						) : (
							<section className={styles.panel} data-tenant-card="">
								<Heading className={styles.sectionTitle} data-tenant-section="" level={2} size={5}>
									{t("repositories")} <span data-tenant-count="">{repositories.length}</span>
								</Heading>
								<ul className={styles.rows} data-tenant-list="">
									{repositories.map(({ name, folder, documents, used }) => (
										<li key={name}>
											<a
												className={styles.row}
												data-docsite-repository={name}
												href={linkHref(pathTo({ kind: "tree", repository: name }))}
											>
												<span>{name}</span>
												<span className={styles.facts}>
													<span>{t("documents", documents)}</span>
													{used === 0 ? null : <span>{t("used", used)}</span>}
													{folder === name ? null : <bdi>{folder}</bdi>}
												</span>
											</a>
										</li>
									))}
								</ul>
							</section>
						)}
					</>
				)}
			</Read>
		</>
	);
}
