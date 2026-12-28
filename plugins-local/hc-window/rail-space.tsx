// A space in the rail: its tile, its name, where its folder stands in Git, how many terminals it has and the most urgent
// state among them, with the tokens of its coordinator below. A press on the number shows the terminals and shells. The
// chosen space is a card and has the buttons of the roles.

import { KeepIcon, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type KeyboardEvent, memo, type PointerEvent, useCallback } from "react";
import { emojiOf, plainName } from "./commandr.ts";
import type { Keyboard } from "./keyboard.ts";
import { messages, type Words } from "./messages.ts";
import { GROUPS, type Group, type Space, type SpaceGit, type Terminal } from "./own.ts";
import { usePress } from "./press.ts";
import { sinceText, stateText } from "./rail-common.tsx";
import { SpaceStart, SpaceTokens } from "./rail-parts.tsx";
import styles from "./rail-space.module.css";
import { StateMark } from "./state-mark.tsx";
import { activeCoordinator, nameOf, teamOf } from "./team.ts";

/** What each space of the rail shows and does. */
export type SpaceProps = {
	readonly space: Space;
	readonly terminals: readonly Terminal[];
	/** Whether this is the space of the terminal in use. */
	readonly chosen: boolean;
	/** Whether the terminals list of this space is expanded. */
	readonly open: boolean;
	/** Whether the states are those of now. */
	readonly current: boolean;
	/** Whether deferred rail plugin blocks may mount. */
	readonly railReady: boolean;
	/** `undefined`: not known, or in no repository. */
	readonly git: SpaceGit | undefined;
	/** The terminal in use, passed only when `chosen && open` so collapsed/other spaces skip renders on switches. */
	readonly activeAddress: string | undefined;
	/** The terminals of the chosen space whose view is closed, passed only when `chosen && open`. */
	readonly closed: ReadonlySet<string>;
	/** The time to count the times of the terminals to (`0` while collapsed). */
	readonly now: number;
	readonly inPanel: Keyboard["inPanel"];
	readonly onUse: (address: string) => void;
	readonly onSpace: (space: Space) => void;
	readonly onFold: (spaceId: string) => void;
	/** Whether this space can be reordered among the spaces of its machine. */
	readonly canMove?: boolean;
	/** Whether this space is currently being dragged. */
	readonly isDragged?: boolean;
	/** Whether a dragged space would land before this one. */
	readonly isLanding?: boolean;
	readonly onDrag?: (event: PointerEvent, spaceId: string, from: "handle" | "row") => void;
	readonly onStep?: (event: KeyboardEvent, spaceId: string) => void;
	/** Only for the space of Commandr: its machine, which its row names, because it stands below none. */
	readonly commandrOn?: string;
};

/** One space. */
export const SpaceShown = memo(function SpaceShown({
	space,
	terminals,
	chosen,
	open,
	current,
	railReady,
	git,
	activeAddress,
	closed,
	now,
	inPanel,
	onUse,
	onSpace,
	onFold,
	canMove = false,
	isDragged = false,
	isLanding = false,
	onDrag,
	onStep,
	commandrOn,
}: SpaceProps) {
	const { t } = useMessages(messages);
	const loose = space.kind === "loose";
	const isCommandr = commandrOn !== undefined;
	const name = isCommandr ? t("commandr") : loose ? t("loose") : space.name;
	/** The name for those who do not see where the row stands: there can be a Commandr on two machines. */
	const label = isCommandr ? `${name} · ${commandrOn}` : name;
	const lead = loose ? undefined : activeCoordinator(teamOf(space, terminals));
	const coordinator = terminals.find((one) => one.address === lead);
	const where = git && whereOf(git, space.name, t);
	const state = worstGroup(terminals);
	const facts = [
		label,
		stateText(state, current, t),
		coordinator && t("coordinatorSet", nameOf({ kind: "live", ...coordinator })),
		where,
		git && git.ahead > 0 ? t("ahead", git.ahead) : "",
		git && git.behind > 0 ? t("behind", git.behind) : "",
	]
		.filter(Boolean)
		.join(" · ");
	const count = t("terminalsOf", label, terminals.length);
	const press = usePress(() => onSpace(space));
	const fold = useCallback(() => onFold(space.id), [onFold, space.id]);
	const dragHandle = useCallback((event: PointerEvent) => onDrag?.(event, space.id, "handle"), [onDrag, space.id]);
	const onMainPointerDown = useCallback(
		(event: PointerEvent<HTMLButtonElement>) => {
			press.onPointerDown(event);
			if (canMove && !loose) onDrag?.(event, space.id, "row");
		},
		[press, canMove, loose, onDrag, space.id],
	);
	const step = useCallback((event: KeyboardEvent) => onStep?.(event, space.id), [onStep, space.id]);
	return (
		<section
			aria-label={label}
			className={styles.space}
			data-dragged={isDragged ? "" : undefined}
			data-hc-chosen={chosen ? "" : undefined}
			data-hc-space={space.id}
			data-landing={isLanding ? "" : undefined}
		>
			<button
				aria-current={chosen ? "true" : undefined}
				aria-label={facts}
				className={styles.main}
				onClick={press.onClick}
				onMouseDown={press.onMouseDown}
				onPointerDown={onMainPointerDown}
				title={facts}
				type="button"
			>
				{isCommandr ? <CommandrTile /> : <Tile coordinator={coordinator !== undefined} id={space.id} name={name} />}
				<span className={styles.name}>{name}</span>
				{isCommandr ? <span className={styles.machine}>{commandrOn}</span> : null}
				{chosen ? <StateMark group={state} /> : null}
				<span className={styles.where}>{where}</span>
				{git && git.ahead > 0 ? <span className={styles.ahead}>↑{git.ahead}</span> : null}
				{git && git.behind > 0 ? <span className={styles.behind}>↓{git.behind}</span> : null}
			</button>
			<button
				aria-expanded={open}
				aria-label={count}
				className={styles.count}
				data-hc-count={terminals.length}
				onClick={fold}
				title={count}
				type="button"
			>
				<span>{terminals.length}</span>
			</button>
			{railReady && chosen && !loose ? <SpaceStart inPanel={inPanel} space={space.id} /> : null}
			{chosen ? null : (
				<span className={styles.state} title={stateText(state, current, t)}>
					<StateMark group={state} />
				</span>
			)}
			{canMove && !loose ? (
				<button
					aria-label={t("moveSpace", name)}
					className={styles.handle}
					// The drawer of a phone must not take the drag for a swipe that closes it.
					data-base-ui-swipe-ignore=""
					data-hc-space-handle={space.id}
					disabled={!current}
					onKeyDown={step}
					onPointerDown={dragHandle}
					title={t("moveSpaceWhat")}
					type="button"
				>
					<svg aria-hidden="true" viewBox="0 0 8 14">
						<path d="M1 1h2v2H1zM5 1h2v2H5zM1 6h2v2H1zM5 6h2v2H5zM1 11h2v2H1zM5 11h2v2H5z" />
					</svg>
				</button>
			) : null}
			{railReady && !loose ? <SpaceTokens space={space.id} /> : null}
			{open ? (
				<ul className={styles.rows}>
					{terminals.map((terminal) => (
						<Row
							closed={chosen && closed.has(terminal.address)}
							current={current}
							inUse={terminal.address === activeAddress}
							key={terminal.address}
							now={now}
							onUse={onUse}
							terminal={terminal}
						/>
					))}
				</ul>
			) : null}
		</section>
	);
});

