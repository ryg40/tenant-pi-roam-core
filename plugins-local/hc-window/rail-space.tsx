// A space in the rail: its tile, its name, where its folder stands in Git, how many terminals it has and the most urgent
// state among them, with the tokens of its coordinator below. A press on the number shows the terminals and shells. The
// chosen space is a card and has the buttons of the roles.

import { KeepIcon, useMessages, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { addressesOf } from "./grid.ts";
import { OpenSpaces } from "./hold.ts";
import type { Keyboard } from "./keyboard.ts";
import { messages, type Words } from "./messages.ts";
import type { Space, SpaceGit, Terminal } from "./own.ts";
import { type Places, worstOf } from "./places.ts";
import { sinceText, stateText } from "./rail-common.tsx";
import { SpaceStart, SpaceTokens } from "./rail-parts.tsx";
import styles from "./rail-space.module.css";
import { StateMark } from "./state-mark.tsx";
import { activeCoordinator, nameOf, teamOf } from "./team.ts";

/** What each space of the rail shows and does. */
export type SpaceProps = {
	readonly space: Space;
	readonly places: Places;
	/** Whether this is the space of the terminal in use. */
	readonly chosen: boolean;
	/** Whether the states are those of now. */
	readonly current: boolean;
	/** `undefined`: not known, or in no repository. */
	readonly git: SpaceGit | undefined;
	/** The terminal in use. */
	readonly address: string;
	/** The terminals of the chosen space whose view is closed. */
	readonly closed: ReadonlySet<string>;
	/** The time to count the times of the terminals to. */
	readonly now: number;
	readonly inPanel: Keyboard["inPanel"];
	readonly onUse: (address: string) => void;
	readonly onSpace: (space: Space) => void;
};

/** One space. */
export function SpaceShown({
	space,
	places,
	chosen,
	current,
	git,
	address,
	closed,
	now,
	inPanel,
	onUse,
	onSpace,
}: SpaceProps) {
	const [opened, setOpened] = usePageSlot(OpenSpaces);
	const { t } = useMessages(messages);
	const loose = space.kind === "loose";
	const name = loose ? t("loose") : space.name;
	const open = opened.includes(space.id);
	const terminals = space.tabs.flatMap(addressesOf).flatMap((one) => places.get(one)?.terminal ?? []);
	const lead = loose ? undefined : activeCoordinator(teamOf(space, terminals));
	const coordinator = terminals.find((one) => one.address === lead);
	const where = git && whereOf(git, space.name, t);
	const state = worstOf(
		places,
		terminals.map((one) => one.address),
	);
	const facts = [
		name,
		stateText(state, current, t),
		coordinator && t("coordinatorSet", nameOf({ kind: "live", ...coordinator })),
		where,
		git && git.ahead > 0 ? t("ahead", git.ahead) : "",
		git && git.behind > 0 ? t("behind", git.behind) : "",
	]
		.filter(Boolean)
		.join(" · ");
	const count = t("terminalsOf", name, terminals.length);
	const fold = () =>
		setOpened((before) =>
			before.includes(space.id) ? before.filter((id) => id !== space.id) : [...before, space.id],
		);
	return (
		<section
			aria-label={name}
			className={styles.space}
			data-hc-chosen={chosen ? "" : undefined}
			data-hc-space={space.id}
		>
			<button
				aria-current={chosen ? "true" : undefined}
				aria-label={facts}
				className={styles.main}
				onClick={() => onSpace(space)}
				title={facts}
				type="button"
			>
				<Tile coordinator={coordinator !== undefined} id={space.id} name={name} />
				<span className={styles.name}>{name}</span>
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
			{chosen && !loose ? <SpaceStart inPanel={inPanel} space={space.id} /> : null}
			{chosen ? null : (
				<span className={styles.state} title={stateText(state, current, t)}>
					<StateMark group={state} />
				</span>
			)}
			{loose ? null : <SpaceTokens space={space.id} />}
			{open ? (
				<ul className={styles.rows}>
					{terminals.map((terminal) => (
						<Row
							closed={chosen && closed.has(terminal.address)}
							current={current}
							inUse={terminal.address === address}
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
}

/**
 * The repository and the branch, each only when it says more than the name of the space: Herdr's rule. The name counts
 * without the emoji at its start too, and `main` and `master` are the usual branches.
 */
function whereOf({ repo, branch }: SpaceGit, name: string, t: Words): string {
	const names = [
		name.toLowerCase(),
		name
			.slice(EMOJI.exec(name)?.[0].length ?? 0)
			.trim()
			.toLowerCase(),
	];
	const usual = ["main", "master", ...names];
	return [
		names.includes(repo.toLowerCase()) ? "" : repo,
		branch === "HEAD" ? t("detached") : usual.includes(branch.toLowerCase()) ? "" : branch,
	]
		.filter((part) => part !== "")
		.join(" · ");
}

/** An emoji at the start of a name, with what belongs to it. */
const EMOJI =
	/^(?:\p{Regional_Indicator}{2}|(?:\p{Emoji_Presentation}|\p{Extended_Pictographic}(?=\uFE0F))\uFE0F?\p{Emoji_Modifier}?(?:\u200D\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?)*)/u;

/** How many colours the tiles have (`rail-space.module.css`). */
const TILES = 6;

/** The sign of a space, in a colour that stays with its id: a framed "C" with a coordinator, else its first letter. */
function Tile({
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
	const letter = EMOJI.exec(name)?.[0] ?? [...name][0]?.toUpperCase() ?? "?";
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
}

function Row({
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
	return (
		<li>
			<button
				aria-current={inUse ? "true" : undefined}
				className={styles.row}
				data-hc-closed={closed ? "" : undefined}
				data-hc-row={address}
				onClick={() => onUse(address)}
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
}
