// The form of a new terminal: where, in which folder, and what runs.

import { Button } from "@earendil-works/elanor-react";
import {
	ErrorLine,
	InputRow,
	navigate,
	PickRow,
	RowList,
	useMessages,
	usePageSlot,
} from "@earendil-works/pi-roam/v1/web";
import { useRef, useState } from "react";
import type { LiveBoard } from "./board.ts";
import { type HeldStart, isInUse, LastChoice, useTerminalPath } from "./hold.ts";
import { messages } from "./messages.ts";
import { freshOrderId, type StartOrder } from "./own.ts";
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

/** A new space or a new tab among the choices: no id of Herdr is this word. */
const NEW = "/new";

const SIDES = ["auto", "right", "down"] as const;

/** The space that the form shows first on `machine`. */
function firstSpaceOn({ spaces }: LiveBoard, machine: string | null): string {
	return spaces.find((space) => space.machine === machine)?.id ?? NEW;
}

/** A place that is chosen already: the form does not ask for it. */
export type Place = {
	readonly machine: string | null;
	readonly space: string;
	/** `null`: a new tab. */
	readonly tab: string | null;
	/** The terminal whose pane is split, and the side. */
	readonly beside: { readonly address: string; readonly side: "right" | "down" } | null;
	readonly folder: string;
};

/**
 * The form. `at`: the place, else the form asks for it. `folder`: one of this machine that it shows first, from the
 * page's address. `onStarted` gets the address of the new terminal, else the page of the terminal opens. The answer can take
 * 20 seconds: when the person is elsewhere by then, the form only names the terminal.
 */
