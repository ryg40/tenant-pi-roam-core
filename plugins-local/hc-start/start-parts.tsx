// What the start form and the sheet for a space with an agent share: the send of an order and what shows while it has no
// answer, and the rows for the machine, the folder and the program.

import { Button, Notice } from "@earendil-works/elanor-react";
import {
	ErrorLine,
	InputRow,
	PickRow,
	RowNote,
	useAction,
	useMessages,
	usePageSlot,
} from "@earendil-works/pi-roam/v1/web";
import { type Ref, useEffect, useEffectEvent, useState } from "react";
import type { LiveBoard } from "./board.ts";
import { type HeldStart, LastAgent, OpenOrder, type Refusal } from "./hold.ts";
import { messages, type Words } from "./messages.ts";
import type { Programs, StartOrder } from "./own.ts";
import styles from "./start-view.module.css";

/** The values of the choices that are no id: no id of Herdr or of a program is one of them. */
const HERE = "/here";
const OTHER = "/other";
export const DEFAULT = "/default";

/** The sends of one form. */
export type StartCall = {
	/** The order without an answer: while there is one, only it can be sent. */
	readonly open: StartOrder | null;
	readonly drop: () => void;
	readonly pending: boolean;
	/** Why the last send started nothing, or that nobody knows it. */
	readonly refusal: Refusal | undefined;
	readonly send: (order: StartOrder) => Promise<void>;
};

/** Sends the orders of the owner. Each keeps its id until an answer came: sent again after a lost link, it starts nothing twice. */
export function useStartCall(held: HeldStart, onStarted: (address: string) => void): StartCall {
	const action = useAction(held);
	const [open, setOpen] = usePageSlot(OpenOrder);
	const [, setLastAgent] = usePageSlot(LastAgent);
	const [refusal, setRefusal] = useState<Refusal>();
	const send = async (order: StartOrder) => {
		const result = await action.run((ctx) => {
			// Only here: a second press at the same moment is not sent, and must not take the place of the first order.
			setRefusal(undefined);
			setOpen(order);
			return held.plain.start(order, ctx);
		});
		if (result.kind !== "done") return;
		// Another form can have dropped this order meanwhile, and sent one that still waits.
		const settle = () => setOpen((now) => (now?.id === order.id ? null : now));
		if (result.value.kind === "started") {
			settle();
			if (order.program !== "shell") setLastAgent(order.program);
			onStarted(result.value.address);
			return;
		}
		if (result.value.why !== "unknown") settle();
		setRefusal(result.value);
	};
	return { open, drop: () => setOpen(null), pending: action.pending, refusal, send };
}

/** The order that has no answer, and the way to send it again. It names its place: the form may be open for another one. */
export function Unanswered({
	order,
	call,
	board,
	onDrop,
	ref,
}: {
	readonly order: StartOrder;
	readonly call: StartCall;
	readonly board: LiveBoard;
	/** The owner leaves the order. */
	readonly onDrop?: () => void;
	readonly ref?: Ref<HTMLDivElement>;
}) {
	const { t } = useMessages(messages);
	const { pending, refusal, send, drop } = call;
	return (
		<div className={styles.form}>
			<Notice.Root data-hc-start-unknown="" ref={ref} semantic="warning">
				<Notice.Icon />
				<Notice.Title>{t("noAnswer", placeOf(order, board, t))}</Notice.Title>
				<Notice.Actions>
					<Notice.Action data-hc-start-again="" disabled={pending} onClick={() => send(order)}>
						{t("sendAgain")}
					</Notice.Action>
					<Notice.Action
						data-hc-start-drop=""
						disabled={pending}
						onClick={() => {
							drop();
							onDrop?.();
						}}
					>
						{t("drop")}
					</Notice.Action>
				</Notice.Actions>
			</Notice.Root>
			<ErrorLine text={refusal === undefined ? undefined : t("refusal", refusal.why, "")} />
		</div>
	);
}

/** Where `order` starts, and what: names from the list, an id for what is not in it. */
function placeOf(order: StartOrder, { spaces, terminals }: LiveBoard, t: Words): string {
	const space = spaces.find(({ id }) => id === order.space);
	const tab = space?.tabs.find(({ id }) => id === order.tab);
	const beside = terminals.find(({ address }) => address === order.beside);
	return [
		...(order.machine === null ? [] : [order.machine]),
		order.space === null ? t("newSpace") : (space?.name ?? order.space),
		order.tab === null ? t("newTab") : t("tab", tab?.name ?? order.tab),
		...(order.beside === null || order.split === "auto"
			? []
			: [t(`${order.split}Of`, beside?.title ?? order.beside)]),
		order.folder,
		order.program,
	].join(" · ");
}

/** Whether `machine` is not connected now: nothing can start there. */
export function isAway(board: LiveBoard, machine: string | null): boolean {
	return machine !== null && !board.machines.some(({ name, connected }) => connected && name === machine);
}

