// Structural sharing of `Live`, `SpaceGit`, pane trees, and closed-view sets on the page so `React.memo` skips every
// unchanged space, tab, machine, and terminal across updates (a WebSocket state frame deserializes fresh objects for
// all of them).

import type { PaneNode } from "@earendil-works/pi-roam/v1/web/layout";
import { useLayoutEffect, useMemo, useRef } from "react";
import { isCommandr } from "./commandr.ts";
import { addressesOf } from "./grid.ts";
import {
	type Ended,
	GROUPS,
	type Group,
	type Live,
	type Machine,
	type Node,
	type Space,
	type SpaceGit,
	type Tab,
	type Terminal,
} from "./own.ts";
import type { Place, Places } from "./places.ts";

/** Stabilized view of `Live` with per-space and per-machine slices whose identities hold when nothing in them changed. */
export type StableLive = {
	readonly raw: Live;
	readonly live: Live;
	readonly places: Places;
	readonly terminalsBySpace: ReadonlyMap<string, readonly Terminal[]>;
	readonly terminalsByMachine: ReadonlyMap<string, ReadonlyMap<string, readonly Terminal[]>>;
	/** The spaces of Commandr. They are in no list of `spacesByMachine`. */
	readonly commandrSpaces: readonly Space[];
	readonly spacesByMachine: ReadonlyMap<string, readonly Space[]>;
	readonly looseSpaces: readonly Space[];
	readonly tabStatesBySpace: ReadonlyMap<string, readonly (Group | null)[]>;
};

const EMPTY_SPACES: readonly Space[] = [];
const EMPTY_TERMINALS: readonly Terminal[] = [];
const EMPTY_GROUPS: readonly (Group | null)[] = [];
const EMPTY_SET: ReadonlySet<string> = new Set();
const EMPTY_GIT: ReadonlyMap<string, SpaceGit> = new Map();
const EMPTY_SPACE_MAP: ReadonlyMap<string, readonly Terminal[]> = new Map();

/** Shared empty collections so untouched subtrees never allocate fresh empty props. */
export { EMPTY_GROUPS, EMPTY_SET, EMPTY_SPACE_MAP, EMPTY_SPACES, EMPTY_TERMINALS };

/** Stabilizes `raw` against the last committed snapshot, reusing every unchanged object and slice by field equality. */
export function useStableLive(raw: Live): StableLive {
	const committed = useRef<StableLive | undefined>(undefined);
	const stable = useMemo(() => stabilizeLive(committed.current, raw), [raw]);
	useLayoutEffect(() => {
		committed.current = stable;
	}, [stable]);
	return stable;
}

/** Stabilizes `git` by space id, keeping the same `SpaceGit` object and map whenever a space's Git facts are unchanged. */
export function useStableGit(git: readonly SpaceGit[]): ReadonlyMap<string, SpaceGit> {
	const committed = useRef<ReadonlyMap<string, SpaceGit>>(EMPTY_GIT);
	const stable = useMemo(() => stabilizeGit(committed.current, git), [git]);
	useLayoutEffect(() => {
		committed.current = stable;
	}, [stable]);
	return stable;
}

/** Keeps the previous set identity when `next` holds the exact same elements. */
export function useStableSet(next: ReadonlySet<string>): ReadonlySet<string> {
	const committed = useRef<ReadonlySet<string>>(EMPTY_SET);
	const stable = useMemo(() => (sameSet(committed.current, next) ? committed.current : next), [next]);
	useLayoutEffect(() => {
		committed.current = stable;
	}, [stable]);
	return stable;
}

/** Keeps the previous `PaneNode` identity when `next` has the exact same splits, sizes, groups, tabs, active, pending, and zoom. */
export function useStableTree(next: PaneNode): PaneNode {
	const committed = useRef<PaneNode | undefined>(undefined);
	const stable = useMemo(
		() => (committed.current !== undefined && samePaneNode(committed.current, next) ? committed.current : next),
		[next],
	);
	useLayoutEffect(() => {
		committed.current = stable;
	}, [stable]);
	return stable;
}

/** Keeps the previous array identity when every element is identical by `===`. */
export function useStableList<T>(next: readonly T[]): readonly T[] {
	const committed = useRef<readonly T[] | undefined>(undefined);
	const stable = useMemo(
		() => (committed.current !== undefined && sameElements(committed.current, next) ? committed.current : next),
		[next],
	);
	useLayoutEffect(() => {
		committed.current = stable;
	}, [stable]);
	return stable;
}

