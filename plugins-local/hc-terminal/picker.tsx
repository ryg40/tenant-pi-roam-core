// The picker: the live terminals of hc, each a link to its page. Read again while it shows.

import { ButtonLink, Container, EmptyState, Heading, Text } from "@earendil-works/elanor-react";
import { type PlainAccess, useAction, useLinkHref, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useEffect, useState } from "react";
import { terminalPath, useOnline, useShown } from "./hold.ts";
import { messages } from "./messages.ts";
import type { HcTerminals, Listed } from "./own.ts";
import styles from "./terminal-page.module.css";

/** How often the list is read. */
const READ_MS = 3_000;

/** The picker. */
export function Picker({ terminals }: { readonly terminals: PlainAccess<typeof HcTerminals> }) {
	const { t } = useMessages(messages);
	const { overlap, error } = useAction(terminals);
	const online = useOnline();
	const shown = useShown();
	const [listed, setListed] = useState<Listed>();
	useEffect(() => {
		if (!online || !shown) return;
		let timer: ReturnType<typeof setTimeout> | undefined;
		let over = false;
		const read = async () => {
			const answer = await overlap((ctx) => terminals.list({}, ctx));
			if (over) return;
			// A failed read leaves nothing old standing: `error` says why.
			setListed(answer.kind === "done" ? answer.value : undefined);
			timer = setTimeout(read, READ_MS);
		};
		void read();
		return () => {
			over = true;
			clearTimeout(timer);
			setListed(undefined);
		};
	}, [terminals, overlap, online, shown]);
	if (!online) return <Empty title={t("pageLost")} />;
	if (listed === undefined) return <Empty title={error ?? t("reading")} />;
	if (listed.kind === "lost") return <Empty title={t("noLink")}>{t(listed.why)}</Empty>;
	if (listed.terminals.length === 0) return <Empty title={t("none")}>{t("noneWhat")}</Empty>;
	return (
		<div className={styles.picker}>
			<Container className={styles.pickerColumn} data-tenant-page="">
				<header data-tenant-head="">
					<Heading level={1} size={3}>
						{t("pick")}
					</Heading>
				</header>
				<div data-tenant-card="">
					<ul className={styles.rows} data-tenant-list="">
						{listed.terminals.map((row) => (
							<Row key={row.address} {...row} />
						))}
					</ul>
				</div>
			</Container>
		</div>
	);
}

function Row({ address, title, program, folder }: Extract<Listed, { readonly kind: "live" }>["terminals"][number]) {
	const linkHref = useLinkHref();
	return (
		<li className={styles.row} data-hc-terminal-row={address}>
			<ButtonLink hierarchy="tertiary" href={linkHref(terminalPath(address))}>
				{address}
			</ButtonLink>
			<div className={styles.words}>
				<Text data-tenant-title="">{title || program}</Text>
				<span className={styles.folder}>{title === "" ? folder : `${program} · ${folder}`}</span>
			</div>
		</li>
	);
}

function Empty({ title, children }: { readonly title: string; readonly children?: ReactNode }) {
	return (
		<EmptyState.Root data-hc-terminals-empty="" data-tenant-empty="">
			<EmptyState.Body>
				<EmptyState.Copy>
					<EmptyState.Title level={1}>{title}</EmptyState.Title>
					{children === undefined ? null : <EmptyState.Description>{children}</EmptyState.Description>}
				</EmptyState.Copy>
			</EmptyState.Body>
		</EmptyState.Root>
	);
}
