// The spaces of the rail below the machine that each is on. This computer comes first, then the others in the order of
// hc, so the keys that count and step through the spaces go from top to bottom. The terminals in no space come last. Commandr is
// in none of these lists (`rail-commandr.tsx`).

import { IconButton } from "@earendil-works/elanor-react";
import { AddIcon, ChevronRightIcon, ExpandMoreIcon, useMessages, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import {
	type KeyboardEvent,
	memo,
	type PointerEvent,
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { ActionsButton, machineActions } from "./actions-menu.tsx";
import { FoldedMachines } from "./hold.ts";
import type { Keyboard } from "./keyboard.ts";
import { messages } from "./messages.ts";
import type { Machine, Space, SpaceGit, Terminal } from "./own.ts";
import { isPrimaryMouse, PRESSING_ATTR } from "./press.ts";
import { Pill } from "./rail-common.tsx";
import styles from "./rail-machines.module.css";
import { SpaceShown } from "./rail-space.tsx";
import { DRAG_START, type DragStart, followRowDrag } from "./row-drag.ts";
import { EMPTY_SET, EMPTY_SPACE_MAP, EMPTY_SPACES, EMPTY_TERMINALS } from "./stable-live.ts";
import type { Ask } from "./start-dialog.ts";

/** Active drag inside one machine: `id` is dragged; `target` is where it lands, or `undefined` when dropping changes nothing. */
type DragState = {
	readonly id: string;
	readonly target: { readonly before: string | null } | undefined;
};

/** Fallback row height in px when layout boxes are zero (for example headless tests); half is the vertical drag threshold. */
const ROW_FALLBACK_HEIGHT = 24;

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
	readonly onMoveSpace: (machine: string | null, space: string, before: string | null) => void;
}) {
	const [folded, setFolded] = usePageSlot(FoldedMachines);
	const foldedSet = useMemo(() => new Set(folded), [folded]);
	const onFoldMachine = useCallback(
		(id: string) =>
			setFolded((before) => (before.includes(id) ? before.filter((one) => one !== id) : [...before, id])),
		[setFolded],
	);
	const localSpaces = spacesByMachine.get("") ?? EMPTY_SPACES;
	const localHasChosen = chosenSpaceId !== undefined && localSpaces.some(({ id }) => id === chosenSpaceId);
	const localNeedsActive = localHasChosen && opened.has(chosenSpaceId);
	return (
		<>
			<MachineGroup
				activeAddress={localNeedsActive ? activeAddress : undefined}
				afterMenu={afterMenu}
				chosenSpaceId={localHasChosen ? chosenSpaceId : undefined}
				closed={localNeedsActive ? closed : EMPTY_SET}
				current={current}
				gitOf={gitOf}
				inPanel={inPanel}
				machine={null}
				now={now}
				onAsk={onAsk}
				onFoldMachine={onFoldMachine}
				onFoldSpace={onFoldSpace}
				onMoveSpace={onMoveSpace}
				onSpace={onSpace}
				onUse={onUse}
				open={!foldedSet.has("")}
				opened={opened}
				railReady={railReady}
				spaces={localSpaces}
				terminalsBySpace={terminalsByMachine.get("") ?? EMPTY_SPACE_MAP}
			/>
			{machines.map((machine) => {
				const spaces = spacesByMachine.get(machine.name) ?? EMPTY_SPACES;
				const hasChosen = chosenSpaceId !== undefined && spaces.some(({ id }) => id === chosenSpaceId);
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
						key={machine.name}
						machine={machine}
						now={now}
						onAsk={onAsk}
						onFoldMachine={onFoldMachine}
						onFoldSpace={onFoldSpace}
						onMoveSpace={onMoveSpace}
						onSpace={onSpace}
						onUse={onUse}
						open={!foldedSet.has(machine.name)}
						opened={opened}
						railReady={railReady}
						spaces={spaces}
						terminalsBySpace={terminalsByMachine.get(machine.name) ?? EMPTY_SPACE_MAP}
					/>
				);
			})}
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
}: Starting & {
	/** `null`: this computer. */
	readonly machine: Machine | null;
	readonly spaces: readonly Space[];
	readonly terminalsBySpace: ReadonlyMap<string, readonly Terminal[]>;
	readonly gitOf: ReadonlyMap<string, SpaceGit>;
	readonly open: boolean;
	readonly opened: ReadonlySet<string>;
	readonly chosenSpaceId: string | undefined;
	readonly activeAddress: string | undefined;
	readonly closed: ReadonlySet<string>;
	readonly now: number;
	readonly current: boolean;
	readonly railReady: boolean;
	readonly inPanel: Keyboard["inPanel"];
	readonly onUse: (address: string) => void;
	readonly onSpace: (space: Space) => void;
	readonly onFoldMachine: (machineId: string) => void;
	readonly onFoldSpace: (spaceId: string) => void;
	readonly onMoveSpace: (machine: string | null, space: string, before: string | null) => void;
}) {
	const { t } = useMessages(messages);
	const id = machine?.name ?? "";
	const name = machine?.name ?? t("thisComputer");
	const state = machine?.state ?? "connected";
	const words = t(state === "connecting" ? "machine-connecting" : state);
	const fold = useCallback(() => onFoldMachine(id), [onFoldMachine, id]);
	const listRef = useRef<HTMLDivElement>(null);
	const [drag, setDrag] = useState<DragState>();
	const [said, setSaid] = useState("");
	const stopDrag = useRef<() => void>(undefined);
	const draggingRef = useRef<string>(undefined);
	const focusNext = useRef<string>(undefined);
	const focusedHandle = useRef<{ readonly id: string; readonly element: HTMLElement; readonly window: string | null }>(
		undefined,
	);
	useEffect(() => () => stopDrag.current?.(), []);
	useEffect(() => {
		const activeId = draggingRef.current;
		if (
			current &&
			open &&
			(activeId === undefined || (spaces.length >= 2 && spaces.some((one) => one.id === activeId)))
		)
			return;
		stopDrag.current?.();
		stopDrag.current = undefined;
		draggingRef.current = undefined;
		setDrag(undefined);
	}, [current, open, spaces]);
	useEffect(() => {
		const list = listRef.current;
		if (!open || list === null) {
			focusedHandle.current = undefined;
			return;
		}
		const onFocusIn = (event: FocusEvent) => {
			const target = event.target;
			if (target instanceof HTMLElement && target.dataset.hcSpaceHandle !== undefined) {
				focusedHandle.current = {
					id: target.dataset.hcSpaceHandle,
					element: target,
					window: target.closest("[data-hc-window]")?.getAttribute("data-hc-window") ?? null,
				};
			} else {
				focusedHandle.current = undefined;
			}
		};
		const onFocusOut = (event: FocusEvent) => {
			if (event.relatedTarget !== null) {
				focusedHandle.current = undefined;
				return;
			}
			// Keep the record through a synchronous reorder commit; clear once the turn ends if focus stayed on body.
			queueMicrotask(() => {
				if (document.activeElement === document.body || document.activeElement === null)
					focusedHandle.current = undefined;
			});
		};
		list.addEventListener("focusin", onFocusIn);
		list.addEventListener("focusout", onFocusOut);
		return () => {
			list.removeEventListener("focusin", onFocusIn);
			list.removeEventListener("focusout", onFocusOut);
			focusedHandle.current = undefined;
		};
	}, [open]);
	// Restore handle focus when a reorder (refusal rollback or remote move) blurs the moved node to `document.body`
	// in Chromium, unless the window has switched terminal or a press-to-switch is under way.
	useLayoutEffect(() => {
		const target = focusNext.current;
		if (target !== undefined) {
			focusNext.current = undefined;
			const handles = listRef.current?.querySelectorAll<HTMLElement>("[data-hc-space-handle]") ?? [];
			[...handles].find((one) => one.dataset.hcSpaceHandle === target)?.focus({ preventScroll: false });
			return;
		}
		const saved = focusedHandle.current;
		if (saved === undefined) return;
		const currentWindow = listRef.current?.closest("[data-hc-window]")?.getAttribute("data-hc-window") ?? null;
		if (
			!spaces.some((one) => one.id === saved.id) ||
			!saved.element.isConnected ||
			!listRef.current?.contains(saved.element) ||
			currentWindow !== saved.window
		) {
			focusedHandle.current = undefined;
			return;
		}
		if (
			(document.activeElement === document.body || document.activeElement === null) &&
			document.querySelector(`[${PRESSING_ATTR}]`) === null
		) {
			saved.element.focus({ preventScroll: true });
		}
	}, [spaces]);
	const move = (spaceId: string, before: string | null) => {
		const at = spaces.findIndex((one) => one.id === spaceId);
		if (at < 0 || before === spaceId || before === (spaces[at + 1]?.id ?? null)) return;
		const others = spaces.filter((one) => one.id !== spaceId);
		const place = before === null ? others.length : others.findIndex((one) => one.id === before);
		if (place < 0) return;
		onMoveSpace(machine?.name ?? null, spaceId, before);
		setSaid(t("spaceMoved", { space: spaces[at]!.name, place: place + 1, count: spaces.length }));
	};
	// A space can come or go during a drag.
	const latestRef = useRef({ current, spaces, move });
	useLayoutEffect(() => {
		latestRef.current = { current, spaces, move };
	});
	const onDrag = useCallback((event: PointerEvent, spaceId: string, from: "handle" | "row") => {
		const { current: isCurrent, spaces: list } = latestRef.current;
		if (!isCurrent || event.button !== 0 || list.length < 2) return;
		if (from === "row") {
			if (event.pointerType !== "mouse" || !isPrimaryMouse(event)) return;
		} else if (event.pointerType !== "touch") {
			// Keep mouse drags from selecting text or taking keyboard focus from a terminal.
			event.preventDefault();
		}
		const container = listRef.current;
		const scroller = container?.closest("[data-hc-spaces-scroller]") ?? container?.parentElement;
		if (container == null || scroller == null) return;
		const rowHeight = event.currentTarget.getBoundingClientRect().height;
		const start: DragStart =
			from === "row"
				? { kind: "vertical", px: (rowHeight > 0 ? rowHeight : ROW_FALLBACK_HEIGHT) / 2 }
				: { kind: "any", px: DRAG_START };
		let last: DragState | undefined;
		stopDrag.current?.();
		draggingRef.current = spaceId;
		stopDrag.current = followRowDrag(
			event,
			scroller,
			(y) => {
				const next = dragStateAt(container, latestRef.current.spaces, spaceId, y);
				last = next;
				setDrag((prev) => (prev?.id === next.id && prev.target?.before === next.target?.before ? prev : next));
			},
			(dropped) => {
				stopDrag.current = undefined;
				draggingRef.current = undefined;
				setDrag(undefined);
				if (dropped && last?.target !== undefined) latestRef.current.move(last.id, last.target.before);
			},
			start,
		);
	}, []);
	const onStep = useCallback((event: KeyboardEvent, spaceId: string) => {
		const { key, altKey, ctrlKey, metaKey, shiftKey } = event;
		if ((key !== "ArrowUp" && key !== "ArrowDown") || altKey || ctrlKey || metaKey || shiftKey) return;
		event.preventDefault();
		const { current: isCurrent, spaces: list, move: moveNow } = latestRef.current;
		if (!isCurrent) return;
		const at = list.findIndex((one) => one.id === spaceId);
		const to = key === "ArrowUp" ? at - 1 : at + 1;
		if (to < 0 || to >= list.length) return;
		focusNext.current = spaceId;
		moveNow(spaceId, list[key === "ArrowUp" ? to : to + 1]?.id ?? null);
	}, []);
	const canMove = spaces.length > 1;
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

/** Where the space `id` lands at the height `y`, among the spaces of its machine only; `target` is `undefined` for a no-op slot. */
function dragStateAt(list: Element, spaces: readonly Space[], id: string, y: number): DragState {
	const rows = list.querySelectorAll<HTMLElement>("[data-hc-space]");
	const before =
		[...rows].find((row) => {
			const { top, height } = row.getBoundingClientRect();
			return row.dataset.hcSpace !== id && y < top + height / 2;
		})?.dataset.hcSpace ?? null;
	const at = spaces.findIndex((one) => one.id === id);
	const unchanged = at >= 0 && before === (spaces[at + 1]?.id ?? null);
	return { id, target: unchanged ? undefined : { before } };
}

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
