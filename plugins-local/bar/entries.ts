// Which entry of the title bar shows where, by its id.

/** The two groups of the pages that the bar names, in the bar's order. */
export type GroupName = "live" | "preview";

/** The entries of each group, in its order. */
const GROUPS: { readonly [name in GroupName]: readonly string[] } = {
	live: ["tenant.artifacts.open", "tenant.servr.open-walkr", "tenant.hc-chat.open"],
	preview: ["tenant.configuratr.open", "tenant.servr.open-travelr", "tenant.memory.open"],
};

/** The other entries that stay in the bar. Each `tenant.*` entry that is not named here goes behind "Pages". */
const STAYS: ReadonlySet<string> = new Set([
	"tenant.hc-window.open",
	"tenant.hc-agents.open",
	"tenant.owner-tasks.open",
]);

/** The coding app's ☰ on a phone (`TitleBarItem` in `/v1/web/chrome` names it): the bar starts with it. */
const RAIL_OPEN = "pi.coding.rail-open";

/** Attribute a bar entry may set on its content while it has an alarm, without changing its item id. */
export const URGENT_MARK = "data-tenant-bar-urgent";

/**
 * Where an entry shows: before all others (`start`), an alarm after it, an entry that stays, a group, behind the button,
 * or where Pi's own bar has it.
 */
export type Place = "start" | "alarm" | "stay" | GroupName | "pages" | "bar";

/** The place of the entry `id`. `urgent`: ids marked as an alarm in the document while keeping their stable id. */
export function placeOf(id: string | undefined, urgent?: ReadonlySet<string>): Place {
	if (id === RAIL_OPEN) return "start";
	if (id === undefined || !id.startsWith("tenant.")) return "bar";
	if (id.endsWith(".alarm") || urgent?.has(id)) return "alarm";
	if (GROUPS.live.includes(id)) return "live";
	if (GROUPS.preview.includes(id)) return "preview";
	return STAYS.has(id) ? "stay" : "pages";
}

/** The place of `id` in the order of its group. */
export function rankOf(name: GroupName, id: string | undefined): number {
	return id === undefined ? -1 : GROUPS[name].indexOf(id);
}
