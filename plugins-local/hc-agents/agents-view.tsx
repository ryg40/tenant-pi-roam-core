// The Agents page: Commandr, the machines that do not answer, then the other agents in their groups. What is not
// current is not shown.

import { ButtonLink, Container, EmptyState, Heading, Notice } from "@earendil-works/elanor-react";
import {
	type AppProps,
	ErrorLine,
	ForumIcon,
	KeepIcon,
	NotAvailable,
	useLinkHref,
	useLinks,
	useMe,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useEffect, useLayoutEffect, useState } from "react";
import styles from "./agents-view.module.css";
import { useAgents, useChatPath, useOnline, useStartPath, useTerminalPath } from "./hold.ts";
import { Mark } from "./mark.tsx";
import { messages, type Words } from "./messages.ts";
import { NoticeSwitches } from "./notices.tsx";
import { type Agent, GROUPS, type Group, type Machine, type Overview } from "./own.ts";

const OVERVIEW = ["overview"] as const;

/** Where a thing that is opened inside this app goes: to its own page. */
const DEFAULTS = { kind: "default" } as const;

/** How often the page counts the times on. They show whole minutes. */
const TICK_MS = 10_000;

/** The page. */
export function AgentsView({ focus }: AppProps) {
	const links = useLinks();
	const me = useMe();
	useLayoutEffect(() => {
		if (focus !== null) links.replace(focus, DEFAULTS);
	}, [focus, links]);
	if (focus !== null) return null;
	if (me?.kind === "person" && !me.owner) return <NotAvailable />;
	return (
		<Container className={styles.page} data-hc-agents="" data-tenant-page="">
			<Shown />
			<NoticeSwitches />
		</Container>
	);
}

function Shown() {
	const agents = useAgents(OVERVIEW);
	const online = useOnline();
	const { t } = useMessages(messages);
	if (!online) return <Empty title={t("pageOffline")} />;
	switch (agents.kind) {
		case "loading":
			return null;
		case "ready":
			return <OverviewShown overview={agents.held.data.overview} />;
		case "failed":
			return (
				<div data-semantic="negative" data-tenant-notice="">
					<ErrorLine text={agents.error} />
				</div>
			);
		case "unavailable":
			return <NotAvailable />;
	}
}

