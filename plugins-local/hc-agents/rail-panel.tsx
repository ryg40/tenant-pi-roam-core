// The block "Agents" in the left rail of `tenant.hc-window`, which draws it by its name: the groups of the Agents page
// with compact rows. It sets none of the marks that `looks.tsx` reads: a look at this list is no look at an agent.

import { Tooltip } from "@earendil-works/elanor-react";
import { KeepIcon, plugin, useMessages } from "@earendil-works/pi-roam/v1/web";
import {
	type MouseEvent,
	memo,
	type PointerEvent,
	useEffect,
	useId,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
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

/** Attribute held on a row while its primary mouse press is under way, matching `tenant.hc-window`'s keyboard guard. */
const PRESSING_ATTR = "data-hc-pressing";

/** The block; nothing for a person who is not an owner. */
export const RailPanelView = memo(function RailPanelView({ onUse }: RailPanelProps) {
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
});

const Shown = memo(function Shown({ onUse }: RailPanelProps) {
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
});

function Line({ text }: { readonly text: string }) {
	return <output className={styles.line}>{text}</output>;
}

type LiveOverview = Extract<Overview, { readonly kind: "live" }>;

type GroupedAgents = {
	readonly byAddress: ReadonlyMap<string, Agent>;
	readonly groups: Readonly<Record<Group, readonly Agent[]>>;
};

const EMPTY_GROUPED: GroupedAgents = {
	byAddress: new Map(),
	groups: { "needs-you": [], done: [], working: [], idle: [] },
};

const Groups = memo(function Groups({
	overview: { machines, agents },
	onUse,
}: RailPanelProps & { readonly overview: LiveOverview }) {
	const now = useNow();
	const { t } = useMessages(messages);
	const committed = useRef<GroupedAgents>(EMPTY_GROUPED);
	const grouped = useMemo(() => stabilizeAgents(committed.current, agents), [agents]);
	useLayoutEffect(() => {
		committed.current = grouped;
	}, [grouped]);
	return (
		<>
			{machines.map((machine) =>
				machine.state === "connected" ? null : <Line key={machine.name} text={machineText(machine, t)} />,
			)}
			{agents.length === 0 ? <Line text={t("none")} /> : null}
			{GROUPS.map((group) => (
				<GroupShown agents={grouped.groups[group]} group={group} key={group} now={now} onUse={onUse} />
			))}
		</>
	);
});

const GroupShown = memo(function GroupShown({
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
});

const AgentRow = memo(function AgentRow({
	agent,
	now,
	onUse,
}: RailPanelProps & { readonly agent: Agent; readonly now: number }) {
	const { t } = useMessages(messages);
	const { address, title, pinned, since } = agent;
	const press = useRowPress(address, onUse);
	return (
		<li>
			<Tooltip.Root>
				<Tooltip.Trigger
					className={styles.agent}
					data-hc-agents-rail-row={address}
					onClick={press.onClick}
					onMouseDown={press.onMouseDown}
					onPointerDown={press.onPointerDown}
				>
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
});

/**
 * Primary mouse press in place of release; touch and keyboard stay on `click`. The same as `usePress` in
 * `hc-window/press.ts`, which a plugin cannot import: change both together.
 */
function useRowPress(address: string, onUse: (address: string) => void) {
	const latest = useRef({ address, onUse });
	useLayoutEffect(() => {
		latest.current = { address, onUse };
	});
	const state = useRef<{
		pressed: boolean;
		cleanup: (() => void) | undefined;
		timer: ReturnType<typeof setTimeout> | undefined;
	}>({ pressed: false, cleanup: undefined, timer: undefined });
	useEffect(
		() => () => {
			state.current.cleanup?.();
			clearTimeout(state.current.timer);
		},
		[],
	);
	return useMemo(
		() => ({
			onPointerDown: (event: PointerEvent<HTMLElement>) => {
				if (event.pointerType !== "mouse" || !isPrimaryMouse(event)) return;
				event.preventDefault();
				state.current.cleanup?.();
				clearTimeout(state.current.timer);
				state.current.pressed = true;
				const target = event.currentTarget;
				target.setAttribute(PRESSING_ATTR, "");
				const clearAttr = () => {
					target.removeAttribute(PRESSING_ATTR);
				};
				const end = () => {
					window.removeEventListener("pointerup", end, true);
					window.removeEventListener("pointercancel", end, true);
					window.removeEventListener("blur", end);
					state.current.cleanup = clearAttr;
					state.current.timer = setTimeout(() => {
						state.current.pressed = false;
						clearAttr();
						state.current.cleanup = undefined;
					}, 0);
				};
				state.current.cleanup = () => {
					window.removeEventListener("pointerup", end, true);
					window.removeEventListener("pointercancel", end, true);
					window.removeEventListener("blur", end);
					clearAttr();
					state.current.cleanup = undefined;
				};
				window.addEventListener("pointerup", end, true);
				window.addEventListener("pointercancel", end, true);
				window.addEventListener("blur", end);
				latest.current.onUse(latest.current.address);
			},
			onMouseDown: (event: MouseEvent<HTMLElement>) => {
				if (isPrimaryMouse(event)) event.preventDefault();
			},
			onClick: () => {
				if (state.current.pressed) {
					state.current.pressed = false;
					clearTimeout(state.current.timer);
					state.current.cleanup?.();
					return;
				}
				latest.current.onUse(latest.current.address);
			},
		}),
		[],
	);
}

function isPrimaryMouse(event: {
	readonly button: number;
	readonly ctrlKey: boolean;
	readonly metaKey: boolean;
	readonly shiftKey: boolean;
	readonly altKey: boolean;
}): boolean {
	return event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;
}

/** Stabilizes each `Agent` and each group's array against `prev`, so unchanged rows and groups skip rendering. */
function stabilizeAgents(prev: GroupedAgents, agents: readonly Agent[]): GroupedAgents {
	const byAddress = new Map<string, Agent>();
	const buckets: Record<Group, Agent[]> = { "needs-you": [], done: [], working: [], idle: [] };
	for (const agent of agents) {
		const before = prev.byAddress.get(agent.address);
		const kept = before !== undefined && sameAgent(before, agent) ? before : agent;
		byAddress.set(kept.address, kept);
		buckets[kept.group].push(kept);
	}
	const groups = {
		"needs-you": sameList(prev.groups["needs-you"], buckets["needs-you"])
			? prev.groups["needs-you"]
			: buckets["needs-you"],
		done: sameList(prev.groups.done, buckets.done) ? prev.groups.done : buckets.done,
		working: sameList(prev.groups.working, buckets.working) ? prev.groups.working : buckets.working,
		idle: sameList(prev.groups.idle, buckets.idle) ? prev.groups.idle : buckets.idle,
	};
	return { byAddress, groups };
}

function sameAgent(a: Agent, b: Agent): boolean {
	return (
		a.address === b.address &&
		a.group === b.group &&
		a.pinned === b.pinned &&
		a.title === b.title &&
		a.program === b.program &&
		a.space === b.space &&
		a.machine === b.machine &&
		a.folder === b.folder &&
		a.since === b.since
	);
}

function sameList<T>(a: readonly T[], b: readonly T[]): boolean {
	if (a.length !== b.length) return false;
	for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
	return true;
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
