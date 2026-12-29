// The Machines page: this computer and the machines of hc, and the form that connects one. What is not current is not
// shown, and nothing can be sent on it.

import { Container, EmptyState, Heading } from "@earendil-works/elanor-react";
import {
	type AppProps,
	ComputerIcon,
	ErrorLine,
	LanIcon,
	NotAvailable,
	RowList,
	RowNote,
	useHeld,
	useLinks,
	useMe,
	useMessages,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useEffect, useLayoutEffect, useState } from "react";
import { ConnectForm } from "./connect-form.tsx";
import { type HeldMachines, useOnline, useOwner } from "./hold.ts";
import { MachineSheet } from "./machine-sheet.tsx";
import styles from "./machines-view.module.css";
import { messages, type Words } from "./messages.ts";
import type { LiveOverview } from "./overview.ts";
import { HcMachines, type Machine } from "./own.ts";
import { TerminalCommand } from "./terminal-command.tsx";

const READ = ["overview", "attempt"] as const;

/** Where a thing that is opened inside this app goes: to its own page. */
const DEFAULTS = { kind: "default" } as const;

/** How often the page counts the times on. They show whole minutes. */
const TICK_MS = 10_000;

/** The page. */
export function MachinesView({ focus }: AppProps) {
	const links = useLinks();
	const me = useMe();
	useLayoutEffect(() => {
		if (focus !== null) links.replace(focus, DEFAULTS);
	}, [focus, links]);
	if (focus !== null) return null;
	if (me?.kind === "person" && !me.owner) return <NotAvailable />;
	return (
		<Container className={styles.page} data-hc-machines="" data-tenant-page="">
			<Shown />
		</Container>
	);
}

function Shown() {
	const machines = useHeld(HcMachines, useOwner() ? {} : undefined, READ);
	const online = useOnline();
	const now = useNow();
	const { t } = useMessages(messages);
	if (!online) return <Empty title={t("pageOffline")} />;
	switch (machines.kind) {
		case "loading":
			return <Empty title={t("reading")} />;
		case "failed":
			return <ErrorLine text={machines.error} />;
		case "unavailable":
			return <NotAvailable />;
		case "ready": {
			const { overview } = machines.held.data;
			if (overview.kind === "reading") return <Empty title={t("reading")} />;
			if (overview.kind === "lost")
				return (
					<Empty title={t("lost")}>
						{t(overview.why)} {t("lostSince", t("time", Math.max(0, now - overview.since)))}
					</Empty>
				);
			return (
				<div className={styles.columns} data-tenant-parts="">
					<section className={styles.panel} data-tenant-parts="">
						<div data-tenant-head="">
							<Heading level={1} size={4}>
								{t("title")}
							</Heading>
						</div>
						<div className={styles.form} data-tenant-card="">
							<Machines held={machines.held} now={now} overview={overview} />
						</div>
					</section>
					<section className={styles.connect} data-tenant-card="">
						<Heading data-tenant-section="" level={2} size={4}>
							{t("connect")}
						</Heading>
						<ConnectForm held={machines.held} machines={overview.machines} now={now} />
					</section>
				</div>
			);
		}
	}
}

function Machines({
	held,
	overview: { here, machines },
	now,
}: {
	readonly held: HeldMachines;
	readonly overview: LiveOverview;
	readonly now: number;
}) {
	const { t } = useMessages(messages);
	/** The machine of the open sheet, as it was when it opened: its changes are for this one only. */
	const [chosen, setChosen] = useState<Machine>();
	return (
		<>
			<RowList data={{ "data-tenant-list": "" }}>
				<ValueRow
					data={{ "data-hc-machine": "" }}
					description={`${t("thisComputer")} · ${t("versionHere", here.version)} · ${t("counts", here.counts)}`}
					Icon={ComputerIcon}
					label={here.name || t("unnamed")}
				/>
				{machines.map((machine) => (
					<MachineRow
						here={here.version}
						key={machine.id}
						machine={machine}
						now={now}
						onMore={() => setChosen(machine)}
					/>
				))}
			</RowList>
			{machines.length === 0 ? <RowNote>{t("alone")}</RowNote> : null}
			{chosen === undefined ? null : (
				<MachineSheet held={held} key={chosen.id} machine={chosen} onClose={() => setChosen(undefined)} />
			)}
		</>
	);
}

function MachineRow({
	machine,
	here,
	now,
	onMore,
}: {
	readonly machine: Machine;
	/** The version of hc on this computer. */
	readonly here: string;
	readonly now: number;
	readonly onMore: () => void;
}) {
	const { t } = useMessages(messages);
	const { name, state, since } = machine;
	return (
		<>
			<ValueRow
				data={{ "data-hc-machine": name, "data-hc-machine-state": state }}
				description={
					<>
						<span data-tenant-state={MARKS[state]}>
							{since === null ? t(state) : t("awayFor", t(state), t("time", Math.max(0, now - since)))}
						</span>
						{["", reachOf(machine, t), versionOf(machine, here, t), countsOf(machine, t)].join(" · ")}
					</>
				}
				Icon={LanIcon}
				label={name}
				more={{ label: t("more", name), onChoose: onMore, data: { "data-hc-machine-more": name } }}
			/>
			{state === "needs-login" || state === "unreachable" ? <Away machine={machine} /> : null}
		</>
	);
}

/** The form of each state. hc itself tries an unreachable machine again; a login needs the owner. */
const MARKS: Readonly<Record<Machine["state"], "waiting" | "working" | "done" | "quiet">> = {
	connected: "done",
	connecting: "working",
	"needs-login": "waiting",
	unreachable: "quiet",
};

/** What runs on it, when that is known. */
function countsOf({ counts }: Machine, t: Words): string {
	return counts === null ? t("countsUnknown") : t("counts", counts);
}

/** Why it is away, and the command for what this page does not do. */
function Away({ machine: { name, state, cause, detail } }: { readonly machine: Machine }) {
	const { t } = useMessages(messages);
	const login = state === "needs-login" || cause === "host-key";
	const why =
		state === "needs-login"
			? t("awayLogin")
			: cause === "host-key"
				? t("awayHostKey")
				: cause === "hc-missing"
					? t("awayHcMissing")
					: t("awayOther", detail);
	return (
		<div className={styles.away} data-hc-machine-away={name}>
			<p>{why}</p>
			{login ? <TerminalCommand command={`hc machine login ${name}`} /> : null}
		</div>
	);
}

/** How it is reached. */
export function reachOf({ via, target, session }: Machine, t: Words): string {
	const reach = t(via ? "via" : "ssh", target);
	return session === "" ? reach : `${reach} · ${t("session", session)}`;
}

/** Its version of hc beside the one here; the last known one when it is not connected. */
export function versionOf({ state, version }: Machine, here: string, t: Words): string {
	if (state !== "connected") return t("versionLast", version, here);
	return version === here ? t("versionSame", version) : t("versionOther", version, here);
}

/** The time now, counted on while the caller shows. */
export function useNow(): number {
	const [now, setNow] = useState(Date.now);
	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), TICK_MS);
		return () => clearInterval(timer);
	}, []);
	return now;
}

function Empty({ title, children }: { readonly title: string; readonly children?: ReactNode }) {
	return (
		<EmptyState.Root data-hc-machines-empty="">
			<EmptyState.Body>
				<EmptyState.Copy>
					<EmptyState.Title level={1}>{title}</EmptyState.Title>
					{children === undefined ? null : <EmptyState.Description>{children}</EmptyState.Description>}
				</EmptyState.Copy>
			</EmptyState.Body>
		</EmptyState.Root>
	);
}
