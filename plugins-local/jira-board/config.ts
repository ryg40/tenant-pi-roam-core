// The plugin's configuration file, `tenant.jira-board.json`: the way to Jira and what the board shows first. No key
// stands in it, only the name of the variable of the server that has it.

import { int, lit, obj, opt, type Static, str, union } from "@earendil-works/pi-roam/v1";
import { type ConfigState, defineConfigFile } from "@earendil-works/pi-roam/v1/server";
import { DEMO_PLACE } from "./demo-data.ts";
import { keepSecret } from "./failure.ts";
import type { Setup } from "./own.ts";

/** The hosts of this machine, where a key may go without TLS. */
const OWN_HOSTS = ["127.0.0.1", "localhost", "[::1]"];

/** An address that a key may go to: https, or http on this machine, and no name of a user in it (`isSafe`). */
const Address = str({
	max: 2000,
	pattern: "^(?:https://[^/?#@\\\\\\s]+|http://(?:127\\.0\\.0\\.1|localhost|\\[::1\\])(?::[0-9]+)?)(?:[/?#][^\\s]*)?$",
});

/** The name of a variable of the server, written as Pi Roam's other files write it. */
const Variable = str({ pattern: "^\\$[A-Za-z_][A-Za-z0-9_]*$" });

const Cloud = obj({
	way: lit("cloud"),
	/** Any address of the site: only its origin is used. */
	address: Address,
	/** The email of the key's account, or the name of a variable that has it. */
	email: str({ min: 2, max: 320, pattern: "^(?:[^\\s:$]+@[^\\s:]+|\\$[A-Za-z_][A-Za-z0-9_]*)$" }),
	key: Variable,
	/** The id of the site, for a key with scopes: Atlassian takes those only at `api.atlassian.com`. */
	cloudId: opt(str({ pattern: "^[0-9a-fA-F-]{8,64}$" })),
});

const DataCenter = obj({
	way: lit("data-center"),
	/** With the path of Jira when it has one (`https://example.com/jira`). */
	address: Address,
	key: Variable,
});

/** Made-up tickets in the memory of the server: it contacts no Jira. */
const Demo = obj({ way: lit("demo") });

const Settings = obj({
	jira: opt(union([Cloud, DataCenter, Demo])),
	/** The id of the board that opens first. */
	board: opt(str({ pattern: "^[0-9]+$" })),
	/** How many days a done ticket stays on a board without sprints (14). */
	doneDays: opt(int({ min: 1, max: 365 })),
});

/** What the file sets. */
export type Settings = Static<typeof Settings>;

/** The settings of a real Jira. */
export type RestSettings = Static<typeof Cloud> | Static<typeof DataCenter>;

/** How long a done ticket stays when the file does not say it. */
export const DONE_DAYS = 14;

/** The file. */
export const JiraBoardFile = defineConfigFile({
	name: "tenant.jira-board.json",
	format: "jsonc",
	schema: Settings,
	display: { "/jira": "value", "/board": "value", "/doneDays": "value" },
	keyVariables: ["/jira/key"],
	reporters: [],
});

const NOTHING: Settings = {};

/** The settings of the strongest layer that has the file, the device policy's before the Pi's. */
export function settingsOf({ layers }: ConfigState<Settings, Settings>): Settings | "unreadable" {
	for (const layer of [layers.admin, layers.pi]) {
		if (layer.kind === "absent") continue;
		// Pi Roam keeps the last good value of a broken file. A change must not go where the file no longer says.
		if (layer.kind === "unreadable" || layer.sources.some(({ kept }) => kept)) return "unreadable";
		const { jira } = layer.value;
		return jira === undefined || jira.way === "demo" || isSafe(jira.address) ? layer.value : "unreadable";
	}
	return NOTHING;
}

/** Whether a key may go to `address`, by the parts that the request will use, not by its text. */
function isSafe(address: string): boolean {
	const url = URL.parse(address);
	if (url === null || url.username !== "" || url.password !== "") return false;
	return url.protocol === "https:" || (url.protocol === "http:" && OWN_HOSTS.includes(url.hostname));
}

/** The site that the links and the tickets belong to: of a Cloud address the origin only, whatever was pasted. */
export function siteOf(jira: RestSettings): string {
	const url = new URL(jira.address);
	return jira.way === "data-center" ? `${url.origin}${url.pathname.replace(/\/+$/, "")}` : url.origin;
}

/**
 * What the ticks and the choices of a Jira are kept under: its `cloudId`, else its address, `""` for the demo. The page
 * and the contract name the address. `undefined`: the file names no Jira.
 */
export function placeOf(settings: Settings | "unreadable"): string | undefined {
	if (settings === "unreadable" || settings.jira === undefined) return undefined;
	const { jira } = settings;
	if (jira.way === "demo") return DEMO_PLACE;
	return (jira.way === "cloud" ? jira.cloudId : undefined) ?? siteOf(jira);
}

/** The value of the variable that `reference` (`$NAME`) names; `undefined`: the server has none. No failure shows it. */
export function keyOf(reference: string): string | undefined {
	const value = process.env[reference.slice(1)]?.trim();
	// A line break in a header would end it.
	if (value === undefined || value === "" || /[^\x21-\x7e]/.test(value)) return undefined;
	keepSecret(value);
	return value;
}

/** The email of a Cloud account, as it stands in the file or in the variable that it names. */
export const emailOf = (email: string) => (email.startsWith("$") ? keyOf(email) : email);

/** What the page is told of the file: no key, and no email. */
export function setupNow(state: ConfigState<Settings, Settings>): Setup {
	const settings = settingsOf(state);
	return settings === "unreadable" ? { kind: "unreadable", at: faultOf(state) } : setupOf(settings);
}

/** The first thing that is wrong in the file that `settingsOf` reads, so that the page can tell what to take out. */
function faultOf({ layers, problems }: ConfigState<Settings, Settings>): string {
	const deciding = layers.admin.kind === "absent" ? "pi" : "admin";
	return problems.find(({ layer, at }) => layer === deciding && at !== undefined)?.at ?? "";
}

/** The same for settings that could be read. */
export function setupOf(settings: Settings): Setup {
	const { jira } = settings;
	if (jira === undefined) return { kind: "missing" };
	if (jira.way === "demo") return { kind: "ready", way: "demo", site: "" };
	const site = siteOf(jira);
	const missing = [jira.key, ...(jira.way === "cloud" && jira.email.startsWith("$") ? [jira.email] : [])].find(
		(name) => keyOf(name) === undefined,
	);
	if (missing !== undefined) return { kind: "no-key", variable: missing.slice(1), site };
	return { kind: "ready", way: jira.way, site };
}
