// The plugin's configuration file, `tenant.issues-to-jira.json`: the trackers. No key stands in it, only the name of the
// variable of the server that has it.

import { map, obj, oneOf, opt, type Static, str, unknown } from "@earendil-works/pi-roam/v1";
import { type ConfigState, defineConfigFile } from "@earendil-works/pi-roam/v1/server";
import { Failure, keepSecret } from "./failure.ts";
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

const Tracker = obj({
	kind: oneOf("forgejo", "github"),
	/** Where its API is, for Forgejo and Gitea with `/api/v1`. */
	api: Address,
	key: opt(Variable),
});

/** A tracker. */
export type TrackerSettings = Static<typeof Tracker>;

const Settings = obj({
	/**
	 * What versions of before read: the way to Jira, and the templates. Nothing uses them now. A file with them stays
	 * good, so that its trackers go on, and the page says what to do with them.
	 */
	jira: opt(unknown()),
	templates: opt(unknown()),
	/** By the host as the `origin` of a repository names it, also an alias of SSH. */
	trackers: opt(map(Tracker)),
});

/** What the file sets. */
export type Settings = Static<typeof Settings>;

/** The file. */
export const JiraFile = defineConfigFile({
	name: "tenant.issues-to-jira.json",
	format: "jsonc",
	schema: Settings,
	display: { "/trackers": "value" },
	// The file can still name the variable with the old key of Jira: no session may get it.
	keyVariables: ["/jira/key", "/trackers/*/key"],
	reporters: [],
});

/** The host whose public issues can be read without a setting. */
const GITHUB = "github.com";
const GITHUB_TRACKER: TrackerSettings = { kind: "github", api: "https://api.github.com" };

/** The settings of the strongest layer that has the file, the device policy's before the Pi's. */
export function settingsOf({ layers }: ConfigState<Settings, Settings>): Settings | "unreadable" {
	for (const layer of [layers.admin, layers.pi]) {
		if (layer.kind === "absent") continue;
		// Pi Roam keeps the last good value of a broken file. A key must not go where the file no longer says.
		if (layer.kind === "unreadable" || layer.sources.some(({ kept }) => kept)) return "unreadable";
		const { value } = layer;
		return Object.values(value.trackers ?? {}).every(({ api }) => isSafe(api)) ? value : "unreadable";
	}
	return {};
}

/** Whether a key may go to `address`, by the parts that the request will use, not by its text. */
function isSafe(address: string): boolean {
	const url = URL.parse(address);
	if (url === null || url.username !== "" || url.password !== "") return false;
	return url.protocol === "https:" || (url.protocol === "http:" && OWN_HOSTS.includes(url.hostname));
}

/** The tracker with the issues of a repository at `host`. */
function trackerOf(settings: Settings | "unreadable", host: string): TrackerSettings | undefined {
	if (settings === "unreadable") return undefined;
	const { trackers = {} } = settings;
	if (Object.hasOwn(trackers, host)) return trackers[host];
	return host === GITHUB ? GITHUB_TRACKER : undefined;
}

/** The same for `repository`. Throws when the file names none. */
export function trackerFor(settings: Settings | "unreadable", repository: string): TrackerSettings {
	const [host = ""] = repository.split("/");
	const tracker = trackerOf(settings, host);
	if (tracker === undefined) throw new Failure("no-tracker", host);
	return tracker;
}

/** The value of the variable that `reference` (`$NAME`) names; `undefined`: the server has none. No failure shows it. */
export function keyOf(reference: string): string | undefined {
	const value = process.env[reference.slice(1)]?.trim();
	// A line break in a header would end it.
	if (value === undefined || value === "" || /[^\x21-\x7e]/.test(value)) return undefined;
	keepSecret(value);
	return value;
}

/** What the page is told of the file: no key. */
export function setupOf(settings: Settings | "unreadable"): Omit<Setup, "jira"> {
	if (settings === "unreadable") return { broken: true, unused: [] };
	return {
		broken: false,
		unused: (["jira", "templates"] as const).filter((part) => settings[part] !== undefined),
	};
}
