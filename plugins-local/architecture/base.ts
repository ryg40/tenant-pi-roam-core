// What each part of the page needs of the open database: its structure and records, the names in it, and the ways to
// change it.

import { createContext, useContext } from "react";
import type { Field, RecordRow, Shape, Table, Value, View, ViewConfig } from "./core/types.ts";
import type { Names } from "./core/values.ts";
import type { HeldDesk } from "./hold.ts";
import type { Done, Order } from "./own.ts";

/** How an edit of one value ended. `moved`: the value was another one than the person saw, and nothing was written. */
export type EditEnd =
	| { readonly kind: "done" }
	| { readonly kind: "moved" }
	| { readonly kind: "failed"; readonly text: string };

/** The open database, for the parts of the page. */
export type Base = {
	readonly shape: Shape;
	readonly table: Table;
	/** The fields of the table. */
	readonly fields: readonly Field[];
	readonly view: View;
	/** All records, also of the other tables. */
	readonly records: ReadonlyMap<number, RecordRow>;
	/** The change that the page shows. */
	readonly change: number;
	/** The open file: each change names it, so that none goes to another one. */
	readonly database: string;
	readonly desk: HeldDesk;
	/** Whether something can be changed now. */
	readonly canEdit: boolean;
	readonly nameOf: (record: RecordRow) => string;
	readonly names: Names;
	/** Sends a change. A refusal shows on the page; the answer then is `undefined`. */
	readonly send: (order: Order) => Promise<Extract<Done, { kind: "done" }> | undefined>;
	/** Sets one value over `was`, the value that the person saw. The caller shows how it ended. */
	readonly edit: (record: number, field: number, value: Value | null, was: Value | null) => Promise<EditEnd>;
	readonly setConfig: (config: ViewConfig) => void;
	/** Shows a line; with `change` it offers to undo that change beside it. */
	readonly say: (text: string, change?: number) => void;
	readonly openRecord: (record: number | null) => void;
};

const BaseContext = createContext<Base | undefined>(undefined);

/** Gives the database to the parts below it. */
export const BaseProvider = BaseContext.Provider;

/** The open database. */
export function useBase(): Base {
	const base = useContext(BaseContext);
	if (base === undefined) throw new Error("no open database around this part");
	return base;
}

/** The links of `value` that still stand, with the ones to deleted records: an undo brings those back. */
export function hiddenLinks(value: Value | undefined, records: ReadonlyMap<number, RecordRow>): readonly number[] {
	if (typeof value !== "object") return [];
	return value.filter((to): to is number => typeof to === "number" && !records.has(to));
}
