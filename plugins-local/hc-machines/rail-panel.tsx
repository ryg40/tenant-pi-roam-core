// The block "Hosts" in the left rail of `tenant.hc-window`, which draws it by its name: a line for each machine, with its
// state and what runs on it. A press opens the Machines page. What is not current is not shown.

import { Tooltip } from "@earendil-works/elanor-react";
import { type Hold, homePath, plugin, useHeld, useLinkHref, useMessages } from "@earendil-works/pi-roam/v1/web";
import { memo, useId, useLayoutEffect, useMemo, useRef } from "react";
import { MachinesApp, useOnline, useOwner } from "./hold.ts";
import { reachOf, useNow, versionOf } from "./machines-view.tsx";
import { messages, type Words } from "./messages.ts";
import type { LiveOverview } from "./overview.ts";
import { type Counts, HcMachines, type Machine } from "./own.ts";
import { hcMachinesPlugin } from "./plugin.ts";
import styles from "./rail-panel.module.css";

/** The block. `tenant.hc-window` has a copy of this declaration, since a plugin cannot import from another one. */
export const RailPanel = plugin(hcMachinesPlugin.name).component<object>("rail-panel");

const PAGE = homePath([], MachinesApp);
const READ = ["overview"] as const;

/** The block; nothing for a person who is not an owner. hc is read only while it is there. */
export const RailPanelView = memo(function RailPanelView() {
	return useOwner() ? <Panel /> : null;
});

const Panel = memo(function Panel() {
	const machines = useHeld(HcMachines, {}, READ);
	const online = useOnline();
	const title = useId();
	const { t } = useMessages(messages);
	const overview = online && machines.kind === "ready" ? machines.held.data.overview : undefined;
	const live = overview?.kind === "live" ? overview : undefined;
	return (
		<section aria-labelledby={title} className={styles.panel} data-hc-machines-rail="">
			<h2 className={styles.title} id={title}>
				{t("railTitle")} {live === undefined ? null : <span>{live.machines.length + 1}</span>}
			</h2>
			{live === undefined ? (
				<output className={styles.line}>{whyNot(online, machines, t)}</output>
			) : (
				<Rows overview={live} />
			)}
		</section>
	);
});

/** Why no machine shows. */
function whyNot(online: boolean, machines: Hold<typeof HcMachines, typeof READ>, t: Words): string {
	if (!online) return t("railOffline");
	switch (machines.kind) {
		case "failed":
			return machines.error;
		case "unavailable":
			return t("railUnavailable");
		case "loading":
			return t("reading");
		case "ready":
			return t(machines.held.data.overview.kind === "lost" ? "lost" : "reading");
	}
}

type StableMachines = {
	readonly here: LiveOverview["here"];
	readonly byId: ReadonlyMap<string, Machine>;
	readonly machines: readonly Machine[];
};

const Rows = memo(function Rows({ overview }: { readonly overview: LiveOverview }) {
	const now = useNow();
	const committed = useRef<StableMachines | undefined>(undefined);
	const stable = useMemo(() => stabilizeMachines(committed.current, overview), [overview]);
	useLayoutEffect(() => {
		committed.current = stable;
	}, [stable]);
	return (
		<ul className={styles.rows}>
			<HereRow here={stable.here} />
			{stable.machines.map((machine) => (
				<MachineRow
					hereVersion={stable.here.version}
					key={machine.id}
					machine={machine}
					now={machine.since === null ? 0 : now}
				/>
			))}
		</ul>
	);
});

const HereRow = memo(function HereRow({ here }: { readonly here: LiveOverview["here"] }) {
	const { t } = useMessages(messages);
	return (
		<Row
			details={[here.name || t("unnamed"), t("versionHere", here.version), t("counts", here.counts)]}
			name={t("thisComputer")}
			state="connected"
			text={t("railCounts", here.counts)}
		/>
	);
});

const MachineRow = memo(function MachineRow({
	machine,
	hereVersion,
	now,
}: {
	readonly machine: Machine;
	readonly hereVersion: string;
	readonly now: number;
}) {
	const { t } = useMessages(messages);
	return (
		<Row
			details={[
				stateText(machine, now, t),
				reachOf(machine, t),
				versionOf(machine, hereVersion, t),
				machine.counts === null ? t("countsUnknown") : t("counts", machine.counts),
				...(machine.detail === "" ? [] : [t("detail", machine.detail)]),
			]}
			name={machine.name}
			state={machine.state}
			text={machine.counts === null ? t(machine.state) : t("railCounts", machine.counts)}
		/>
	);
});

function stabilizeMachines(prev: StableMachines | undefined, overview: LiveOverview): StableMachines {
	const here = prev !== undefined && sameHere(prev.here, overview.here) ? prev.here : overview.here;
	const byId = new Map<string, Machine>();
	const next = overview.machines.map((machine) => {
		const before = prev?.byId.get(machine.id);
		const kept = before !== undefined && sameMachine(before, machine) ? before : machine;
		byId.set(kept.id, kept);
		return kept;
	});
	const machines = prev !== undefined && sameList(prev.machines, next) ? prev.machines : next;
	return { here, byId, machines };
}

function sameCounts(a: Counts | null, b: Counts | null): boolean {
	if (a === b) return true;
	if (a === null || b === null) return false;
	return a.terminals === b.terminals && a.agents === b.agents;
}

function sameHere(a: LiveOverview["here"], b: LiveOverview["here"]): boolean {
	return a.name === b.name && a.version === b.version && sameCounts(a.counts, b.counts);
}

function sameMachine(a: Machine, b: Machine): boolean {
	return (
		a.id === b.id &&
		a.name === b.name &&
		a.target === b.target &&
		a.via === b.via &&
		a.session === b.session &&
		a.state === b.state &&
		a.since === b.since &&
		a.cause === b.cause &&
		a.detail === b.detail &&
		a.version === b.version &&
		sameCounts(a.counts, b.counts)
	);
}

function sameList<T>(a: readonly T[], b: readonly T[]): boolean {
	if (a.length !== b.length) return false;
	for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
	return true;
}

function stateText({ state, since }: Machine, now: number, t: Words): string {
	return since === null ? t(state) : t("awayFor", t(state), t("time", Math.max(0, now - since)));
}

function Row({
	name,
	state,
	text,
	details,
}: {
	readonly name: string;
	readonly state: Machine["state"];
	/** What stands in the line. */
	readonly text: string;
	/** What the tooltip has, and a screen reader hears. */
	readonly details: readonly string[];
}) {
	const linkHref = useLinkHref();
	return (
		<li>
			<Tooltip.Root>
				<Tooltip.Trigger
					render={
						<a
							aria-label={[name, ...details].join("; ")}
							className={styles.machine}
							data-hc-machines-rail-row={state}
							href={linkHref(PAGE)}
						>
							<span className={styles.mark} data-hc-machine-mark={state} />
							<span className={styles.name}>{name}</span>
							<span className={styles.facts}>{text}</span>
						</a>
					}
				/>
				<Tooltip.Portal>
					<Tooltip.Positioner side="right">
						<Tooltip.Popup>
							<strong>{name}</strong>
							{details.map((line) => (
								<div key={line}>{line}</div>
							))}
						</Tooltip.Popup>
					</Tooltip.Positioner>
				</Tooltip.Portal>
			</Tooltip.Root>
		</li>
	);
}
