// The rail: its head, the spaces below their machines, and the blocks of other plugins. The spaces and the blocks that
// belong to them (the machines, the agents) scroll as one; the role models and the quota stay at the bottom.

import { useMessages, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { useMemo } from "react";
import { ShownBlocks, useSpaceGit } from "./hold.ts";
import type { Keyboard } from "./keyboard.ts";
import { messages } from "./messages.ts";
import type { Live, Space } from "./own.ts";
import type { Places } from "./places.ts";
import styles from "./rail.module.css";
import { useNow } from "./rail-common.tsx";
import { OverviewButton, RailHead, RailSwitches } from "./rail-head.tsx";
import { MachineGroups, SpacesHead } from "./rail-machines.tsx";
import { Agents, Hosts, Quota, RoleModels, useRailBlocks } from "./rail-parts.tsx";
import { SpaceShown } from "./rail-space.tsx";

/** What the rail shows and does. */
export type RailProps = {
	readonly live: Live;
	readonly places: Places;
	/** Whether the states are those of now. */
	readonly current: boolean;
	/** The terminal in use. */
	readonly address: string;
	/** The terminals of the chosen space whose view is closed. */
	readonly closed: ReadonlySet<string>;
	/** For each part that another plugin draws. */
	readonly inPanel: Keyboard["inPanel"];
	readonly onUse: (address: string) => void;
	readonly onSpace: (space: Space) => void;
	/** The search opens: a drawer goes first. */
	readonly onSearch: () => void;
	readonly onFold: () => void;
};

/** The rail. */
export function Rail({ live, places, current, address, closed, inPanel, onUse, onSpace, onSearch, onFold }: RailProps) {
	const { t } = useMessages(messages);
	const now = useNow();
	const git = useSpaceGit();
	const gitOf = useMemo(() => new Map(git.map((one) => [one.space, one])), [git]);
	const blocks = useRailBlocks();
	const [shown] = usePageSlot(ShownBlocks);
	const chosen = places.get(address)?.space;
	return (
		<nav aria-label={t("spaces")} className={styles.rail} data-hc-old={current ? undefined : ""} data-hc-rail="">
			<RailHead onFold={onFold} onSearch={onSearch} />
			<OverviewButton address={address} current={current} onUse={onUse} places={places} />
			<RailSwitches blocks={blocks} />
			<SpacesHead />
			<div className={styles.spaces}>
				<MachineGroups current={current} live={live}>
					{(space) => (
						<SpaceShown
							address={address}
							chosen={space.id === chosen?.id}
							closed={closed}
							current={current}
							git={current ? gitOf.get(space.id) : undefined}
							inPanel={inPanel}
							key={space.id}
							now={now}
							onSpace={onSpace}
							onUse={onUse}
							places={places}
							space={space}
						/>
					)}
				</MachineGroups>
				{shown.includes("hosts") ? <Hosts inPanel={inPanel} /> : null}
				{shown.includes("agents") ? <Agents inPanel={inPanel} onUse={onUse} /> : null}
			</div>
			<div className={styles.bottom}>
				{chosen?.kind === "space" ? <RoleModels inPanel={inPanel} space={chosen.id} /> : null}
				{shown.includes("quota") ? <Quota inPanel={inPanel} /> : null}
			</div>
		</nav>
	);
}
