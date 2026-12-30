// The projects above Coding's sessions and the chat behind a row. Neither one starts hc.

import {
	ErrorLine,
	NotAvailable,
	navigate,
	redirect,
	useComponent,
	useMe,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useMemo, useRef, useState } from "react";
import type { BesidePage } from "./beside.ts";
import styles from "./coding.module.css";
import { ChatAndPage } from "./coding-page.tsx";
import { ProjectList } from "./coding-rail.tsx";
import {
	agentPath,
	chatPath,
	codingTarget,
	inboxPath,
	ProjectChat,
	projectPath,
	startPath,
	TerminalDrawer,
	ThreadStart,
	terminalPath,
} from "./coding-route.ts";
import { isCommandr } from "./commandr.ts";
import { isKnownNonOwner, spaceSegments, useOnline, useOwner, useWindow } from "./hold.ts";
import { messages } from "./messages.ts";
import type { Live } from "./own.ts";
import { machineOf } from "./pages.ts";
import { placesOf } from "./places.ts";
import { projectsOf } from "./projects.ts";
import { nameOf } from "./team.ts";

/** The section has no title: no owner must take no room. */
export function Projects() {
	const owner = useOwner();
	const hold = useWindow();
	if (!owner || hold.kind !== "ready") return null;
	return <ProjectList held={hold.held} />;
}

/** Only an ill-formed piece goes back to the start. An agent can turn up after the page opens. */
export function CodingChat({ piece }: { readonly piece: readonly string[] }) {
	const me = useMe();
	const hold = useWindow();
	const online = useOnline();
	const { t } = useMessages(messages);
	const target = useMemo(() => codingTarget(piece), [piece]);
	if (target === undefined) return <Instead path={startPath} />;
	const { chat, page } = target;
	if (page === "broken") return <Instead path={chatPath(chat)} />;
	if (hold.kind === "failed") return <ErrorLine text={hold.error} />;
	if (hold.kind === "unavailable" || isKnownNonOwner(me)) return <NotAvailable />;
	if (me === undefined || hold.kind !== "ready") return <p>{t("connecting")}</p>;
	const { overview } = hold.held.data;
	const live = online && overview.kind === "live" ? overview : undefined;
	const now = live && findAgent(live, target);
	const instead = live && pathInstead(live, target, page);
	const missing = !online
		? "pageOffline"
		: overview.kind === "connecting"
			? "connecting"
			: overview.kind === "lost"
				? "lostEmpty"
				: "agentGone";
	return (
		<ChatAndPage chat={chat} live={live} now={now} page={page}>
			{instead === undefined ? (
				<OpenChat
					key={chat.join("/")}
					live={live}
					fresh={target.kind === "n"}
					missing={t(missing)}
					now={now}
					page={page}
				/>
			) : (
				<Instead path={instead} />
			)}
		</ChatAndPage>
	);
}

type Target = NonNullable<ReturnType<typeof codingTarget>>;

/** Commandr and the agent in charge of a project have the address of their project. The page beside them goes along. */
function pathInstead(live: Live, target: Target, page: BesidePage | undefined): string | undefined {
	if (target.kind === "commandr") {
		const local = projectsOf(live).filter(
			({ space, inCharge, mark }) => mark !== "endedState" && isCommandr(space) && !inCharge.address.includes("/"),
		);
		const only = local.length === 1 ? local[0] : undefined;
		if (!only || only.agents.some(({ role }) => role === "coordinator")) return inboxPath;
		return projectPath(only.space.id, page);
	}
	if (target.kind !== "t") return undefined;
	const project = projectsOf(live).find(({ inCharge }) => inCharge.address === target.id);
	return project && project.mark !== "endedState" ? projectPath(project.space.id, page) : undefined;
}

