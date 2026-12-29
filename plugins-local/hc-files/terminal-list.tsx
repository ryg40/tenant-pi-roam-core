// The terminals of this machine by their folder, or those in one folder, to choose one.

import { ButtonLink, Heading } from "@earendil-works/elanor-react";
import {
	ArrowBackIcon,
	ErrorLine,
	type Held,
	NotAvailable,
	SearchField,
	useHeld,
	useLinkHref,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import styles from "./files-view.module.css";
import { useFollowed } from "./hold.ts";
import { messages } from "./messages.ts";
import { HcTerminals, type Terminals } from "./own.ts";
import { filesPath } from "./route.ts";
import { Empty, Shown } from "./states.tsx";

const EVERY_MS = 10_000;

type Listed = Extract<Terminals, { kind: "terminals" }>;

/** The list; `folder: null`: of every folder. */
export function TerminalList({ folder }: { readonly folder: string | null }) {
	const hold = useHeld(HcTerminals, {}, []);
	if (hold.kind === "unavailable") return <NotAvailable />;
	if (hold.kind === "failed") return <ErrorLine text={hold.error} />;
	return hold.kind === "ready" ? <Listing folder={folder} held={hold.held} /> : null;
}

function Listing({ folder: only, held }: { readonly folder: string | null; readonly held: Held<typeof HcTerminals> }) {
	const { t } = useMessages(messages);
	const linkHref = useLinkHref();
	const [text, setText] = useState("");
	const followed = useFollowed<Listed>(`terminals ${only ?? ""}`, EVERY_MS, (_last, ctx) =>
		held.plain.list({ folder: only }, ctx),
	);
	const words = (only === null ? text : "").toLowerCase().split(/\s+/).filter(Boolean);
	return (
		<div className={styles.scroller} data-tenant-parts="">
			<div className={styles.column} data-tenant-parts="">
				<div className={styles.title} data-tenant-head="">
					{only === null ? null : (
						<div>
							<ButtonLink
								data-hc-files-all=""
								hierarchy="tertiary"
								href={linkHref(filesPath(null))}
								iconStart={<ArrowBackIcon />}
							>
								{t("allTerminals")}
							</ButtonLink>
						</div>
					)}
					<Heading level={1} size={4}>
						{t(only === null ? "terminals" : "terminalsIn")}
					</Heading>
					{only === null ? null : (
						<p className={styles.path} data-hc-files-in="">
							<bdi>{only}</bdi>
						</p>
					)}
				</div>
				<Shown followed={followed}>
					{({ terminals, others }) => (
						<>
							{only === null ? (
								<div className={styles.tools} data-tenant-tools="">
									<SearchField
										autoFocus={false}
										clearLabel={t("clear")}
										data={{ "data-hc-files-find": "" }}
										onChange={setText}
										placeholder={t("find")}
										value={text}
									/>
								</div>
							) : null}
							<div className={styles.panel} data-tenant-card="">
								{terminals.length > 0 ? null : only === null ? (
									<Empty title={t("noTerminals")}>{t("noTerminalsWhat")}</Empty>
								) : (
									<Empty title={t("noneIn")}>{t("noneInWhat")}</Empty>
								)}
								<ul className={styles.rows} data-tenant-list="">
									{terminals
										.filter(({ address, name, title, place, folder }) => {
											const all = `${address} ${name} ${title} ${place} ${folder}`.toLowerCase();
											return words.every((word) => all.includes(word));
										})
										.map(({ address, name, title, place, folder }) => (
											<li key={address}>
												<a
													className={styles.terminal}
													data-hc-files-terminal={address}
													href={linkHref(filesPath(address))}
												>
													<span className={styles.name}>{title || name || address}</span>
													<span className={styles.path}>{folder}</span>
													<span className={styles.facts}>
														{[address, name === address ? "" : name, place].filter(Boolean).join(" · ")}
													</span>
												</a>
											</li>
										))}
								</ul>
								{others === 0 || only !== null ? null : <p className={styles.note}>{t("others", others)}</p>}
							</div>
						</>
					)}
				</Shown>
			</div>
		</div>
	);
}