function stabilizeLive(prev: StableLive | undefined, raw: Live): StableLive {
	if (prev !== undefined && prev.raw === raw) return prev;
	const prevMachines = new Map((prev?.live.machines ?? []).map((one) => [one.name, one]));
	const nextMachines = raw.machines.map((one) => {
		const before = prevMachines.get(one.name);
		return before !== undefined && sameMachine(before, one) ? before : one;
	});
	const machines =
		prev !== undefined && sameElements(prev.live.machines, nextMachines) ? prev.live.machines : nextMachines;

	const prevTerminals = new Map((prev?.live.terminals ?? []).map((one) => [one.address, one]));
	const nextTerminals = raw.terminals.map((one) => {
		const before = prevTerminals.get(one.address);
		return before !== undefined && sameTerminal(before, one) ? before : one;
	});
	const terminals =
		prev !== undefined && sameElements(prev.live.terminals, nextTerminals) ? prev.live.terminals : nextTerminals;

	const prevSpaces = new Map((prev?.live.spaces ?? []).map((one) => [one.id, one]));
	const nextSpaces = raw.spaces.map((one) => {
		const before = prevSpaces.get(one.id);
		return before === undefined ? one : stabilizeSpace(before, one);
	});
	const spaces = prev !== undefined && sameElements(prev.live.spaces, nextSpaces) ? prev.live.spaces : nextSpaces;

	const prevEnded = new Map((prev?.live.ended ?? []).map((one) => [one.address, one]));
	const nextEnded = raw.ended.map((one) => {
		const before = prevEnded.get(one.address);
		return before !== undefined && sameEnded(before, one) ? before : one;
	});
	const ended = prev !== undefined && sameElements(prev.live.ended, nextEnded) ? prev.live.ended : nextEnded;

	const live =
		prev !== undefined &&
		machines === prev.live.machines &&
		spaces === prev.live.spaces &&
		terminals === prev.live.terminals &&
		ended === prev.live.ended
			? prev.live
			: { kind: "live" as const, machines, spaces, terminals, ended };

	if (prev !== undefined && live === prev.live) {
		return { ...prev, raw };
	}

	const byAddress = new Map(terminals.map((one) => [one.address, one]));
	const places = new Map<string, Place>();
	const terminalsBySpace = new Map<string, readonly Terminal[]>();
	const tabStatesBySpace = new Map<string, readonly (Group | null)[]>();

	for (const space of spaces) {
		const spaceList: Terminal[] = [];
		const states: (Group | null)[] = [];
		for (const tab of space.tabs) {
			const groups = new Set<Group | null>();
			for (const address of addressesOf(tab)) {
				const terminal = byAddress.get(address);
				if (terminal === undefined) continue;
				const oldPlace = prev?.places.get(address);
				const place =
					oldPlace !== undefined &&
					oldPlace.terminal === terminal &&
					oldPlace.space === space &&
					oldPlace.tab === tab
						? oldPlace
						: { terminal, space, tab };
				places.set(address, place);
				spaceList.push(terminal);
				groups.add(terminal.group);
			}
			states.push(GROUPS.find((group) => groups.has(group)) ?? null);
		}
		const prevList = prev?.terminalsBySpace.get(space.id);
		terminalsBySpace.set(
			space.id,
			prevList !== undefined && sameElements(prevList, spaceList) ? prevList : spaceList,
		);
		const prevStates = prev?.tabStatesBySpace.get(space.id);
		tabStatesBySpace.set(
			space.id,
			prevStates !== undefined && sameElements(prevStates, states) ? prevStates : states,
		);
	}

	const nextCommandr = spaces.filter(isCommandr);
	const commandrSpaces =
		prev !== undefined && sameElements(prev.commandrSpaces, nextCommandr) ? prev.commandrSpaces : nextCommandr;
	const listed = spaces.filter((one) => one.kind === "space" && !isCommandr(one));
	const otherNames = new Set(machines.map(({ name }) => name));
	const spacesByMachine = new Map<string, readonly Space[]>();
	const terminalsByMachine = new Map<string, ReadonlyMap<string, readonly Terminal[]>>();
	const assignMachine = (key: string, list: readonly Space[]) => {
		const prevSpacesFor = prev?.spacesByMachine.get(key);
		const stableSpaces = prevSpacesFor !== undefined && sameElements(prevSpacesFor, list) ? prevSpacesFor : list;
		spacesByMachine.set(key, stableSpaces);
		const prevMap = prev?.terminalsByMachine.get(key);
		const nextMap = new Map<string, readonly Terminal[]>();
		let mapSame = prevMap !== undefined && prevMap.size === stableSpaces.length;
		for (const space of stableSpaces) {
			const spaceTerms = terminalsBySpace.get(space.id) ?? EMPTY_TERMINALS;
			nextMap.set(space.id, spaceTerms);
			if (prevMap !== undefined && mapSame && prevMap.get(space.id) !== spaceTerms) mapSame = false;
		}
		terminalsByMachine.set(key, mapSame && prevMap !== undefined ? prevMap : nextMap);
	};
	assignMachine(
		"",
		listed.filter((one) => !otherNames.has(one.machine)),
	);
	for (const machine of machines) {
		assignMachine(
			machine.name,
			listed.filter((one) => one.machine === machine.name),
		);
	}
	const nextLoose = spaces.filter(({ kind }) => kind === "loose");
	const looseSpaces = prev !== undefined && sameElements(prev.looseSpaces, nextLoose) ? prev.looseSpaces : nextLoose;

	return {
		raw,
		live,
		places,
		terminalsBySpace,
		terminalsByMachine,
		commandrSpaces,
		spacesByMachine,
		looseSpaces,
		tabStatesBySpace,
	};
}

