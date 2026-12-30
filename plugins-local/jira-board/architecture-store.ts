// What the server keeps of the architectures: the last one of each person on each board. A phone that sleeps for the
// minute that it takes finds it here.

import {
	and,
	arr,
	bool,
	checkValue,
	eq,
	type FacetHost,
	method,
	nullable,
	obj,
	type PersonId,
	type PiRoamPrincipal,
	queries,
	query,
	type Static,
	str,
} from "@earendil-works/pi-roam/v1";
import { Asked } from "./own-architecture.ts";
import { CommentState } from "./own-prompts.ts";
import { jiraBoardPlugin } from "./plugin.ts";
import { parsed } from "./request.ts";

const columns = {
	board: str(),
	person: str<PersonId>(),
	/** Which Jira: `placeOf` in `config.ts`. The same board of another one is another board. */
	place: str(),
	/** `Asked` as JSON text: its form can change, and one that no longer fits just goes. */
	asked: str(),
};

const Kept = jiraBoardPlugin.table("architectures", { version: 1, columns, key: ["board", "person"], indexes: {} });

const Row = obj(columns);

/** The last architecture of a person on a board. */
export type ArchitectureRow = Static<typeof Row>;

const Which = obj({ board: columns.board, person: columns.person });

/** The store of the architectures, once per server. */
export const ArchitectureStore = jiraBoardPlugin.local("architecture-store", {
	version: 1,
	params: {},
	members: {
		rows: queries(Row, { of: Which }),
		/** Takes the place of the last one. */
		put: method(Row),
		/**
		 * Sets how far the comment of `id` on the ticket `key` is, only when it is one of `from` until then. Whether it did.
		 * `null`: there is none.
		 */
		mark: method(
			obj({
				...{ who: Which, id: str(), key: str() },
				...{ from: arr(nullable(CommentState)), to: nullable(CommentState) },
			}),
			bool(),
		),
	},
});

/** What a row keeps; `null`: it is of a form of before. */
export function askedOf({ asked }: Pick<ArchitectureRow, "asked">): Asked | null {
	const value = parsed(asked);
	return checkValue(Asked, value) === undefined ? (value as Asked) : null;
}

/** Serves `ArchitectureStore` on `host`. */
export function serveArchitectureStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(ArchitectureStore, (_params, self) => {
		const kept = self.table(Kept);
		return {
			rows: self.queries(
				kept,
				{ map: (row) => row, reads: ["board", "person", "place", "asked"] },
				{
					of: ({ board, person }: Static<typeof Which>) =>
						query(Kept).where((row) => and(eq(row.board, board), eq(row.person, person))),
				},
			),
			put: (row, ctx) =>
				self.tx(async (tx) => {
					tx.put(kept, row);
					return null;
				}, ctx),
			mark: ({ who, id, key, from, to }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(kept, who);
					const asked = row === undefined ? null : askedOf(row);
					if (asked?.id !== id || asked.state.kind !== "done") return false;
					const { comments } = asked.state;
					if (!from.includes(comments.find((one) => one.key === key)?.state ?? null)) return false;
					const others = comments.filter((one) => one.key !== key);
					const next = to === null ? others : [...others, { key, state: to }];
					tx.update(kept, who, { asked: JSON.stringify({ ...asked, state: { ...asked.state, comments: next } }) });
					return true;
				}, ctx),
		};
	});
}
