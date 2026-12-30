// What this plugin takes from the plugin `tenant.hc-window`: the spaces with their terminals, and the terminals that
// the person used last, which tell the space that is open. Pi Roam knows them by name and shape, so they are the same
// here as in `own.ts` and `hold.ts` of that plugin. A change there needs the same change here: with another shape, this
// page has no spaces to choose, and a person names the repository. `scripts/plugin-contracts.test.mjs` compares the two.

import {
	arr,
	bool,
	EpochMs,
	int,
	lit,
	method,
	nullable,
	num,
	obj,
	oneOf,
	opt,
	plugin,
	Server,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { useHeld, usePageSlot, plugin as webPlugin } from "@earendil-works/pi-roam/v1/web";
import { useOwner } from "./hold.ts";

const Terminal = obj({
	address: str(),
	name: str(),
	group: nullable(oneOf("needs-you", "done", "working", "idle")),
	failed: bool(),
	pinned: bool(),
	title: str(),
	program: str(),
	role: str(),
	folder: str(),
	parent: str(),
	created: num(),
	since: nullable(EpochMs),
	turn: int(),
	resume: opt(obj({ program: str(), session: str() })),
	before: opt(obj({ address: str(), terminal: str(), name: str() })),
});

const Node = obj({
	within: nullable(int({ min: 0 })),
	kind: oneOf("row", "column", "stack", "pane"),
	share: num(),
	address: str(),
	closed: bool(),
	front: bool(),
});

const Tab = obj({ id: str(), name: str(), nodes: arr(Node) });

const HcSpace = obj({ id: str(), kind: oneOf("space", "loose"), name: str(), machine: str(), tabs: arr(Tab) });

const Machine = obj({ name: str(), state: oneOf("connected", "connecting", "needs-login", "unreachable") });

const Ended = obj({
	address: str(),
	name: str(),
	space: str(),
	program: str(),
	role: str(),
	parent: str(),
	created: num(),
	folder: str(),
	project: str(),
	resume: opt(obj({ program: str(), session: str() })),
});

const Live = obj({
	kind: lit("live"),
	machines: arr(Machine),
	spaces: arr(HcSpace),
	terminals: arr(Terminal),
	ended: arr(Ended),
});

const Change = union([
	obj({
		kind: lit("split"),
		view: str(),
		beside: str(),
		side: oneOf("left", "right", "top", "bottom"),
	}),
	obj({ kind: lit("swap"), view: str(), other: str() }),
	obj({ kind: lit("stack"), view: str(), onto: str(), before: nullable(str()) }),
	obj({
		kind: lit("resize"),
		direction: oneOf("row", "column"),
		first: str(),
		second: str(),
		share: num({ min: 0, max: 1 }),
	}),
	obj({ kind: lit("close"), views: arr(str()) }),
	obj({ kind: lit("open"), views: arr(str()) }),
]);

const Arranged = union([
	obj({ kind: lit("arranged") }),
	obj({ kind: lit("refused"), why: oneOf("lost", "unknown", "gone", "conflict", "refused"), detail: str() }),
]);

const Order = union([
	obj({ kind: lit("tab"), tab: str(), change: Change }),
	obj({ kind: lit("space"), machine: nullable(str()), space: str(), before: nullable(str()) }),
]);

const HcWindow = plugin("tenant.hc-window").remote(
	"window",
	{
		version: 3,
		params: {},
		hostAddress: () => Server(),
		admission: obj({}),
		state: {
			overview: union([
				obj({ kind: lit("connecting") }),
				obj({ kind: lit("lost"), why: oneOf("no-core", "ended", "silent", "protocol"), since: EpochMs }),
				Live,
			]),
		},
		// This page never calls it, but a copy without it is another contract.
		methods: { arrange: method(Order, Arranged) },
	},
	{ linger: false },
);

/** The terminals used last, the newest first. */
const Recent = webPlugin("tenant.hc-window").pageSlot<readonly string[]>("recent", {
	initial: [],
	stored: { version: 1, schema: arr(str()) },
});

/** A space of the window. */
export type Space = {
	readonly id: string;
	readonly name: string;
	/** The folder of its terminal that was used last; `null`: all its terminals are on another machine. */
	readonly folder: string | null;
};

const OVERVIEW = ["overview"] as const;

/** The spaces of the window with the open one first; none while that plugin does not give them. */
export function useSpaces(): readonly Space[] {
	const hold = useHeld(HcWindow, useOwner() ? {} : undefined, OVERVIEW);
	const [recent] = usePageSlot(Recent);
	if (hold.kind !== "ready" || hold.held.data.overview.kind !== "live") return [];
	const { spaces, terminals } = hold.held.data.overview;
	const folders = new Map(terminals.map(({ address, folder }) => [address, folder]));
	const rank = (address: string) => {
		const at = recent.indexOf(address);
		return at === -1 ? recent.length : at;
	};
	return spaces
		.flatMap((space) => (space.kind === "space" ? [spaceOf(space, folders, rank)] : []))
		.sort((a, b) => a.used - b.used)
		.map(({ id, name, folder }) => ({ id, name, folder }));
}

function spaceOf(
	{ id, name, tabs }: Static<typeof HcSpace>,
	folders: ReadonlyMap<string, string>,
	rank: (address: string) => number,
) {
	const addresses = tabs.flatMap(({ nodes }) => nodes.flatMap(({ address }) => (address === "" ? [] : [address])));
	const byUse = [...addresses].sort((a, b) => rank(a) - rank(b));
	// An address with a `/` starts with the name of another machine.
	const here = byUse.find((address) => !address.includes("/") && folders.get(address)?.startsWith("/"));
	return {
		id,
		name,
		folder: here === undefined ? null : folders.get(here)!,
		used: Math.min(...addresses.map(rank)),
	};
}
