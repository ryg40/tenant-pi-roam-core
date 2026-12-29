// The first message of a project thread. The page supplies the project and opens the terminal that started.

import { Button, TextArea } from "@earendil-works/elanor-react";
import { int, nullable, obj, type Static, str, union } from "@earendil-works/pi-roam/v1";
import {
	ActionRow,
	type Command,
	ErrorLine,
	NotAvailable,
	PickRow,
	plugin,
	RowList,
	RowNote,
	slotOf,
	TerminalIcon,
	useHeld,
	useHost,
	useKeyMatch,
	useMessages,
	usePageSlot,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { type HeldActions, NO_STATE, useOnline, useOwner, useTerminalPath } from "./hold.ts";
import { Empty, useBoard } from "./live.tsx";
import { messages } from "./messages.ts";
import { HcStartActions, newSpaceId, newSpaceOrder } from "./own.ts";
import { hcStartPlugin } from "./plugin.ts";
import { ChoiceOf, DEFAULT, isAway, ProgramNotes, Unanswered, usePrograms, useStartCall } from "./start-parts.tsx";
import styles from "./start-view.module.css";

/** A project of the page. An empty space starts a new project. */
export type ThreadProps = {
	readonly space: string;
	readonly name: string;
	readonly machine: string | null;
	readonly folder: string;
	readonly hasCoordinator: boolean;
	/** Configured program id and session. For Pi, give the absolute session file path: an id can ask to fork. */
	readonly resume?: { readonly program: string; readonly session: string };
	readonly onStarted: (address: string) => void;
};

const webPlugin = plugin(hcStartPlugin.name);
export const ThreadStart = webPlugin.component<ThreadProps>("thread-start");

/** Enter belongs to the message box alone. */
export const StartThread: Command = {
	id: hcStartPlugin.id("start-thread"),
	title: messages.message("startThread"),
	keys: ["enter"],
};

const Choice = { program: str(), model: nullable(str()) };
const Last = webPlugin.pageSlot("thread-choice", {
	initial: null,
	stored: { version: 1, schema: nullable(obj(Choice)) },
});
const Starting = obj({ ...Choice, message: str(), address: str(), id: str(), created: nullable(int()) });
const Notice = webPlugin.pageSlot<Pick<Static<typeof Starting>, "address" | "created"> | null>("start-notice", {
	initial: null,
});
const Draft = webPlugin.pageSlot("first-message", {
	initial: "",
	stored: { version: 1, schema: union([str(), Starting]), evict: "last" },
});

/** The draft, unanswered order and wait belong to the project, even when the page drops `resume`. */
export function ThreadStartView(props: ThreadProps) {
	const { t } = useMessages(messages);
	const actions = useHeld(HcStartActions, useOwner() ? {} : undefined, NO_STATE);
	if (!useOnline()) return <Empty title={t("pageOffline")} />;
	if (actions.kind === "loading") return <Empty title={t("reading")} />;
	if (actions.kind === "failed") return <ErrorLine text={actions.error} />;
	if (actions.kind === "unavailable") return <NotAvailable />;
	const part = props.space || JSON.stringify([props.machine, props.folder]);
	return <ThreadForm {...props} held={actions.held} key={part} part={part} />;
}

function ThreadForm({
	space,
	name,
	machine,
	folder,
	hasCoordinator,
	resume,
	onStarted,
	held,
	part,
}: ThreadProps & { readonly held: HeldActions; readonly part: string }) {
	const { t } = useMessages(messages);
	const host = useHost();
	const isStart = useKeyMatch(StartThread);
	const [draft, setDraft] = usePageSlot(Draft, part);
	const waiting = typeof draft !== "string";
	const message = waiting ? draft.message : draft;
	const [notice, setNotice] = usePageSlot(Notice, part);
	const seen = useRef<string>(undefined);
	const terminalPath = useTerminalPath();
	const [choice, setChoice] = useState(() => (waiting ? draft : slotOf(host, Last, space).read()));
	const { programs, check } = usePrograms(held, machine);
	const agents = programs?.kind === "read" ? programs.programs.filter((one) => one.thread) : [];
	const selected = agents.find(({ id }) => id === (resume?.program ?? choice?.program));
	const agent = resume === undefined ? (selected ?? agents[0]) : selected;
	const model =
		choice?.program === agent?.id && choice?.model && agent?.models.includes(choice.model) ? choice.model : null;
	const call = useStartCall(
		held,
		(address, { id, program, model }) => {
			seen.current = id;
			setDraft((now) => (now === message ? { message, address, id, program, model, created: null } : now));
		},
		part,
	);
	const target = waiting ? draft : notice;
	const now = useBoard(!!target);
	const board = now.kind === "live" ? now.board : undefined;
	const away = board && isAway(board, machine);
	const terminal =
		target &&
		board?.terminals.find(
			({ address, created }) =>
				address === target.address && (target.created === null || created === target.created),
		);
	const stop = () => {
		if (!waiting) return;
		setNotice({ address: draft.address, created: draft.created });
		setDraft(message);
	};
	const stopWaiting = useEffectEvent(stop);
	// A program can briefly report idle on its way to the first turn. Unrelated list changes do not extend the wait.
	const idle = waiting && !away && terminal?.turn === 0 && terminal.state === "idle";
	useEffect(() => {
		if (!idle) return;
		const timer = setTimeout(stopWaiting, 5_000);
		return () => clearTimeout(timer);
	}, [idle]);
	useEffect(() => {
		if (!waiting || !board || away || slotOf(host, Draft, part).read() !== draft) return;
		// terminal.run answers before the list changes. Only a terminal we saw can have disappeared.
		if (terminal && (terminal.turn > 0 || ["working", "done", "error"].includes(terminal.state))) {
			const project = space || (machine === null ? "" : `${machine}/`) + newSpaceId(draft);
			slotOf(host, Last, project).set({ program: draft.program, model: draft.model });
			setDraft("");
			// Opening New again after the agent worked must not take the person to the old chat.
			if (seen.current === draft.id) onStarted(draft.address);
		} else if (terminal?.plainShell || (!terminal && draft.created !== null)) {
			stopWaiting();
		} else if (terminal) {
			if (terminal.turn === 0 && ["", "idle", "blocked"].includes(terminal.state)) seen.current = draft.id;
			if (draft.created === null) setDraft({ ...draft, created: terminal.created });
		}
	}, [waiting, board, away, host, part, draft, terminal, space, machine, setDraft, onStarted]);
	const pending = call.pending || waiting;
	const ready = !!message.trim() && !away && !pending && call.open === null && agent !== undefined;
	const start = () => {
		if (!ready) return;
		setNotice(null);
		const coordinator = resume !== undefined || !hasCoordinator;
		void call.send({
			...newSpaceOrder({ machine, folder, program: agent.id, model, level: null }),
			space: space || null,
			name: coordinator ? "coordinator" : "agent",
			thread: { message, session: resume?.session ?? null, coordinatorOf: coordinator ? name : null },
		});
	};

	const link =
		target && terminalPath && (waiting || terminal) ? (
			<RowList data={{ "data-tenant-list": "" }}>
				<ActionRow Icon={TerminalIcon} href={terminalPath(target.address)} label={t("openTerminal")} />
			</RowList>
		) : null;
	return (
		<div className={styles.form} data-hc-thread-start="">
			<TextArea
				aria-label={t("firstMessage")}
				onKeyDown={(event) => {
					// On a touch screen Enter adds a line, as in the chat box (`hc-chat/composer.tsx`, `TOUCH`).
					if (matchMedia("(pointer: coarse)").matches) return;
					if (event.nativeEvent.isComposing || !isStart(event.nativeEvent)) return;
					event.preventDefault();
					if (!event.repeat) start();
				}}
				onValueChange={setDraft}
				placeholder={t("firstMessage")}
				readOnly={pending || call.open !== null}
				rows={4}
				value={message}
			/>
			{target && now.kind === "none" && now.why}
			{waiting ? (
				<>
					<RowNote
						end={
							<Button density="compact" hierarchy="secondary" onClick={stop}>
								{t("stopWaiting")}
							</Button>
						}
					>
						{t("waitingForAgent", draft.address)}
					</RowNote>
					{link}
					<ErrorLine text={away ? t("refusal", "machine", machine!) : undefined} />
				</>
			) : call.open !== null && !call.pending ? (
				<Unanswered call={call} order={call.open} project={name} />
			) : (
				<>
					<RowList data={{ "data-tenant-list": "" }}>
						<PickRow
							data={{ "data-hc-start-program": "" }}
							label={t("program")}
							onPick={resume || pending ? undefined : (program) => setChoice({ program, model: null })}
							options={agents.map(({ id, name }) => ({ value: id, label: name }))}
							placeholder={
								programs === undefined
									? t("checking")
									: resume === undefined
										? t("noAgents")
										: t("refusal", "program", resume.program)
							}
							value={agent?.id ?? ""}
						/>
						<ProgramNotes check={check} programs={programs} />
						<ChoiceOf
							hook="model"
							label={t("model")}
							onPick={(value) => setChoice({ program: agent!.id, model: value === DEFAULT ? null : value })}
							value={model ?? DEFAULT}
							values={agent?.models ?? []}
						/>
					</RowList>
					<ErrorLine
						text={
							away
								? t("refusal", "machine", machine!)
								: notice && board
									? terminal
										? t(terminal.plainShell ? "programEnded" : "stillRuns", notice.address)
										: t("refusal", "gone", notice.address)
									: call.refusal && t("refusal", call.refusal.why, call.refusal.detail)
						}
					/>
					{link}
					<div className={styles.submit}>
						<Button data-hc-start-submit="" disabled={!ready} onClick={start} pending={pending}>
							{resume === undefined ? t("startThread") : t("resume")}
						</Button>
					</div>
				</>
			)}
		</div>
	);
}
