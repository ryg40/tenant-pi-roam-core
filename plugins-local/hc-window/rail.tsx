// The rail: its head, Commandr, the spaces below their machines, and the blocks of other plugins. The spaces and the blocks that
// belong to them (the machines, the agents) scroll as one; the role models, the prompts and the
// quota stay at the bottom.

import { useMessages, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { memo, useCallback, useLayoutEffect, useMemo, useRef } from "react";
import { OpenSpaces, ShownBlocks, useSpaceGit } from "./hold.ts";
import type { Keyboard } from "./keyboard.ts";
import { messages } from "./messages.ts";
import type { Machine, Space, Terminal } from "./own.ts";
import { machineOf } from "./pages.ts";
import { type Places, waitingIn } from "./places.ts";
import styles from "./rail.module.css";
import { CommandrRows } from "./rail-commandr.tsx";
import { useNow } from "./rail-common.tsx";
import { OverviewButton, RailHead, RailSwitches } from "./rail-head.tsx";
import { MachineGroups, SpacesHead, type Starting } from "./rail-machines.tsx";
import { Agents, Hosts, Prompts, Quota, RoleModels, useRailBlocks } from "./rail-parts.tsx";
import { useStableGit } from "./stable-live.ts";

/** What the rail shows and does. */
export type RailProps = Starting & {
	readonly machines: readonly Machine[];
	/** The spaces of Commandr, which stand above the machines and in no list of them. */
	readonly commandrSpaces: readonly Space[];
	readonly spacesByMachine: ReadonlyMap<string, readonly Space[]>;
	readonly looseSpaces: readonly Space[];
	readonly terminalsBySpace: ReadonlyMap<string, readonly Terminal[]>;
	readonly terminalsByMachine: ReadonlyMap<string, ReadonlyMap<string, readonly Terminal[]>>;
	readonly places: Places;
	/** Whether the states are those of now. */
	readonly current: boolean;
	/** Whether secondary rail holds and plugin blocks may start. */
	readonly railReady: boolean;
	/** The terminal in use. */
	readonly address: string;
	/** The terminals of the chosen space whose view is closed. */
	readonly closed: ReadonlySet<string>;
	/** For each part that another plugin draws. */
	readonly inPanel: Keyboard["inPanel"];
	readonly onUse: (address: string) => void;
	readonly onSpace: (space: Space) => void;
	readonly onMoveSpace: (machine: string | null, space: string, before: string | null) => void;
	/** The search opens: a drawer goes first. */
	readonly onSearch: () => void;
	readonly onFold: (() => void) | undefined;
};

const EMPTY_WAITING: readonly string[] = [];

/** The rail. */
export const Rail = memo(function Rail({
	machines,
	commandrSpaces,
	spacesByMachine,
	looseSpaces,
	terminalsBySpace,
	terminalsByMachine,
	places,
	current,
	railReady,
	address,
	closed,
	inPanel,
	onUse,
	onSpace,
	onMoveSpace,
	onSearch,
	onFold,
	onAsk,
	afterMenu,
}: RailProps) {
	const { t } = useMessages(messages);
	const now = useNow();
	const git = useSpaceGit(railReady);
	const gitOf = useStableGit(git);
	const blocks = useRailBlocks();
	const [shown] = usePageSlot(ShownBlocks);
	const [openedList, setOpened] = usePageSlot(OpenSpaces);
	const opened = useMemo(() => new Set(openedList), [openedList]);
	const onFoldSpace = useCallback(
		(spaceId: string) =>
			setOpened((before) =>
				before.includes(spaceId) ? before.filter((id) => id !== spaceId) : [...before, spaceId],
			),
		[setOpened],
	);
	const chosen = places.get(address)?.space;
	const waiting = useMemo(() => (current ? waitingIn(places) : EMPTY_WAITING), [current, places]);
	const overviewRef = useRef({ waiting, address, onUse });
	useLayoutEffect(() => {
		overviewRef.current = { waiting, address, onUse };
	});
	const onOverview = useCallback(() => {
		const { waiting: list, address: currentAddress, onUse: open } = overviewRef.current;
		const next = list[(list.indexOf(currentAddress) + 1) % list.length];
		if (next !== undefined) open(next);
	}, []);
	return (
		<nav aria-label={t("spaces")} className={styles.rail} data-hc-old={current ? undefined : ""} data-hc-rail="">
			<RailHead onFold={onFold} onSearch={onSearch} />
			<OverviewButton current={current} needsCount={waiting.length} onOverview={onOverview} />
			<RailSwitches blocks={blocks} />
			<SpacesHead afterMenu={afterMenu} current={current} machine={machineOf(address) ?? null} onAsk={onAsk} />
			<div className={styles.spaces} data-hc-spaces-scroller="">
				<div className={styles.scrolled}>
					<CommandrRows
						activeAddress={address}
						chosenSpaceId={chosen?.id}
						closed={closed}
						current={current}
						gitOf={gitOf}
						inPanel={inPanel}
						machines={machines}
						now={now}
						onFoldSpace={onFoldSpace}
						onSpace={onSpace}
						onUse={onUse}
						opened={opened}
						railReady={railReady}
						spaces={commandrSpaces}
						terminalsBySpace={terminalsBySpace}
					/>
					<MachineGroups
						activeAddress={address}
						afterMenu={afterMenu}
						chosenSpaceId={chosen?.id}
						closed={closed}
						current={current}
						gitOf={gitOf}
						inPanel={inPanel}
						looseSpaces={looseSpaces}
						machines={machines}
						now={now}
						onAsk={onAsk}
						onFoldSpace={onFoldSpace}
						onMoveSpace={onMoveSpace}
						onSpace={onSpace}
						onUse={onUse}
						opened={opened}
						railReady={railReady}
						spacesByMachine={spacesByMachine}
						terminalsByMachine={terminalsByMachine}
						terminalsBySpace={terminalsBySpace}
					/>
					{railReady && shown.includes("hosts") ? <Hosts inPanel={inPanel} /> : null}
					{railReady && shown.includes("agents") ? <Agents inPanel={inPanel} onUse={onUse} /> : null}
				</div>
			</div>
			<div className={styles.bottom}>
				<div className={styles.scrolled}>
					{railReady && chosen?.kind === "space" ? <RoleModels inPanel={inPanel} space={chosen.id} /> : null}
					{railReady && shown.includes("prompts") ? <Prompts inPanel={inPanel} /> : null}
					{railReady && shown.includes("quota") ? <Quota inPanel={inPanel} /> : null}
				</div>
			</div>
		</nav>
	);
});
