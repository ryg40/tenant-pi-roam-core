// The page's name and address, and what it reads of Architecture.

import type { ViewId } from "@earendil-works/pi-roam/v1";
import {
	Apps,
	type Held,
	homePath,
	type RouteShape,
	useAction,
	useHeld,
	useMe,
	useRegistry,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useMemo, useState } from "react";
import { Architecture, type RecordRow, type Shape } from "./architecture-contract.ts";
import type { Subject } from "./layout.ts";
import type { Theme } from "./look.ts";
import type { Level } from "./plan.ts";
import { diagramPlugin } from "./plugin.ts";
import { canShow, LEVELS_OF, TEMPLATES, type Template } from "./templates.ts";

/** The page Diagram Creator. */
export const DiagramApp = diagramPlugin.app("diagrams");

/** The view of the address that shows the example. */
export const EXAMPLE_VIEW = "example";

/** The look that a person chose: that of the theme of Pi Roam, or always the light or the dark one. */
export const STYLES = ["theme", "light", "dark"] as const satisfies readonly ("theme" | Theme)[];

/** One of the styles. */
export type StyleChoice = (typeof STYLES)[number];

/**
 * What the page shows: a view of Architecture (none: all records), the template, the style, the level, and the cluster or host of the level Detail.
 * A cluster has the id of a record in it here, not its name: the name can be that of a person, and this is the address.
 */
export type Place = {
	readonly view: string | undefined;
	readonly template: Template;
	readonly style: StyleChoice;
	readonly level: Level;
	readonly subject: Subject | undefined;
};

/** What the page shows without an address. */
export const START: Place = {
	...{ view: undefined, template: "all", style: "theme" },
	...{ level: "services", subject: undefined },
};

/**
 * The page's piece of the address: `<view>/<level>[/<template>][/<style>][/<cluster or host>/<id of a record>]`. The
 * template for all and the style of the theme are left out, so an address of version 0.1.0 is still a valid one.
 */
export const diagramRoute: RouteShape<Place> = {
	parse: ([view, asked, ...more]) => {
		if (view === undefined) return { value: START, inner: [] };
		const named = TEMPLATES.find((one) => one !== START.template && one === more[0]);
		const template = named ?? START.template;
		const afterTemplate = more.slice(named === undefined ? 0 : 1);
		const look = STYLES.find((one) => one !== START.style && one === afterTemplate[0]);
		const style = look ?? START.style;
		const [kind, id, ...rest] = afterTemplate.slice(look === undefined ? 0 : 1);
		const level = LEVELS_OF[template].find((one) => one === asked);
		if (level === undefined || rest.length > 0) return undefined;
		if (kind === undefined) return { value: { view, template, style, level, subject: undefined }, inner: [] };
		if ((kind !== "cluster" && kind !== "host") || id === undefined) return undefined;
		const subject = { kind, id } as const;
		return canShow(template, subject) ? { value: { view, template, style, level, subject }, inner: [] } : undefined;
	},
	format: ({ view, template, style, level, subject }) =>
		view === undefined
			? []
			: [
					...[view, level],
					...(template === START.template ? [] : [template]),
					...(style === START.style ? [] : [style]),
					...(subject === undefined ? [] : [subject.kind, subject.id]),
				],
};

/** The page's address. */
export const DIAGRAM_PATH = homePath([], DiagramApp);

/** The page of Architecture. Another plugin's page is named by its address only. */
const ARCHITECTURE = "tenant.architecture.tables" as ViewId;

/** The address of the page of Architecture; `undefined` when this Pi has no such page. */
export function useArchitecturePath(): string | undefined {
	return useRegistry(Apps)?.byId.has(ARCHITECTURE) ? homePath([], ARCHITECTURE) : undefined;
}

/** Whether the person is an owner. The server decides who may read; this only keeps others from a refused request. */
export function useOwner(): boolean {
	const me = useMe();
	return me?.kind === "person" && me.owner;
}

/** The tables, or why there are none. */
export type Source =
	| { readonly kind: "reading" | "missing" | "opening" }
	| { readonly kind: "broken"; readonly code: string }
	| { readonly kind: "ready"; readonly shape: Shape; readonly records: readonly RecordRow[] };

const READ = ["mark", "shape"] as const;

type HeldTables = Held<typeof Architecture, typeof READ>;

/** After this time without an answer, the page says that Architecture is not there. */
const PATIENCE_MS = 4_000;

/** The tables of Architecture, read again after each change. */
export function useSource(): Source {
	const hold = useHeld(Architecture, useOwner() ? {} : undefined, READ);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const isLate = useLate(hold.kind === "loading");
	const records = useRecords(held);
	const mark = held?.data.mark;
	const shape = held?.data.shape;
	const code = mark?.kind === "failed" ? mark.code : undefined;
	// The parts, not `hold`: the same object as long as none of them changed, else each press lays the diagram out again.
	const [state, table] = [hold.kind, mark?.kind];
	return useMemo((): Source => {
		if (state === "loading") return { kind: isLate ? "missing" : "reading" };
		if (state !== "ready" || shape === undefined) return { kind: "missing" };
		if (code !== undefined) return { kind: "broken", code };
		if (table === "opening") return { kind: "opening" };
		if (records === "failed") return { kind: "broken", code: "unreadable" };
		return records === undefined ? { kind: "reading" } : { kind: "ready", shape, records };
	}, [state, isLate, shape, code, table, records]);
}

function useLate(isWaiting: boolean): boolean {
	const [isLate, setLate] = useState(false);
	useEffect(() => {
		setLate(false);
		if (!isWaiting) return;
		const timer = setTimeout(() => setLate(true), PATIENCE_MS);
		return () => clearTimeout(timer);
	}, [isWaiting]);
	return isLate;
}

/**
 * All records as of the last change. The old ones stay until the new ones are complete, but never those of another file:
 * its fields have other numbers.
 */
function useRecords(held: HeldTables | undefined): readonly RecordRow[] | "failed" | undefined {
	const { overlap } = useAction(held);
	const mark = held?.data.mark;
	const file = mark?.kind === "open" ? `${mark.database}/${mark.base}` : undefined;
	const change = mark?.kind === "open" ? mark.change : undefined;
	const [read, setRead] = useState<{ readonly file: string; readonly records: readonly RecordRow[] | "failed" }>();
	const plain = held?.plain;
	useEffect(() => {
		if (file === undefined || change === undefined || plain === undefined) return;
		let isCurrent = true;
		void overlap(async (ctx) => {
			const all: RecordRow[] = [];
			for (let after = 0, more = true; more && isCurrent; ) {
				const part = await plain.records({ after }, ctx);
				all.push(...part.records);
				after = part.records.at(-1)?.id ?? after;
				more = part.more && part.records.length > 0;
			}
			return all;
		}).then((answer) => {
			if (isCurrent) setRead({ file, records: answer.kind === "done" ? answer.value : "failed" });
		});
		return () => {
			isCurrent = false;
		};
	}, [file, change, plain, overlap]);
	return read?.file === file ? read?.records : undefined;
}
