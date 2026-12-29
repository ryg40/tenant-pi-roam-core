// The form for a new space with an agent: the machine, the folder, the agent, and its model and thinking level.

import { Button } from "@earendil-works/elanor-react";
import { ErrorLine, PickRow, RowList, useMessages, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import type { LiveBoard } from "./board.ts";
import { type HeldStart, LastAgent } from "./hold.ts";
import { messages } from "./messages.ts";
import { newSpaceOrder } from "./own.ts";
import {
	ChoiceOf,
	DEFAULT,
	FolderRows,
	foldersOn,
	isAway,
	MachineRows,
	ProgramNotes,
	Unanswered,
	usePrograms,
	useStartCall,
} from "./start-parts.tsx";
import styles from "./start-view.module.css";

/** The form. `machine`: the one that is chosen at first. `onStarted` gets the address of the agent's terminal. */
export function AgentForm({
	held,
	board,
	machine: first,
	onStarted,
}: {
	readonly held: HeldStart;
	readonly board: LiveBoard;
	readonly machine: string | null;
	readonly onStarted: (address: string) => void;
}) {
	const { t } = useMessages(messages);
	const call = useStartCall(held, onStarted);
	const [machine, setMachine] = useState(first);
	const cannotStart = isAway(board, machine);
	/** The first one of the list when the machine was chosen: it stays also when the list changes. */
	const [folder, setFolder] = useState(() => foldersOn(board, first)[0]!);
	const [typed, setTyped] = useState<string>();
	const [lastAgent] = usePageSlot(LastAgent);
	/** `undefined`: the owner chose none here, so it is the last one, or the first of the machine. */
	const [picked, setPicked] = useState<string>();
	const [model, setModel] = useState(DEFAULT);
	const [level, setLevel] = useState(DEFAULT);
	const { programs, check } = usePrograms(held, machine);
	const agents = programs?.kind === "read" ? programs.programs : [];
	const agent =
		picked === undefined
			? (agents.find(({ id }) => id === lastAgent) ?? agents[0])
			: agents.find(({ id }) => id === picked);
	const pickAgent = (id: string | undefined) => {
		setPicked(id);
		setModel(DEFAULT);
		setLevel(DEFAULT);
	};

	const start = () => {
		if (call.pending || cannotStart || agent === undefined) return;
		void call.send(
			newSpaceOrder({
				machine,
				// Only a path that the owner typed: the name of a real folder can end with a space.
				folder: typed === undefined ? folder : typed.trim(),
				program: agent.id,
				model: model === DEFAULT ? null : model,
				level: level === DEFAULT ? null : level,
			}),
		);
	};

	if (call.open !== null && !call.pending) return <Unanswered board={board} call={call} order={call.open} />;
	return (
		<form
			className={styles.form}
			data-hc-start-agent=""
			onSubmit={(event) => {
				event.preventDefault();
				start();
			}}
		>
			<RowList data={{ "data-tenant-list": "" }}>
				<MachineRows
					board={board}
					machine={machine}
					onPick={(value) => {
						setMachine(value);
						setFolder(foldersOn(board, value)[0]!);
						setTyped(undefined);
						pickAgent(undefined);
					}}
				/>
				<FolderRows
					folder={folder}
					folders={foldersOn(board, machine)}
					onFolder={setFolder}
					onTyped={setTyped}
					typed={typed}
				/>
				<PickRow
					data={{ "data-hc-start-program": "" }}
					label={t("agent")}
					onPick={pickAgent}
					options={agents.map(({ id, name }) => ({ value: id, label: name }))}
					placeholder={programs === undefined ? t("checking") : agents.length === 0 ? t("noAgents") : t("gone")}
					value={agent?.id ?? ""}
				/>
				<ProgramNotes check={check} programs={programs} />
				<ChoiceOf hook="model" label={t("model")} onPick={setModel} value={model} values={agent?.models ?? []} />
				<ChoiceOf hook="level" label={t("level")} onPick={setLevel} value={level} values={agent?.levels ?? []} />
			</RowList>
			<ErrorLine
				text={call.refusal === undefined ? undefined : t("refusal", call.refusal.why, call.refusal.detail)}
			/>
			<div className={styles.submit}>
				<Button
					data-hc-start-submit=""
					disabled={cannotStart || agent === undefined}
					pending={call.pending}
					type="submit"
				>
					{t("start")}
				</Button>
			</div>
		</form>
	);
}
