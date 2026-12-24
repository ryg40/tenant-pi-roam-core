// The parts of the rail that other plugins draw. Without the plugin of a part there is no component, and the part takes no
// room.

import { useComponent } from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";
import { Boundary } from "./boundary.tsx";
import type { RailBlock } from "./hold.ts";
import type { Keyboard } from "./keyboard.ts";
import {
	AgentsPanel,
	HostsPanel,
	type OfSpace,
	QuotaPanel,
	RolesPanel,
	RolesStart,
	RolesTokens,
} from "./rail-contracts.ts";
import styles from "./rail-parts.module.css";

/** The events that tell the keyboard that the person uses such a part: what they type there is for no terminal. */
type InPanel = { readonly inPanel: Keyboard["inPanel"] };

/** The blocks that a switch can show: those whose plugin this Pi has. */
export function useRailBlocks(): Readonly<Record<RailBlock, boolean>> {
	return {
		quota: useComponent(QuotaPanel) !== undefined,
		hosts: useComponent(HostsPanel) !== undefined,
		agents: useComponent(AgentsPanel) !== undefined,
	};
}

/** The role models of the chosen space. */
export function RoleModels({ space, inPanel }: OfSpace & InPanel) {
	const Part = useComponent(RolesPanel);
	return (
		Part && (
			<Block
				at={space}
				className={styles.card}
				inPanel={inPanel}
				part={<Part space={space} />}
				what="the role models"
			/>
		)
	);
}

/** What is left of each account. */
export function Quota({ inPanel }: InPanel) {
	const Part = useComponent(QuotaPanel);
	return Part && <Block inPanel={inPanel} part={<Part />} what="the quota" />;
}

/** The machines. */
export function Hosts({ inPanel }: InPanel) {
	const Part = useComponent(HostsPanel);
	return Part && <Block inPanel={inPanel} part={<Part />} what="the hosts" />;
}

/** The agents of all spaces by their states. */
export function Agents({ inPanel, onUse }: InPanel & { readonly onUse: (address: string) => void }) {
	const Part = useComponent(AgentsPanel);
	return Part && <Block inPanel={inPanel} part={<Part onUse={onUse} />} what="the agents" />;
}

/** "Set" and "Start" for the chosen space, and below its row the preview of "Start". */
export function SpaceStart({ space, inPanel }: OfSpace & InPanel) {
	const Part = useComponent(RolesStart);
	if (Part === undefined) return null;
	return (
		<div {...inPanel} className={styles.start}>
			<Boundary at={space} what="the start of the roles">
				<Part space={space} />
			</Boundary>
		</div>
	);
}

/** The tokens of the coordinator of a space: a bar and a number, or nothing. */
export function SpaceTokens({ space }: OfSpace) {
	const Part = useComponent(RolesTokens);
	if (Part === undefined) return null;
	return (
		<div className={styles.tokens}>
			<Boundary at={space} what="the tokens of a coordinator">
				<Part space={space} />
			</Boundary>
		</div>
	);
}

function Block({
	what,
	at,
	part,
	className = styles.block,
	inPanel,
}: InPanel & {
	readonly what: string;
	readonly at?: string;
	readonly part: ReactNode;
	readonly className?: string | undefined;
}) {
	return (
		<div {...inPanel} className={className}>
			<Boundary at={at} what={what}>
				{part}
			</Boundary>
		</div>
	);
}