function OverviewShown({ overview }: { readonly overview: Overview }) {
	const now = useNow();
	const { t } = useMessages(messages);
	switch (overview.kind) {
		case "connecting":
			return <Empty title={t("connecting")} />;
		case "lost":
			return (
				<Empty title={t("lost")}>
					{t(overview.why)} {t("lostSince", t("time", Math.max(0, now - overview.since)))}
				</Empty>
			);
		case "live":
			return (
				<>
					<div data-tenant-head="">
						<Heading level={1} size={3}>
							{t("title")}
						</Heading>
					</div>
					<Commandr agents={overview.agents.filter((agent) => agent.commandr)} now={now} />
					{overview.machines.map((machine) =>
						machine.state === "connected" ? null : <MachineAway key={machine.name} machine={machine} />,
					)}
					{overview.agents.length === 0 ? <NoAgents /> : null}
					{GROUPS.map((group) => (
						<GroupShown
							agents={overview.agents.filter((agent) => agent.group === group && !agent.commandr)}
							group={group}
							key={group}
							now={now}
						/>
					))}
				</>
			);
	}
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

function MachineAway({ machine }: { readonly machine: Machine }) {
	const { t } = useMessages(messages);
	return (
		<Notice.Root
			data-hc-machine={machine.state}
			semantic={machine.state === "connecting" ? "information" : "warning"}
		>
			<Notice.Icon />
			<Notice.Title>
				{machineText(machine, t)}. {t("noAgentsShown")} {machine.why}
			</Notice.Title>
		</Notice.Root>
	);
}

/** The state of a machine that has no agents in the list, in words. */
export function machineText({ name, state }: Machine, t: Words): string {
	switch (state) {
		case "needs-login":
			return t("needsLogin", name);
		case "unreachable":
			return t("unreachable", name);
		default:
			return t("connectingMachine", name);
	}
}

/** The coordinator session that directs all others: always here, whatever its state, and in no group. */
function Commandr({ agents, now }: { readonly agents: readonly Agent[]; readonly now: number }) {
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	const startPath = useStartPath();
	return (
		<section className={styles.group} data-hc-commandr="" data-tenant-card="">
			<Heading data-tenant-section="" level={2} size={5}>
				{t("commandr")}
			</Heading>
			{agents.length === 0 ? (
				<p className={styles.quiet} data-tenant-empty="">
					{t("commandrNone")}{" "}
					{startPath === undefined ? null : <a href={linkHref(startPath)}>{t("commandrStart")}</a>}
				</p>
			) : (
				<ul className={styles.rows} data-tenant-list="">
					{agents.map((agent) => (
						<AgentRow agent={agent} key={agent.address} now={now} />
					))}
				</ul>
			)}
		</section>
	);
}

function GroupShown({
	group,
	agents,
	now,
}: {
	readonly group: Group;
	readonly agents: readonly Agent[];
	readonly now: number;
}) {
	const { t } = useMessages(messages);
	if (agents.length === 0) return null;
	return (
		<section className={styles.group} data-hc-group={group} data-tenant-card="">
			<Heading className={styles.groupHead} data-tenant-section="" level={2} size={5}>
				<Mark group={group} />
				{/* Only the group that the owner looks for first has the form of a state: so it stands out. */}
				<span data-tenant-state={group === "needs-you" ? "waiting" : undefined}>{t(group)}</span>{" "}
				<span className={styles.count} data-tenant-count="">
					{t("count", agents.length)}
				</span>
			</Heading>
			<ul className={styles.rows} data-tenant-list="">
				{agents.map((agent) => (
					<AgentRow agent={agent} key={agent.address} now={now} />
				))}
			</ul>
		</section>
	);
}

/** The form of the word for a state, by the group of the agent. */
const STATES = {
	"needs-you": "waiting",
	done: "done",
	working: "working",
	idle: "quiet",
} as const satisfies Readonly<Record<Group, string>>;

function AgentRow({ agent, now }: { readonly agent: Agent; readonly now: number }) {
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	const terminalPath = useTerminalPath();
	const chatPath = useChatPath();
	return (
		<li className={styles.row} data-hc-agent={agent.address}>
			<div className={styles.title}>
				{terminalPath === undefined ? (
					<span className={styles.titleText} data-tenant-title="">
						{agent.title}
					</span>
				) : (
					<a
						aria-label={t("terminal", agent.title)}
						className={styles.titleText}
						data-hc-agent-terminal=""
						data-tenant-title=""
						href={linkHref(terminalPath(agent.address))}
					>
						{agent.title}
					</a>
				)}
				{agent.pinned ? (
					<span aria-label={t("pinned")} className={styles.pin} role="img">
						<KeepIcon />
					</span>
				) : null}
				{chatPath === undefined ? null : (
					<ButtonLink
						aria-label={t("chat", agent.title)}
						className={styles.chat}
						data-hc-agent-chat=""
						density="compact"
						hierarchy="tertiary"
						href={linkHref(chatPath(agent.address))}
						iconStart={<ForumIcon />}
					/>
				)}
			</div>
			<span className={styles.time}>{agent.since === null ? "" : t("time", Math.max(0, now - agent.since))}</span>
			<span className={styles.program}>{agent.program}</span>
			{agent.commandr ? (
				// Its space is always the same one, and no group tells its state.
				<span className={styles.state}>
					<Mark group={agent.group} />
					<span data-tenant-state={STATES[agent.group]}>{t(agent.group)}</span>
				</span>
			) : (
				<span className={styles.space}>{agent.space}</span>
			)}
			<span className={styles.machine}>{agent.machine}</span>
			<span className={styles.folder} title={agent.folder}>
				{agent.folder}
			</span>
		</li>
	);
}

/** The line under the title of a page that has no agents to list. */
function NoAgents() {
	const { t } = useMessages(messages);
	return (
		<div data-tenant-card="">
			<EmptyState.Root data-hc-agents-empty="" data-tenant-empty="">
				<EmptyState.Body>
					<EmptyState.Copy>
						<EmptyState.Title level={2}>{t("none")}</EmptyState.Title>
						<EmptyState.Description>{t("noneWhat")}</EmptyState.Description>
					</EmptyState.Copy>
				</EmptyState.Body>
			</EmptyState.Root>
		</div>
	);
}

/** What stands in the place of the page while it cannot show the agents: its title is that of the page. */
function Empty({ title, children }: { readonly title: string; readonly children?: ReactNode }) {
	return (
		<EmptyState.Root data-hc-agents-empty="" data-tenant-head="">
			<EmptyState.Body>
				<EmptyState.Copy>
					<EmptyState.Title level={1}>{title}</EmptyState.Title>
					{children === undefined ? null : <EmptyState.Description>{children}</EmptyState.Description>}
				</EmptyState.Copy>
			</EmptyState.Body>
		</EmptyState.Root>
	);
}