/** The agent whose chat `target` is, with its space. */
function findAgent(live: Live, target: Target) {
	if (target.kind === "t") {
		const place = placesOf(live).get(target.id);
		if (place?.terminal.group == null) return undefined;
		return { agent: place.terminal, space: place.space, before: undefined, ended: false };
	}
	if (target.kind === "p" || target.kind === "n") {
		const row = projectsOf(live).find(({ space }) => spaceSegments(space.id).join("/") === target.id);
		if (row) return { agent: row.inCharge, space: row.space, before: row.before, ended: row.mark === "endedState" };
	}
	return undefined;
}

// The key is the address of the chat, not the agent and not the page beside it. Keep the last chat through a lost
// computer or a gap in a handoff.
function OpenChat({
	live,
	now,
	missing,
	fresh,
	page,
}: {
	readonly live: Live | undefined;
	readonly now: ReturnType<typeof findAgent>;
	readonly missing: string;
	readonly fresh: boolean;
	readonly page: BesidePage | undefined;
}) {
	const Chat = useComponent(ProjectChat);
	const Drawer = useComponent(TerminalDrawer);
	const Start = useComponent(ThreadStart);
	const { t } = useMessages(messages);
	const form = useRef<HTMLDivElement>(null);
	const current = now?.ended ? undefined : now?.agent;
	const endedHere = now?.ended ? now.agent : undefined;
	const [last, setLast] = useState({ live, shown: now, agent: current, from: endedHere });
	const far = last.shown && machineOf(last.shown.agent.address);
	if (live && live !== last.live && (!far || live.terminals.some((t) => machineOf(t.address) === far))) {
		// Resume has no handoff label. Keep the offer only for the next coordinator on this page.
		const next = now && !last.shown?.ended && now.agent.address !== last.shown?.agent.address;
		const from = endedHere ?? (next ? undefined : last.from);
		setLast({ live, shown: now ?? last.shown, agent: current, from });
	}
	if (!last.shown || !last.live) return <output>{missing}</output>;
	const { agent, space, before, ended } = last.shown;
	const from = last.from && last.from.address !== agent.address ? last.from : undefined;
	if (!Chat && !fresh && !ended) return <Instead path={terminalPath(agent.address)} />;
	const machine = machineOf(agent.address);
	const shells = [...placesOf(last.live).values()]
		.filter((p) => p.space.id === space.id && p.terminal.group === null && machineOf(p.terminal.address) === machine)
		.map(({ terminal: t }) => ({ address: t.address, created: t.created, name: t.name || t.program }));
	const chat = Chat && (
		<Chat
			address={agent.address}
			before={before ?? (from && { address: from.address, terminal: String(from.created), name: nameOf(from) })}
			current={now !== undefined}
			ended={ended}
			name={nameOf(agent)}
			program={agent.program}
			role={agent.role}
			space={space.name}
			terminal={agent.created ? String(agent.created) : ""}
		/>
	);
	const hasForm = fresh || ended;
	return (
		<div className={styles.screen}>
			{!now && <output>{missing}</output>}
			{/* The chat keeps its place in the tree when the project ends: the person can be at work in it. */}
			<div className={hasForm ? styles.start : styles.alone} ref={form}>
				{hasForm && <h2>{fresh ? t("newIn", space.name) : `${space.name} · ${t("endedState")}`}</h2>}
				{!fresh && chat}
				{hasForm &&
					(!Start ? (
						<NotAvailable />
					) : (
						now && (
							<Start
								space={space.id}
								name={space.name}
								machine={machine ?? null}
								folder={agent.folder}
								hasCoordinator={!ended}
								{...(!fresh && agent.resume && { resume: agent.resume })}
								onStarted={(address) => {
									if (fresh && form.current) navigate(agentPath(address, page));
								}}
							/>
						)
					))}
			</div>
			{Drawer && !fresh && <Drawer space={space.id} {...(last.agent && { agent: last.agent })} shells={shells} />}
		</div>
	);
}

function Instead({ path }: { readonly path: string }) {
	useEffect(() => redirect(path), [path]);
	return null;
}
