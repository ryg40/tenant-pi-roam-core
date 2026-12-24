// The block "Agents" in the left rail of `tenant.hc-window`, which draws it by its name: the groups of the Agents page
// with compact rows. It sets none of the marks that `looks.tsx` reads: a look at this list is no look at an agent.

import { Tooltip } from "@earendil-works/elanor-react";
import { KeepIcon, plugin, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useId, useState } from "react";
import { machineText, useNow } from "./agents-view.tsx";
import { useAgents, useOnline, useOwner } from "./hold.ts";
import { Mark } from "./mark.tsx";
import { messages, type Words } from "./messages.ts";
import { type Agent, GROUPS, type Group, type Overview } from "./own.ts";
import { hcAgentsPlugin } from "./plugin.ts";
import styles from "./rail-panel.module.css";

type RailPanelProps = {
	/** The person chose the agent at this address of hc. */
	readonly onUse: (address: string) => void;
};

/** The block. `tenant.hc-window` has a copy of this declaration, since a plugin cannot import from another one. */
export const RailPanel = plugin(hcAgentsPlugin.name).component<RailPanelProps>("rail-panel");

const OVERVIEW = ["overview"] as const;

/** How many idle agents show before the person asks for all, as in Herdr. */
const IDLE_SHOWN = 5;

/** The block; nothing for a person who is not an owner. */
export function RailPanelView({ onUse }: RailPanelProps) {
	const owner = useOwner();
	const title = useId();
	const { t } = useMessages(messages);
	if (!owner) return null;
	return (
		<section aria-labelledby={title} className={styles.panel} data-hc-agents-rail="">
			<h2 className={styles.title} id={title}>
				{t("title")}
			</h2>
			<Shown onUse={onUse} />
		</section>
	);
}

function Shown({ onUse }: RailPanelProps) {
	const agents = useAgents(OVERVIEW);
	const online = useOnline();
	const { t } = useMessages(messages);
	if (!online) return <Line text={t("railOffline")} />;
	switch (agents.kind) {
		case "loading":
			return <Line text={t("connecting")} />;
		case "failed":
			return <Line text={agents.error} />;
		case "unavailable":
			return <Line text={t("railUnavailable")} />;
		case "ready": {
			const { overview } = agents.held.data;
			if (overview.kind !== "live") return <Line text={t(overview.kind)} />;
			return <Groups onUse={onUse} overview={overview} />;
		}
	}
}

function Line({ text }: { readonly text: string }) {
	return <output className={styles.line}>{text}</output>;
}

type LiveOverview = Extract<Overview, { readonly kind: "live" }>;

function Groups({ overview: { machines, agents }, onUse }: RailPanelProps & { readonly overview: LiveOverview }) {
	const now = useNow();
	const { t } = useMessages(messages);
	return (
		<>
			{machines.map((machine) =>
				machine.state === "connected" ? null : <Line key={machine.name} text={machineText(machine, t)} />,
			)}
			{agents.length === 0 ? <Line text={t("none")} /> : null}
			{GROUPS.map((group) => (
				<GroupShown
					agents={agents.filter((agent) => agent.group === group)}
					group={group}
					key={group}
					now={now}
					onUse={onUse}
				/>
			))}
		</>
	);
}

function GroupShown({
	group,
	agents,
	now,
	onUse,
}: RailPanelProps & { readonly group: Group; readonly agents: readonly Agent[]; readonly now: number }) {
	const title = useId();
	const [all, setAll] = useState(false);
	const { t } = useMessages(messages);
	if (agents.length === 0) return null;
	const more = group === "idle" ? agents.length - IDLE_SHOWN : 0;
	return (
		<section aria-labelledby={title} data-hc-agents-rail-group={group}>
			<h3 className={styles.group} id={title}>
				<Mark group={group} />
				{t(group)} <span>{t("count", agents.length)}</span>
			</h3>
			<ul className={styles.rows}>
				{(more > 0 && !all ? agents.slice(0, IDLE_SHOWN) : agents).map((agent) => (
					<AgentRow agent={agent} key={agent.address} now={now} onUse={onUse} />
				))}
			</ul>
			{more > 0 ? (
				<button aria-expanded={all} className={styles.more} onClick={() => setAll(!all)} type="button">
					{all ? t("fewerIdle") : t("moreIdle", more)}
				</button>
			) : null}
		</section>
	);
}

function AgentRow({ agent, now, onUse }: RailPanelProps & { readonly agent: Agent; readonly now: number }) {
	const { t } = useMessages(messages);
	const { address, title, pinned, since } = agent;
	return (
		<li>
			<Tooltip.Root>
				<Tooltip.Trigger className={styles.agent} data-hc-agents-rail-row={address} onClick={() => onUse(address)}>
					<span className={styles.name}>{title}</span>
					{pinned ? (
						<span aria-label={t("pinned")} className={styles.pin} role="img">
							<KeepIcon />
						</span>
					) : null}
					<span className={styles.time}>{since === null ? "" : t("time", Math.max(0, now - since))}</span>
					<span className={styles.place}>{placeOf(agent)}</span>
				</Tooltip.Trigger>
				<Tooltip.Portal>
					<Tooltip.Positioner side="right">
						<Tooltip.Popup>
							<strong>{title}</strong>
							{detailsOf(agent, t).map((line) => (
								<div key={line}>{line}</div>
							))}
						</Tooltip.Popup>
					</Tooltip.Positioner>
				</Tooltip.Portal>
			</Tooltip.Root>
		</li>
	);
}

/** The space, and the machine when it is another one: an address of this computer names none. */
function placeOf({ address, space, machine }: Agent): string {
	return [space, address.includes("/") ? machine : ""].filter((text) => text !== "").join(" · ");
}

function detailsOf({ group, program, space, machine, folder }: Agent, t: Words): readonly string[] {
	return [t(group), program, [space, machine].filter((text) => text !== "").join(" · "), folder].filter(
		(text) => text !== "",
	);
}