function stabilizeSpace(before: Space, next: Space): Space {
	const prevTabs = new Map(before.tabs.map((one) => [one.id, one]));
	const nextTabs = next.tabs.map((one) => {
		const old = prevTabs.get(one.id);
		return old === undefined ? one : stabilizeTab(old, one);
	});
	const tabs = sameElements(before.tabs, nextTabs) ? before.tabs : nextTabs;
	if (
		before.id === next.id &&
		before.kind === next.kind &&
		before.name === next.name &&
		before.machine === next.machine &&
		tabs === before.tabs
	) {
		return before;
	}
	return tabs === next.tabs ? next : { ...next, tabs };
}

function stabilizeTab(before: Tab, next: Tab): Tab {
	const nextNodes = next.nodes.map((node, at) => {
		const old = before.nodes[at];
		return old !== undefined && sameNode(old, node) ? old : node;
	});
	const nodes = sameElements(before.nodes, nextNodes) ? before.nodes : nextNodes;
	if (before.id === next.id && before.name === next.name && nodes === before.nodes) return before;
	return nodes === next.nodes ? next : { ...next, nodes };
}

function stabilizeGit(prev: ReadonlyMap<string, SpaceGit>, git: readonly SpaceGit[]): ReadonlyMap<string, SpaceGit> {
	if (git.length === 0) return prev.size === 0 ? prev : EMPTY_GIT;
	const next = new Map<string, SpaceGit>();
	let unchanged = git.length === prev.size;
	for (const one of git) {
		const before = prev.get(one.space);
		const kept = before !== undefined && sameGit(before, one) ? before : one;
		next.set(one.space, kept);
		if (kept !== before) unchanged = false;
	}
	return unchanged ? prev : next;
}

function samePaneNode(a: PaneNode, b: PaneNode): boolean {
	if (a === b) return true;
	if (a.kind !== b.kind) return false;
	if (a.kind === "group") {
		if (b.kind !== "group") return false;
		return (
			a.paneGroup === b.paneGroup &&
			a.active === b.active &&
			a.pending === b.pending &&
			a.zoomed === b.zoomed &&
			sameElements(a.tabs, b.tabs)
		);
	}
	if (b.kind !== "split") return false;
	if (a.direction !== b.direction || !sameElements(a.sizes, b.sizes) || a.children.length !== b.children.length)
		return false;
	for (let i = 0; i < a.children.length; i++) if (!samePaneNode(a.children[i]!, b.children[i]!)) return false;
	return true;
}

function sameElements<T>(a: readonly T[], b: readonly T[]): boolean {
	if (a.length !== b.length) return false;
	for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
	return true;
}

function sameSet(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
	if (a.size !== b.size) return false;
	for (const value of a) if (!b.has(value)) return false;
	return true;
}

function sameMachine(a: Machine, b: Machine): boolean {
	return a.name === b.name && a.state === b.state;
}

function sameNode(a: Node, b: Node): boolean {
	return (
		a.within === b.within &&
		a.kind === b.kind &&
		a.share === b.share &&
		a.address === b.address &&
		a.closed === b.closed &&
		a.front === b.front
	);
}

function sameTerminal(a: Terminal, b: Terminal): boolean {
	return (
		a.address === b.address &&
		a.name === b.name &&
		a.group === b.group &&
		a.pinned === b.pinned &&
		a.title === b.title &&
		a.program === b.program &&
		a.role === b.role &&
		a.folder === b.folder &&
		a.parent === b.parent &&
		a.created === b.created &&
		a.since === b.since &&
		a.turn === b.turn
	);
}

function sameEnded(a: Ended, b: Ended): boolean {
	return (
		a.address === b.address &&
		a.name === b.name &&
		a.space === b.space &&
		a.program === b.program &&
		a.role === b.role &&
		a.parent === b.parent &&
		a.created === b.created
	);
}

function sameGit(a: SpaceGit, b: SpaceGit): boolean {
	return (
		a.space === b.space && a.repo === b.repo && a.branch === b.branch && a.ahead === b.ahead && a.behind === b.behind
	);
}