export function StartForm({
	held,
	board,
	at,
	folder: given,
	onStarted,
}: {
	readonly held: HeldStart;
	readonly board: LiveBoard;
	readonly at?: Place;
	readonly folder?: string | undefined;
	readonly onStarted?: (address: string) => void;
}) {
	const { t } = useMessages(messages);
	const [stored, setLast] = usePageSlot(LastChoice);
	/** What the form shows first. A given folder is of this machine. */
	const [first] = useState(() => {
		const machine = at !== undefined ? at.machine : given !== undefined ? null : stored.machine;
		const last = stored.machine === machine ? stored.space : null;
		return { machine, space: at?.space ?? last ?? firstSpaceOn(board, machine) };
	});
	// The place and the folder stay what the owner saw, also when the list changes. A chosen place that is no longer there
	// stays chosen, and hc's side refuses it: the start never goes elsewhere.
	const [machine, setMachine] = useState(first.machine);
	const cannotStart = isAway(board, machine);
	const [spaceId, setSpaceId] = useState(first.space);
	const foldersIn = (on: string | null, of: string) => {
		const inside = board.spaces.filter(({ id }) => id === of);
		return foldersOn(board, on, [
			...(at === undefined ? [] : [at.folder]),
			...[...inside, ...board.terminals.filter((one) => one.space === of)].map((one) => one.folder),
		]);
	};
	const [tab, setTab] = useState(at?.tab ?? NEW);
	const [split, setSplit] = useState<StartOrder["split"]>("auto");
	const [folder, setFolder] = useState(() => foldersIn(first.machine, first.space)[0]!);
	const [typed, setTyped] = useState(given);
	const [model, setModel] = useState(DEFAULT);
	const [level, setLevel] = useState(DEFAULT);
	const [name, setName] = useState("");
	const terminalPath = useTerminalPath();
	/** The terminal of the last start, when its page did not open. */
	const [started, setStarted] = useState<string>();
	/** What the form draws now. */
	const shown = useRef<HTMLElement>(null);
	const drawn = (element: HTMLElement | null) => {
		shown.current = element;
	};
	const call = useStartCall(held, (address) => {
		if (onStarted !== undefined) onStarted(address);
		else if (terminalPath === undefined || !isInUse(shown.current)) setStarted(address);
		else navigate(terminalPath(address));
	});
	const { open, pending, refusal } = call;

	const spaces = board.spaces.filter((space) => space.machine === machine);
	const space = spaces.find(({ id }) => id === spaceId);
	const inTab = space?.tabs.find(({ id }) => id === tab);
	const { programs, check } = usePrograms(held, machine);
	const program = programs?.kind === "read" ? programs.programs.find(({ id }) => id === stored.program) : undefined;

	const start = () => {
		setStarted(undefined);
		return call.send({
			id: freshOrderId(),
			machine,
			space: spaceId === NEW ? null : spaceId,
			tab: tab === NEW ? null : tab,
			split: at?.beside?.side ?? split,
			beside: at?.beside?.address ?? null,
			// Only a path that the owner typed: the name of a real folder can end with a space.
			folder: typed === undefined ? folder : typed === given ? typed : typed.trim(),
			program: stored.program,
			model: model === DEFAULT ? null : model,
			level: level === DEFAULT ? null : level,
			name: tab === NEW ? name.trim() : "",
		});
	};

	if (open !== null && !pending) return <Unanswered board={board} call={call} order={open} ref={drawn} />;
	return (
		<form
			className={styles.form}
			data-hc-start-form=""
			onSubmit={(event) => {
				event.preventDefault();
				if (!pending && !cannotStart) void start();
			}}
			ref={drawn}
		>
			<RowList data={{ "data-tenant-list": "" }}>
				{at !== undefined ? null : (
					<MachineRows
						board={board}
						machine={machine}
						onPick={(value) => {
							const next = firstSpaceOn(board, value);
							setLast({ ...stored, machine: value, space: null });
							setMachine(value);
							setSpaceId(next);
							setTab(NEW);
							setModel(DEFAULT);
							setLevel(DEFAULT);
							setFolder(foldersIn(value, next)[0]!);
							setTyped(undefined);
						}}
					/>
				)}
				{at === undefined ? (
					<PickRow
						data={{ "data-hc-start-space": "" }}
						label={t("space")}
						onPick={(value) => {
							setLast({ ...stored, machine, space: value });
							setSpaceId(value);
							setTab(NEW);
							setFolder(foldersIn(machine, value)[0]!);
						}}
						options={[
							...spaces.map((one) => ({ value: one.id, label: one.name })),
							{ value: NEW, label: t("newSpace") },
						]}
						placeholder={t("gone")}
						value={spaceId === NEW ? NEW : (space?.id ?? "")}
					/>
				) : null}
				{at !== undefined || space === undefined ? null : (
					<PickRow
						data={{ "data-hc-start-place": "" }}
						label={t("place")}
						onPick={setTab}
						options={[
							{ value: NEW, label: t("newTab") },
							...space.tabs.map((one) => ({ value: one.id, label: t("besideIn", one.name) })),
						]}
						placeholder={t("gone")}
						value={tab === NEW ? NEW : (inTab?.id ?? "")}
					/>
				)}
				{at !== undefined || inTab === undefined ? null : (
					<PickRow
						data={{ "data-hc-start-split": "" }}
						label={t("split")}
						onPick={setSplit}
						options={SIDES.map((side) => ({ value: side, label: t(side) }))}
						value={split}
					/>
				)}
				<FolderRows
					folder={folder}
					folders={foldersIn(machine, spaceId)}
					onFolder={setFolder}
					onTyped={setTyped}
					typed={typed}
				/>
				<PickRow
					data={{ "data-hc-start-program": "" }}
					description={programs === undefined && stored.program === "shell" ? t("checking") : undefined}
					label={t("program")}
					onPick={(value) => {
						setLast({ ...stored, program: value === DEFAULT ? "shell" : value });
						setModel(DEFAULT);
						setLevel(DEFAULT);
					}}
					options={[
						{ value: DEFAULT, label: t("shell") },
						...(programs?.kind === "read"
							? programs.programs.map((one) => ({ value: one.id, label: one.name }))
							: []),
					]}
					placeholder={programs === undefined ? t("checking") : t("gone")}
					value={stored.program === "shell" ? DEFAULT : (program?.id ?? "")}
				/>
				<ProgramNotes check={check} programs={programs} />
				<ChoiceOf hook="model" label={t("model")} onPick={setModel} value={model} values={program?.models ?? []} />
				<ChoiceOf hook="level" label={t("level")} onPick={setLevel} value={level} values={program?.levels ?? []} />
				{tab === NEW ? (
					<InputRow
						data={{ "data-hc-start-name": "" }}
						label={t("tabName")}
						onChange={(value) => setName(value.slice(0, 64))}
						placeholder={t("tabNameHint")}
						value={name}
					/>
				) : null}
			</RowList>
			<ErrorLine text={refusal === undefined ? undefined : t("refusal", refusal.why, refusal.detail)} />
			{started === undefined ? null : <output data-hc-start-started={started}>{t("started", started)}</output>}
			<div className={styles.submit}>
				<Button data-hc-start-submit="" disabled={cannotStart} pending={pending} type="submit">
					{t("start")}
				</Button>
			</div>
		</form>
	);
}