function worstGroup(terminals: readonly Terminal[]): Group | null {
	const groups = new Set(terminals.map((one) => one.group));
	return GROUPS.find((group) => groups.has(group)) ?? null;
}

/**
 * The repository and the branch, each only when it says more than the name of the space: Herdr's rule. The name counts
 * without the emoji at its start too, and `main` and `master` are the usual branches.
 */
function whereOf({ repo, branch }: SpaceGit, name: string, t: Words): string {
	const names = [name.toLowerCase(), plainName(name).toLowerCase()];
	const usual = ["main", "master", ...names];
	return [
		names.includes(repo.toLowerCase()) ? "" : repo,
		branch === "HEAD" ? t("detached") : usual.includes(branch.toLowerCase()) ? "" : branch,
	]
		.filter((part) => part !== "")
		.join(" · ");
}

/** How many colours the tiles have (`rail-space.module.css`). */
const TILES = 6;

/** The sign of a space, in a colour that stays with its id: a framed "C" with a coordinator, else its first letter. */
const Tile = memo(function Tile({
	id,
	name,
	coordinator,
}: {
	readonly id: string;
	readonly name: string;
	readonly coordinator: boolean;
}) {
	let hash = 0;
	for (const char of id) hash = (hash * 31 + char.codePointAt(0)!) >>> 0;
	const letter = emojiOf(name) ?? [...name][0]?.toUpperCase() ?? "?";
	return (
		<span
			aria-hidden="true"
			className={styles.tile}
			data-hc-coordinator={coordinator ? "" : undefined}
			data-hc-tile={hash % TILES}
		>
			{coordinator ? "C" : letter}
		</span>
	);
});

/** The sign of Commandr: a star, on a ground that no other space has. */
export function CommandrTile() {
	return (
		<span aria-hidden="true" className={`${styles.tile} ${styles.commandr}`}>
			<svg aria-hidden="true" viewBox="0 0 24 24">
				<path d="M12 17.3 18.2 21l-1.6-7L22 9.2l-7.2-.6L12 2 9.2 8.6 2 9.2 7.4 14l-1.6 7z" />
			</svg>
		</span>
	);
}

const Row = memo(function Row({
	terminal,
	current,
	inUse,
	closed,
	now,
	onUse,
}: Pick<SpaceProps, "current" | "now" | "onUse"> & {
	readonly terminal: Terminal;
	readonly inUse: boolean;
	readonly closed: boolean;
}) {
	const { t } = useMessages(messages);
	const { address, group, title, role, program, pinned } = terminal;
	const state = stateText(group, current, t);
	const press = usePress(() => onUse(address));
	return (
		<li>
			<button
				aria-current={inUse ? "true" : undefined}
				className={styles.row}
				data-hc-closed={closed ? "" : undefined}
				data-hc-row={address}
				onClick={press.onClick}
				onMouseDown={press.onMouseDown}
				onPointerDown={press.onPointerDown}
				title={closed ? t("closedView") : `${state} · ${title}`}
				type="button"
			>
				<StateMark group={group} />
				<span className={styles.name}>{title}</span>
				{pinned ? (
					<span aria-label={t("pinned")} className={styles.pin} role="img">
						<KeepIcon />
					</span>
				) : null}
				<span className={styles.time}>{sinceText(terminal, current, now, t)}</span>
				<span className={styles.facts}>
					{[state, role || program, address].filter((fact) => fact !== "").join(" · ")}
				</span>
			</button>
		</li>
	);
});
