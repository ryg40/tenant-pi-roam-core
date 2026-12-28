// The form of a new terminal: where, in which folder, and what runs. Each start of the owner has one id, which stays
// until an answer came: sent again after a lost link, it starts nothing twice.

import { Button, Notice } from "@earendil-works/elanor-react";
import {
	ErrorLine,
	InputRow,
	navigate,
	PickRow,
	RowList,
	RowNote,
	useAction,
	useMessages,
	usePageSlot,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { LiveBoard } from "./board.ts";
import { freshOrderId, type HeldStart, isInUse, LastChoice, OpenOrder, type Refusal, useTerminalPath } from "./hold.ts";
import { messages, type Words } from "./messages.ts";
import type { Programs, StartOrder } from "./own.ts";
import styles from "./start-view.module.css";

/** The values of the choices that are no id: no id of Herdr or of a program is one of them. */
const HERE = "/here";
const NEW = "/new";
const OTHER = "/other";
const DEFAULT = "/default";

const SIDES = ["auto", "right", "down"] as const;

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
	const action = useAction(held);
	const [stored, setLast] = usePageSlot(LastChoice);
	/** The given folder holds until the owner chooses a machine. */
	const [isGiven, setIsGiven] = useState(given !== undefined);
	const last = isGiven && stored.machine !== null ? { ...stored, machine: null, space: null } : stored;
	const [tab, setTab] = useState(at?.tab ?? NEW);
	const [split, setSplit] = useState<StartOrder["split"]>("auto");
	/** `undefined`: the folder of the space. */
	const [folder, setFolder] = useState<string>();
	const [typed, setTyped] = useState(given);
	const [model, setModel] = useState(DEFAULT);
	const [level, setLevel] = useState(DEFAULT);
	const [name, setName] = useState("");
	const [refusal, setRefusal] = useState<Refusal>();
	const terminalPath = useTerminalPath();
	/** The terminal of the last start, when its page did not open. */
	const [started, setStarted] = useState<string>();
	/** What the form draws now. */
	const shown = useRef<HTMLElement>(null);
	const drawn = (element: HTMLElement | null) => {
		shown.current = element;
	};
	/** While an order has no answer, only it can be sent. */
	const [open, setOpen] = usePageSlot(OpenOrder);

	const machines = board.machines.filter(({ connected }) => connected);
	const away = board.machines.filter(({ connected }) => !connected);
	// A chosen place that is no longer there stays chosen, and hc's side refuses it: the start never goes elsewhere.
	const { machine } = at ?? last;
	const machineGone = machine !== null && !machines.some((one) => one.name === machine);
	const spaces = board.spaces.filter((space) => space.machine === machine);
	const spaceId = at?.space ?? last.space ?? spaces[0]?.id ?? NEW;
	const space = spaces.find(({ id }) => id === spaceId);
	const inTab = space?.tabs.find(({ id }) => id === tab);
	const { programs, check } = usePrograms(held, machine);
	const program = programs?.kind === "read" ? programs.programs.find(({ id }) => id === last.program) : undefined;
	const folders = [
		...new Set([
			...(at === undefined ? [] : [at.folder]),
			...(space === undefined ? [] : [space.folder]),
			...board.terminals.filter((one) => one.space === space?.id).map((one) => one.folder),
			...spaces.map((one) => one.folder),
			...board.terminals.filter((one) => one.machine === machine).map((one) => one.folder),
			// The home folder; its name is known on this machine only.
			...(machine === null ? ["~"] : []),
		]),
	].filter((one) => one !== "");
	const path = typed ?? folder ?? folders[0] ?? "";

	const send = async (order: StartOrder) => {
		setRefusal(undefined);
		setStarted(undefined);
		setOpen(order);
		const result = await action.run((ctx) => held.plain.start(order, ctx));
		if (result.kind !== "done") return;
		// Another form can have dropped this order meanwhile, and sent one that still waits.
		const settle = () => setOpen((now) => (now?.id === order.id ? null : now));
		if (result.value.kind === "started") {
			settle();
			const { address } = result.value;
			if (onStarted !== undefined) onStarted(address);
			else if (terminalPath === undefined || !isInUse(shown.current)) setStarted(address);
			else navigate(terminalPath(address));
			return;
		}
		if (result.value.why !== "unknown") settle();
		setRefusal(result.value);
	};
	const start = () =>
		send({
			id: freshOrderId(),
			machine,
			space: spaceId === NEW ? null : spaceId,
			tab: tab === NEW ? null : tab,
			split: at?.beside?.side ?? split,
			beside: at?.beside?.address ?? null,
			// Only a path that the owner typed: the name of a real folder can end with a space.
			folder: typed === undefined || typed === given ? path : path.trim(),
			program: last.program,
			model: model === DEFAULT ? null : model,
			level: level === DEFAULT ? null : level,
			name: tab === NEW ? name.trim() : "",
		});

	// The form may be open for another place than that of the order that waits, so the order names its own.
	if (open !== null && !action.pending)
		return (
			<div className={styles.form}>
				<Notice.Root data-hc-start-unknown="" ref={drawn} semantic="warning">
					<Notice.Icon />
					<Notice.Title>{t("noAnswer", placeOf(open, board, t))}</Notice.Title>
					<Notice.Actions>
						<Notice.Action data-hc-start-again="" onClick={() => send(open)}>
							{t("sendAgain")}
						</Notice.Action>
						<Notice.Action data-hc-start-drop="" onClick={() => setOpen(null)}>
							{t("drop")}
						</Notice.Action>
					</Notice.Actions>
				</Notice.Root>
				<ErrorLine text={refusal === undefined ? undefined : t("refusal", refusal.why, "")} />
			</div>
		);
	return (
		<form
			className={styles.form}
			data-hc-start-form=""
			onSubmit={(event) => {
				event.preventDefault();
				if (!action.pending) void start();
			}}
			ref={drawn}
		>
			<RowList data={{ "data-tenant-list": "" }}>
				{at !== undefined || (board.machines.length === 0 && machine === null) ? null : (
					<PickRow
						data={{ "data-hc-start-machine": "" }}
						label={t("machine")}
						onPick={(value) => {
							setLast({ ...last, machine: value === HERE ? null : value, space: null });
							setTab(NEW);
							setModel(DEFAULT);
							setLevel(DEFAULT);
							setFolder(undefined);
							setTyped(undefined);
							setIsGiven(false);
						}}
						options={[
							{ value: HERE, label: t("thisMachine", board.here) },
							...machines.map((one) => ({ value: one.name, label: one.name })),
						]}
						placeholder={t("gone")}
						value={machineGone ? "" : (machine ?? HERE)}
					/>
				)}
				{at !== undefined || away.length === 0 ? null : (
					<RowNote>{t("notConnected", away.map((one) => one.name).join(", "))}</RowNote>
				)}
				{at === undefined ? (
					<PickRow
						data={{ "data-hc-start-space": "" }}
						label={t("space")}
						onPick={(value) => {
							setLast({ ...last, machine, space: value });
							setTab(NEW);
							setFolder(undefined);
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
				<PickRow
					data={{ "data-hc-start-folder": "" }}
					label={t("folder")}
					onPick={(value) => {
						setFolder(value === OTHER ? undefined : value);
						setTyped(value === OTHER ? path : undefined);
					}}
					options={[
						...folders.map((one) => ({ value: one, label: one })),
						{ value: OTHER, label: t("otherFolder") },
					]}
					value={typed === undefined && path !== "" ? path : OTHER}
				/>
				{typed === undefined && path !== "" ? null : (
					<InputRow
						data={{ "data-hc-start-path": "" }}
						label={t("folderPath")}
						onChange={setTyped}
						placeholder={t("folderHint")}
						value={typed ?? ""}
					/>
				)}
				<PickRow
					data={{ "data-hc-start-program": "" }}
					description={programs === undefined && last.program === "shell" ? t("checking") : undefined}
					label={t("program")}
					onPick={(value) => {
						setLast({ ...last, program: value === DEFAULT ? "shell" : value });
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
					value={last.program === "shell" ? DEFAULT : (program?.id ?? "")}
				/>
				{programs?.kind === "failed" ? (
					<RowNote
						end={
							<Button
								data-hc-start-check=""
								density="compact"
								hierarchy="tertiary"
								onClick={check}
								type="button"
							>
								{t("checkAgain")}
							</Button>
						}
					>
						{t("notChecked", programs.detail)}
					</RowNote>
				) : null}
				{programs?.kind === "read" && programs.left.length > 0 ? (
					<RowNote>{t("leftOut", programs.left.join(", "))}</RowNote>
				) : null}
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
				<Button data-hc-start-submit="" pending={action.pending} type="submit">
					{t("start")}
				</Button>
			</div>
		</form>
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

/** One of the program's own choices; nothing when it has none. */
function ChoiceOf({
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
function usePrograms(held: HeldStart, machine: string | null) {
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
