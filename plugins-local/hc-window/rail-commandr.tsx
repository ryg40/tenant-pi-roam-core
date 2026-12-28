// Commandr at the top of the rail, above the machines: its space, also when that is on another machine or its machine is
// folded, or a row that says that there is none. It has no handle and is in no machine's list, so nothing is dropped on it.

import { homePath, useLinkHref, useMessages, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { memo } from "react";
import type { Keyboard } from "./keyboard.ts";
import { messages } from "./messages.ts";
import type { Machine, Space, SpaceGit, Terminal } from "./own.ts";
import { useStartPage } from "./pages.ts";
import styles from "./rail-commandr.module.css";
import { CommandrTile, SpaceShown } from "./rail-space.tsx";
import { EMPTY_SET, EMPTY_TERMINALS } from "./stable-live.ts";
import { LastChoice, NEW_SPACE } from "./start-dialog.ts";

/** The spaces of Commandr, each with the name of its machine, or the row without one. */
export const CommandrRows = memo(function CommandrRows({
	spaces,
	machines,
	terminalsBySpace,
	gitOf,
	opened,
	chosenSpaceId,
	activeAddress,
	closed,
	now,
	current,
	railReady,
	inPanel,
	onUse,
	onSpace,
	onFoldSpace,
}: {
	readonly spaces: readonly Space[];
	readonly machines: readonly Machine[];
	readonly terminalsBySpace: ReadonlyMap<string, readonly Terminal[]>;
	readonly gitOf: ReadonlyMap<string, SpaceGit>;
	readonly opened: ReadonlySet<string>;
	readonly chosenSpaceId: string | undefined;
	readonly activeAddress: string;
	readonly closed: ReadonlySet<string>;
	readonly now: number;
	/** Whether the states are those of now. */
	readonly current: boolean;
	readonly railReady: boolean;
	readonly inPanel: Keyboard["inPanel"];
	readonly onUse: (address: string) => void;
	readonly onSpace: (space: Space) => void;
	readonly onFoldSpace: (spaceId: string) => void;
}) {
	const { t } = useMessages(messages);
	return (
		<div className={styles.top} data-hc-commandr={spaces.length}>
			{spaces.length === 0 ? <NoCommandr current={current} /> : null}
			{spaces.map((space) => {
				const chosen = space.id === chosenSpaceId;
				const open = opened.has(space.id);
				return (
					<SpaceShown
						activeAddress={open && chosen ? activeAddress : undefined}
						chosen={chosen}
						closed={open && chosen ? closed : EMPTY_SET}
						commandrOn={machines.some(({ name }) => name === space.machine) ? space.machine : t("thisComputer")}
						current={current}
						git={current ? gitOf.get(space.id) : undefined}
						inPanel={inPanel}
						key={space.id}
						now={open ? now : 0}
						onFold={onFoldSpace}
						onSpace={onSpace}
						onUse={onUse}
						open={open}
						railReady={railReady}
						space={space}
						terminals={terminalsBySpace.get(space.id) ?? EMPTY_TERMINALS}
					/>
				);
			})}
		</div>
	);
});

/**
 * The row without a space of Commandr: a link to the page of `tenant.hc-start` with a new space chosen there, on the
 * machine that the person chose last; plain text without that plugin.
 */
const NoCommandr = memo(function NoCommandr({ current }: { readonly current: boolean }) {
	const { t } = useMessages(messages);
	const start = useStartPage();
	const linkHref = useLinkHref();
	const [, choose] = usePageSlot(LastChoice);
	const what = current ? t("commandrNone") : t("stateOld");
	const row = (
		<>
			<CommandrTile />
			<span className={styles.name}>{t("commandr")}</span>
			<span className={styles.words}>{current ? t("notFound") : null}</span>
		</>
	);
	if (start === undefined)
		return (
			<p className={styles.none} title={what}>
				{row}
			</p>
		);
	const facts = `${what}. ${t("commandrStart")}`;
	return (
		<a
			aria-label={`${t("commandr")}: ${facts}`}
			className={styles.none}
			data-hc-start="commandr"
			href={linkHref(homePath([], start.id))}
			onClick={() => choose((last) => ({ ...last, space: NEW_SPACE }))}
			title={facts}
		>
			{row}
		</a>
	);
});
