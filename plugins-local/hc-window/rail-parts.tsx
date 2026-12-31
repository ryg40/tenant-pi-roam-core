// The parts of the rail that other plugins draw. Without the plugin of a part there is no component, and the part takes no
// room.

import { useComponent, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { memo, type ReactNode, useMemo } from "react";
import { Boundary } from "./boundary.tsx";
import { PagesWithoutEntry, type RailBlock } from "./hold.ts";
import type { Keyboard } from "./keyboard.ts";
import {
	AgentsPanel,
	HostsPanel,
	type OfSpace,
	PromptsPanel,
	QuotaApp,
	QuotaPanel,
	RolesPanel,
	RolesStart,
	RolesTokens,
} from "./rail-contracts.ts";
import styles from "./rail-parts.module.css";

/** The events that tell the keyboard that the person uses such a part: what they type there is for no terminal. */
type InPanel = { readonly inPanel: Keyboard["inPanel"] };

/** The blocks that a switch can show: those whose plugin this Pi has, and Quota only with a reading. */
export function useRailBlocks(): Readonly<Record<RailBlock, boolean>> {
	const prompts = useComponent(PromptsPanel) !== undefined;
	const quota = useQuotaPanel() !== undefined;
	const hosts = useComponent(HostsPanel) !== undefined;
	const agents = useComponent(AgentsPanel) !== undefined;
	return useMemo(() => ({ prompts, quota, hosts, agents }), [prompts, quota, hosts, agents]);
}

/** The panel of Quota; none while its plugin says that it has nothing to show here. */
function useQuotaPanel() {
	const panel = useComponent(QuotaPanel);
	const [without] = usePageSlot(PagesWithoutEntry);
	return without[QuotaApp] === undefined ? panel : undefined;
}

/** The role models of the chosen space. */
export const RoleModels = memo(function RoleModels({ space, inPanel }: OfSpace & InPanel) {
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
});

/** What is left of each account. */
export const Quota = memo(function Quota({ inPanel }: InPanel) {
	const Part = useQuotaPanel();
	return Part && <Block inPanel={inPanel} part={<Part />} what="the quota" />;
});

/** The texts to copy, of a plugin that has some. */
export const Prompts = memo(function Prompts({ inPanel }: InPanel) {
	const Part = useComponent(PromptsPanel);
	return Part && <Block inPanel={inPanel} part={<Part />} what="the prompts" />;
});

/** The machines. */
export const Hosts = memo(function Hosts({ inPanel }: InPanel) {
	const Part = useComponent(HostsPanel);
	return Part && <Block inPanel={inPanel} part={<Part />} what="the hosts" />;
});

/** The agents of all spaces by their states. */
export const Agents = memo(function Agents({
	inPanel,
	onUse,
}: InPanel & { readonly onUse: (address: string) => void }) {
	const Part = useComponent(AgentsPanel);
	return Part && <Block inPanel={inPanel} part={<Part onUse={onUse} />} what="the agents" />;
});

/** "Set" and "Start" for the chosen space, and below its row the preview of "Start". */
export const SpaceStart = memo(function SpaceStart({ space, inPanel }: OfSpace & InPanel) {
	const Part = useComponent(RolesStart);
	if (Part === undefined) return null;
	return (
		<div {...inPanel} className={styles.start}>
			<Boundary at={space} what="the start of the roles">
				<Part space={space} />
			</Boundary>
		</div>
	);
});

/** The tokens of the coordinator of a space: a bar and a number, or nothing. */
export const SpaceTokens = memo(function SpaceTokens({ space }: OfSpace) {
	const Part = useComponent(RolesTokens);
	if (Part === undefined) return null;
	return (
		<div className={styles.tokens}>
			<Boundary at={space} what="the tokens of a coordinator">
				<Part space={space} />
			</Boundary>
		</div>
	);
});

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
