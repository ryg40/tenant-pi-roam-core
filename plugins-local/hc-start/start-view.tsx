// The start page: the form, then the terminals in their spaces. A row opens the terminal's own page; its ⋯ has the
// actions.

import { Container, Heading } from "@earendil-works/elanor-react";
import {
	type AppProps,
	NotAvailable,
	RowHeading,
	RowList,
	useLinks,
	useMe,
	useMessages,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { useLayoutEffect, useState } from "react";
import type { LiveBoard } from "./board.ts";
import { type HeldStart, useTerminalPath } from "./hold.ts";
import { Empty, WithBoard } from "./live.tsx";
import { messages } from "./messages.ts";
import type { Space, Terminal } from "./own.ts";
import { StartForm } from "./start-form.tsx";
import styles from "./start-view.module.css";
import { StateWord } from "./state-word.tsx";
import { TerminalSheet } from "./terminal-sheet.tsx";

/** Where a thing that is opened inside this app goes: to its own page. */
const DEFAULTS = { kind: "default" } as const;

/** The page. */
export function StartView({ focus, route }: AppProps<string | null>) {
	const links = useLinks();
	const me = useMe();
	const { t } = useMessages(messages);
	useLayoutEffect(() => {
		if (focus !== null) links.replace(focus, DEFAULTS);
	}, [focus, links]);
	if (focus !== null) return null;
	if (me?.kind === "person" && !me.owner) return <NotAvailable />;
	return (
		<Container className={styles.page} data-hc-start="" data-tenant-page="">
			<WithBoard>
				{(held, board) => (
					<div className={styles.columns} data-tenant-parts="">
						<section className={styles.panel} data-tenant-parts="">
							<div data-tenant-head="">
								<Heading level={1} size={4}>
									{t("title")}
								</Heading>
							</div>
							<div className={styles.form} data-tenant-card="">
								<Heading data-tenant-section="" level={2} size={4}>
									{t("newTerminal")}
								</Heading>
								<StartForm board={board} folder={route.value ?? undefined} held={held} key={route.value} />
							</div>
						</section>
						<section className={styles.list} data-tenant-card="">
							<Heading data-tenant-section="" level={2} size={4}>
								{t("terminals")}
							</Heading>
							<Terminals board={board} held={held} />
						</section>
					</div>
				)}
			</WithBoard>
		</Container>
	);
}

function Terminals({ held, board }: { readonly held: HeldStart; readonly board: LiveBoard }) {
	const { t } = useMessages(messages);
	const [chosen, setChosen] = useState<Pick<Terminal, "address" | "created">>();
	const terminal = board.terminals.find(
		({ address, created }) => address === chosen?.address && created === chosen.created,
	);
	const rows = (terminals: readonly Terminal[], space?: Space) => (
		<RowList data={{ "data-tenant-list": "" }}>
			{terminals.map((one) => (
				<TerminalRow
					key={`${one.address} ${one.created}`}
					onMore={() => setChosen(one)}
					space={space}
					terminal={one}
				/>
			))}
		</RowList>
	);
	const helpers = board.terminals.filter(({ space }) => space === "");
	if (board.terminals.length === 0) return <Empty title={t("none")}>{t("noneWhat")}</Empty>;
	return (
		<>
			{board.spaces.map((space) => {
				const inside = board.terminals.filter((one) => one.space === space.id);
				if (inside.length === 0) return null;
				return (
					<div data-hc-start-group={space.id} key={space.id}>
						<RowHeading>{space.machine === null ? space.name : `${space.name} · ${space.machine}`}</RowHeading>
						{rows(inside, space)}
					</div>
				);
			})}
			{helpers.length === 0 ? null : (
				<div data-hc-start-group="">
					<RowHeading>{t("helpersSpace")}</RowHeading>
					{rows(helpers)}
				</div>
			)}
			{terminal === undefined ? null : (
				<TerminalSheet board={board} held={held} onClose={() => setChosen(undefined)} terminal={terminal} />
			)}
		</>
	);
}

function TerminalRow({
	terminal,
	space,
	onMore,
}: {
	readonly terminal: Terminal;
	readonly space: Space | undefined;
	readonly onMore: () => void;
}) {
	const { t } = useMessages(messages);
	const terminalPath = useTerminalPath();
	const tab = space?.tabs.find(({ id }) => id === terminal.tab);
	const facts = [
		tab === undefined ? "" : t("tab", tab.name),
		terminal.program,
		terminal.address,
		terminal.pinned ? t("pinned") : "",
		terminal.folder,
	];
	return (
		<ValueRow
			data={{ "data-hc-start-terminal": terminal.address }}
			description={facts.filter((fact) => fact !== "").join(" · ")}
			href={terminalPath?.(terminal.address)}
			label={terminal.title}
			more={{
				label: t("more", terminal.title),
				onChoose: onMore,
				data: { "data-hc-start-more": terminal.address },
			}}
			value={<StateWord state={terminal.state} unseen={terminal.unseen} />}
		/>
	);
}
