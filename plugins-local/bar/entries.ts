// Which entry of the title bar shows where, by its id.

/** The entries that stay in the bar. Each other entry of a `tenant.*` plugin goes behind "Pages". */
const STAYS: ReadonlySet<string> = new Set([
	"tenant.hc-window.open",
	"tenant.hc-chat.open",
	"tenant.hc-agents.open",
	"tenant.owner-tasks.open",
]);

/** The coding app's ☰ on a phone (`TitleBarItem` in `/v1/web/chrome` names it): the bar starts with it. */
const RAIL_OPEN = "pi.coding.rail-open";

/** Where an entry shows: before all others (`start`), an alarm after it, in the bar's own order, or behind the button. */
export type Place = "start" | "alarm" | "bar" | "pages";

/** The place of the entry `id`. An entry of Pi or of another plugin, or one without an id, stays in the bar. */
export function placeOf(id: string | undefined): Place {
	if (id === RAIL_OPEN) return "start";
	if (id === undefined || !id.startsWith("tenant.")) return "bar";
	if (id.endsWith(".alarm")) return "alarm";
	return STAYS.has(id) ? "bar" : "pages";
}
