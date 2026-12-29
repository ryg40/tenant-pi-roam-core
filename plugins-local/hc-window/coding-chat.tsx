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
import { useEffect, useRef, useState } from "react";
import styles from "./coding.module.css";
import { ProjectList } from "./coding-rail.tsx";
import {
	agentPath,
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
	const target = codingTarget(piece);
	if (target === undefined) return <Instead path={startPath} />;
	if (hold.kind === "failed") return <ErrorLine text={hold.error} />;
	if (hold.kind === "unavailable" || isKnownNonOwner(me)) return <NotAvailable />;
	if (me === undefined || hold.kind !== "ready") return <p>{t("connecting")}</p>;
	const { overview } = hold.held.data;
	const live = online && overview.kind === "live" ? overview : undefined;
	if (target.kind === "commandr" && live !== undefined) {
		const local = projectsOf(live).filter(
			({ space, inCharge, mark }) => mark !== "endedState" && isCommandr(space) && !inCharge.address.includes("/"),
		);
		const only = local.length === 1 ? local[0] : undefined;
		if (!only || only.agents.some(({ role }) => role === "coordinator")) return <Instead path={inboxPath} />;
		return <Instead path={projectPath(only.space.id)} />;
	}
	if (target.kind === "t" && live) {
		const project = projectsOf(live).find(({ inCharge }) => inCharge.address === target.id);
		if (project && project.mark !== "endedState") return <Instead path={projectPath(project.space.id)} />;
	}
	const missing = !online
		? "pageOffline"
		: overview.kind === "connecting"
			? "connecting"
			: overview.kind === "lost"
				? "lostEmpty"
				: "agentGone";
	return (
		<OpenChat
			key={piece.join("/")}
			live={live}
			fresh={target.kind === "n"}
			missing={t(missing)}
			now={live && findAgent(live, target)}
		/>
	);
}

function findAgent(live: Live, target: NonNullable<ReturnType<typeof codingTarget>>) {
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

// The key is the page's address, not the agent. Keep the last chat through a lost computer or a gap in a handoff.
function OpenChat({
	live,
	now,
	missing,
	fresh,
}: {
	readonly live: Live | undefined;
	readonly now: ReturnType<typeof findAgent>;
	readonly missing: string;
	readonly fresh: boolean;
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
	return (
		<div className={styles.screen}>
			{!now && <output>{missing}</output>}
			{fresh || ended ? (
				<div className={styles.start} ref={form}>
					<h2>{fresh ? t("newIn", space.name) : `${space.name} · ${t("endedState")}`}</h2>
					{!fresh && chat}
					{!Start ? (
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
									if (fresh && form.current) navigate(agentPath(address));
								}}
							/>
						)
					)}
				</div>
			) : (
				chat
			)}
			{Drawer && !fresh && <Drawer space={space.id} {...(last.agent && { agent: last.agent })} shells={shells} />}
		</div>
	);
}

function Instead({ path }: { readonly path: string }) {
	useEffect(() => redirect(path), [path]);
	return null;
}
