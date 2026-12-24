// The block "Hosts" in the left rail of `tenant.hc-window`, which draws it by its name: a line for each machine, with its
// state and what runs on it. A press opens the Machines page. What is not current is not shown.

import { Tooltip } from "@earendil-works/elanor-react";
import { type Hold, homePath, plugin, useHeld, useLinkHref, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useId } from "react";
import { MachinesApp, useOnline, useOwner } from "./hold.ts";
import { reachOf, useNow, versionOf } from "./machines-view.tsx";
import { messages, type Words } from "./messages.ts";
import type { LiveOverview } from "./overview.ts";
import { HcMachines, type Machine } from "./own.ts";
import { hcMachinesPlugin } from "./plugin.ts";
import styles from "./rail-panel.module.css";

/** The block. `tenant.hc-window` has a copy of this declaration, since a plugin cannot import from another one. */
export const RailPanel = plugin(hcMachinesPlugin.name).component<object>("rail-panel");

const PAGE = homePath([], MachinesApp);
const READ = ["overview"] as const;

/** The block; nothing for a person who is not an owner. hc is read only while it is there. */
export function RailPanelView() {
	return useOwner() ? <Panel /> : null;
}

function Panel() {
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
}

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

function Rows({ overview: { here, machines } }: { readonly overview: LiveOverview }) {
	const now = useNow();
	const { t } = useMessages(messages);
	return (
		<ul className={styles.rows}>
			<Row
				details={[here.name || t("unnamed"), t("versionHere", here.version), t("counts", here.counts)]}
				name={t("thisComputer")}
				state="connected"
				text={t("railCounts", here.counts)}
			/>
			{machines.map((machine) => (
				<Row
					details={[
						stateText(machine, now, t),
						reachOf(machine, t),
						versionOf(machine, here.version, t),
						machine.counts === null ? t("countsUnknown") : t("counts", machine.counts),
						...(machine.detail === "" ? [] : [t("detail", machine.detail)]),
					]}
					key={machine.id}
					name={machine.name}
					state={machine.state}
					text={machine.counts === null ? t(machine.state) : t("railCounts", machine.counts)}
				/>
			))}
		</ul>
	);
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
