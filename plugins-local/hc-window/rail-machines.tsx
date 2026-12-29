// The spaces of the rail below the machine that each is on. This computer comes first, then the others in the order of
// hc, so the keys that count and step through the spaces go from top to bottom. The terminals in no space come last. Commandr is
// in none of these lists (`rail-commandr.tsx`).

import { IconButton } from "@earendil-works/elanor-react";
import { AddIcon, ChevronRightIcon, ExpandMoreIcon, useMessages, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { memo, useCallback, useMemo } from "react";
import { ActionsButton, machineActions } from "./actions-menu.tsx";
import { FoldedMachines } from "./hold.ts";
import type { Keyboard } from "./keyboard.ts";
import { messages } from "./messages.ts";
import type { Machine, Space, SpaceGit, Terminal } from "./own.ts";
import { Pill } from "./rail-common.tsx";
import styles from "./rail-machines.module.css";
import { SpaceShown } from "./rail-space.tsx";
import { type SpaceDrag, useSpaceDrag } from "./space-drag.ts";
import { EMPTY_SET, EMPTY_SPACE_MAP, EMPTY_SPACES, EMPTY_TERMINALS } from "./stable-live.ts";
import type { Ask } from "./start-dialog.ts";

/** What the "+" of a machine needs: what its entries do, and where the focus goes after its menu. */
export type Starting = {
	/** Asks `tenant.hc-start`; `undefined` without that plugin, and then there is no "+". */
	readonly onAsk: ((ask: Ask) => void) | undefined;
	readonly afterMenu: Keyboard["afterMenu"];
};

const ADD_ICON = <AddIcon />;

/** "Spaces", and the "+" for `machine` (`null`: this computer), that of the terminal in use. */
export const SpacesHead = memo(function SpacesHead({
	machine,
	current,
	...starting
}: Starting & { readonly machine: string | null; readonly current: boolean }) {
	const { t } = useMessages(messages);
	return (
		<div className={styles.head}>
			<h2 className={styles.title}>{t("railSpaces")}</h2>
			{/* The key closes an open menu when the machine changes: its entries are for the one that it names. */}
			<StartMenu {...starting} current={current} hook="new" key={machine ?? ""} machine={machine} />
		</div>
	);
});

/** The machines with their spaces, passing narrow props so untouched machines and spaces skip rendering. */
export const MachineGroups = memo(function MachineGroups({
	machines,
	spacesByMachine,
	looseSpaces,
	terminalsBySpace,
	terminalsByMachine,
	gitOf,
	opened,
	chosenSpaceId,
	activeAddress,
	closed,
	now,
	current,
	railReady,
	inPanel,
	onUse,
	onSpace,
	onFoldSpace,
	onMoveSpace,
	onAsk,
	afterMenu,
}: Starting & {
	readonly machines: readonly Machine[];
	readonly spacesByMachine: ReadonlyMap<string, readonly Space[]>;
	readonly looseSpaces: readonly Space[];
	readonly terminalsBySpace: ReadonlyMap<string, readonly Terminal[]>;
	readonly terminalsByMachine: ReadonlyMap<string, ReadonlyMap<string, readonly Terminal[]>>;
	readonly gitOf: ReadonlyMap<string, SpaceGit>;
	readonly opened: ReadonlySet<string>;
	readonly chosenSpaceId: string | undefined;
	readonly activeAddress: string;
	readonly closed: ReadonlySet<string>;
	readonly now: number;
	/** Whether the states are those of now. */
	readonly current: boolean;
	readonly railReady: boolean;
	readonly inPanel: Keyboard["inPanel"];
	readonly onUse: (address: string) => void;
	readonly onSpace: (space: Space) => void;
	readonly onFoldSpace: (spaceId: string) => void;
	readonly onMoveSpace: SpaceDrag["onMoveSpace"];
}) {
	const [folded, setFolded] = usePageSlot(FoldedMachines);
	const foldedSet = useMemo(() => new Set(folded), [folded]);
	const onFoldMachine = useCallback(
		(id: string) =>
			setFolded((before) => (before.includes(id) ? before.filter((one) => one !== id) : [...before, id])),
		[setFolded],
	);
	const group = (machine: Machine | null) => {
		const id = machine?.name ?? "";
		const spaces = spacesByMachine.get(id) ?? EMPTY_SPACES;
		const hasChosen = chosenSpaceId !== undefined && spaces.some((one) => one.id === chosenSpaceId);
		const needsActive = hasChosen && opened.has(chosenSpaceId);
		return (
			<MachineGroup
				activeAddress={needsActive ? activeAddress : undefined}
				afterMenu={afterMenu}
				chosenSpaceId={hasChosen ? chosenSpaceId : undefined}
				closed={needsActive ? closed : EMPTY_SET}
				current={current}
				gitOf={gitOf}
				inPanel={inPanel}
				key={id}
				machine={machine}
				now={now}
				onAsk={onAsk}
				onFoldMachine={onFoldMachine}
				onFoldSpace={onFoldSpace}
				onMoveSpace={onMoveSpace}
				onSpace={onSpace}
				onUse={onUse}
				open={!foldedSet.has(id)}
				opened={opened}
				railReady={railReady}
				spaces={spaces}
				terminalsBySpace={terminalsByMachine.get(id) ?? EMPTY_SPACE_MAP}
			/>
		);
	};
	return (
		<>
			{group(null)}
			{machines.map(group)}
			{looseSpaces.map((space) => {
				const chosen = space.id === chosenSpaceId;
				const open = opened.has(space.id);
				return (
					<SpaceShown
						activeAddress={open && chosen ? activeAddress : undefined}
						chosen={chosen}
						closed={open && chosen ? closed : EMPTY_SET}
						current={current}
						git={current ? gitOf.get(space.id) : undefined}
						inPanel={inPanel}
						key={space.id}
						now={open ? now : 0}
						onFold={onFoldSpace}
						onSpace={onSpace}
						onUse={onUse}
						open={open}
						railReady={railReady}
						space={space}
						terminals={terminalsBySpace.get(space.id) ?? EMPTY_TERMINALS}
					/>
				);
			})}
		</>
	);
});

const MachineGroup = memo(function MachineGroup({
	machine,
	spaces,
	terminalsBySpace,
	gitOf,
	open,
	opened,
	chosenSpaceId,
	activeAddress,
	closed,
	now,
	current,
	railReady,
	inPanel,
	onUse,
	onSpace,
	onFoldMachine,
	onFoldSpace,
	onMoveSpace,
	onAsk,
	afterMenu,
}: Starting &
	SpaceDrag & {
		readonly terminalsBySpace: ReadonlyMap<string, readonly Terminal[]>;
		readonly gitOf: ReadonlyMap<string, SpaceGit>;
		readonly opened: ReadonlySet<string>;
		readonly chosenSpaceId: string | undefined;
		readonly activeAddress: string | undefined;
		readonly closed: ReadonlySet<string>;
		readonly now: number;
		readonly railReady: boolean;
		readonly inPanel: Keyboard["inPanel"];
		readonly onUse: (address: string) => void;
		readonly onSpace: (space: Space) => void;
		readonly onFoldMachine: (machineId: string) => void;
		readonly onFoldSpace: (spaceId: string) => void;
	}) {
	const { t } = useMessages(messages);
	const id = machine?.name ?? "";
	const name = machine?.name ?? t("thisComputer");
	const state = machine?.state ?? "connected";
	const words = t(state === "connecting" ? "machine-connecting" : state);
	const fold = useCallback(() => onFoldMachine(id), [onFoldMachine, id]);
	const { listRef, drag, said, onDrag, onStep, canMove } = useSpaceDrag({
		spaces,
		current,
		open,
		onMoveSpace,
		machine,
	});
	return (
		<section aria-label={name} data-hc-machine={state}>
			<div className={styles.machine}>
				<Pill
					mark={<span aria-hidden="true" className={styles.dot} />}
					title={`${name}: ${current ? words : t("stateOld")}`}
				>
					{name}
				</Pill>
				{state === "connected" ? (
					<>
						<span className={styles.words} />
						<StartMenu
							afterMenu={afterMenu}
							current={current}
							hook={`new:${id}`}
							machine={machine?.name ?? null}
							onAsk={onAsk}
						/>
					</>
				) : (
					<span className={styles.words}>{current ? words : null}</span>
				)}
				{spaces.length === 0 ? null : (
					<IconButton
						aria-expanded={open}
						aria-label={t("foldMachine", name)}
						density="compact"
						hierarchy="tertiary"
						onClick={fold}
						title={t("foldMachine", name)}
					>
						{open ? <ExpandMoreIcon /> : <ChevronRightIcon />}
					</IconButton>
				)}
			</div>
			{open ? (
				<div
					data-end={drag?.target !== undefined && drag.target.before === null ? "" : undefined}
					data-hc-machine-spaces={id}
					ref={listRef}
				>
					{spaces.map((space) => {
						const chosen = space.id === chosenSpaceId;
						const spaceOpen = opened.has(space.id);
						return (
							<SpaceShown
								activeAddress={spaceOpen && chosen ? activeAddress : undefined}
								canMove={canMove}
								chosen={chosen}
								closed={spaceOpen && chosen ? closed : EMPTY_SET}
								current={current}
								git={current ? gitOf.get(space.id) : undefined}
								inPanel={inPanel}
								isDragged={drag?.id === space.id}
								isLanding={drag?.target !== undefined && drag.target.before === space.id}
								key={space.id}
								now={spaceOpen ? now : 0}
								onDrag={onDrag}
								onFold={onFoldSpace}
								onSpace={onSpace}
								onStep={onStep}
								onUse={onUse}
								open={spaceOpen}
								railReady={railReady}
								space={space}
								terminals={terminalsBySpace.get(space.id) ?? EMPTY_TERMINALS}
							/>
						);
					})}
				</div>
			) : null}
			<p aria-live="polite" className={styles.unseen}>
				{said}
			</p>
		</section>
	);
});

/** The "+" of `machine` (`null`: this computer) with its menu; nothing without `tenant.hc-start`. */
const StartMenu = memo(function StartMenu({
	machine,
	current,
	hook,
	onAsk,
	afterMenu,
}: Starting & { readonly machine: string | null; readonly current: boolean; readonly hook: string }) {
	const { t } = useMessages(messages);
	const name = machine ?? t("thisComputer");
	const groups = useMemo(() => [machineActions(machine, name, t)], [machine, name, t]);
	if (onAsk === undefined) return null;
	return (
		<ActionsButton
			current={current}
			finalFocus={afterMenu}
			groups={groups}
			hook={hook}
			icon={ADD_ICON}
			label={t("newOn", name)}
			onAsk={onAsk}
		/>
	);
});