/** The machine of a start, when there is a choice. One that is not connected is named, and cannot be chosen. */
export function MachineRows({
	board,
	machine,
	onPick,
}: {
	readonly board: LiveBoard;
	readonly machine: string | null;
	readonly onPick: (machine: string | null) => void;
}) {
	const { t } = useMessages(messages);
	if (board.machines.length === 0 && machine === null) return null;
	const machines = board.machines.filter(({ connected }) => connected);
	const away = board.machines.filter(({ connected }) => !connected);
	return (
		<>
			<PickRow
				data={{ "data-hc-start-machine": "" }}
				label={t("machine")}
				onPick={(value) => onPick(value === HERE ? null : value)}
				options={[
					{ value: HERE, label: t("thisMachine", board.here) },
					...machines.map(({ name }) => ({ value: name, label: name })),
				]}
				placeholder={t("gone")}
				value={isAway(board, machine) ? "" : (machine ?? HERE)}
			/>
			{away.length === 0 ? null : <RowNote>{t("notConnected", away.map(({ name }) => name).join(", "))}</RowNote>}
		</>
	);
}

/** The folders to offer on `machine`: `first`, then those of its spaces and terminals, then the home folder. */
export function foldersOn(
	{ spaces, terminals }: LiveBoard,
	machine: string | null,
	first: readonly string[] = [],
): readonly string[] {
	const known = [...spaces, ...terminals].filter((one) => one.machine === machine).map(({ folder }) => folder);
	return [...new Set([...first, ...known, "~"])].filter((folder) => folder !== "");
}

/** The folder of a start: one of `folders`, or a typed one. The chosen one stays in the list when its space ends. */
export function FolderRows({
	folders,
	folder,
	typed,
	onFolder,
	onTyped,
}: {
	readonly folders: readonly string[];
	/** The one that is chosen in the list. */
	readonly folder: string;
	/** What the owner typed; `undefined`: they chose one of the list. */
	readonly typed: string | undefined;
	readonly onFolder: (folder: string) => void;
	readonly onTyped: (typed: string | undefined) => void;
}) {
	const { t } = useMessages(messages);
	const offered = folders.includes(folder) ? folders : [folder, ...folders];
	return (
		<>
			<PickRow
				data={{ "data-hc-start-folder": "" }}
				label={t("folder")}
				onPick={(value) => {
					if (value !== OTHER) onFolder(value);
					onTyped(value === OTHER ? (typed ?? folder) : undefined);
				}}
				options={[...offered.map((one) => ({ value: one, label: one })), { value: OTHER, label: t("otherFolder") }]}
				value={typed === undefined ? folder : OTHER}
			/>
			{typed === undefined ? null : (
				<InputRow
					data={{ "data-hc-start-path": "" }}
					label={t("folderPath")}
					onChange={onTyped}
					placeholder={t("folderHint")}
					value={typed}
				/>
			)}
		</>
	);
}

/** What the owner must know about the list of the programs; nothing when all is well. */
export function ProgramNotes({
	programs,
	check,
}: {
	readonly programs: Programs | undefined;
	readonly check: () => void;
}) {
	const { t } = useMessages(messages);
	if (programs?.kind === "failed")
		return (
			<RowNote
				end={
					<Button data-hc-start-check="" density="compact" hierarchy="tertiary" onClick={check} type="button">
						{t("checkAgain")}
					</Button>
				}
			>
				{t("notChecked", programs.detail)}
			</RowNote>
		);
	return programs === undefined || programs.left.length === 0 ? null : (
		<RowNote>{t("leftOut", programs.left.join(", "))}</RowNote>
	);
}

/** One of the program's own choices; nothing when it has none. */
export function ChoiceOf({
	hook,
	label,
	values,
	value,
	onPick,
}: {
	readonly hook: "model" | "level";
	readonly label: string;
	readonly values: readonly string[];
	readonly value: string;
	readonly onPick: (value: string) => void;
}) {
	const { t } = useMessages(messages);
	if (values.length === 0) return null;
	return (
		<PickRow
			data={{ [`data-hc-start-${hook}`]: "" }}
			label={label}
			onPick={onPick}
			options={[{ value: DEFAULT, label: t("default") }, ...values.map((one) => ({ value: one, label: one }))]}
			value={values.includes(value) ? value : DEFAULT}
		/>
	);
}

/** The installed programs of `machine`; `undefined` while they are checked. */
export function usePrograms(held: HeldStart, machine: string | null) {
	const action = useAction(held);
	const [read, setRead] = useState<{ readonly machine: string | null; readonly programs: Programs }>();
	const load = useEffectEvent(async (gone: AbortSignal) => {
		const result = await action.overlap((ctx) => held.plain.programs({ machine }, ctx));
		// The answer of a machine that was chosen before must not take the place of this one's.
		if (gone.aborted) return;
		setRead({
			machine,
			programs: result.kind === "done" ? result.value : { kind: "failed", detail: result.error },
		});
	});
	const [asked, setAsked] = useState(0);
	// biome-ignore lint/correctness/useExhaustiveDependencies: a new machine and each `asked` are a new check.
	useEffect(() => {
		const gone = new AbortController();
		void load(gone.signal);
		return () => gone.abort();
	}, [machine, asked]);
	return {
		programs: read?.machine === machine ? read.programs : undefined,
		check: () => {
			setRead(undefined);
			setAsked(asked + 1);
		},
	};
}
