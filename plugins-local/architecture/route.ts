// The page's address: `/?app=tenant.architecture.tables` (the first view), `/-/<view>?app=…` and
// `/-/<view>/<record>?app=…` with the panel of a record open. So Back closes a record.

import { homePath, type RouteShape } from "@earendil-works/pi-roam/v1/web";
import { architecturePlugin } from "./plugin.ts";

/** The Architecture page. */
export const ArchitectureApp = architecturePlugin.app("tables");

/** What the address selects; `null` is the first view, or no record. */
export type TablesRoute = { readonly view: number | null; readonly record: number | null };

/** The page's own piece of the address. */
export const tablesRoute: RouteShape<TablesRoute> = {
	parse: ([view, record, ...rest]) => {
		if (view === undefined) return { value: { view: null, record: null }, inner: [] };
		if (rest.length > 0 || !isId(view) || (record !== undefined && !isId(record))) return undefined;
		return { value: { view: Number(view), record: record === undefined ? null : Number(record) }, inner: [] };
	},
	format: ({ view, record }) =>
		view === null ? [] : record === null ? [String(view)] : [String(view), String(record)],
};

const isId = (text: string) => /^[1-9]\d{0,14}$/.test(text);

/** The path of the page. */
export const PAGE = homePath([], ArchitectureApp);
