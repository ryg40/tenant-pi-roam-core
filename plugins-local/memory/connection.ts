// Where the OpenViking server is and the key for it, as the agents of this computer have it. A short form of
// `resolveConnection` in tenant-pi's `packages/openviking-pi/shared/credentials.mjs`: the environment before
// `ovcli.conf`. Read again for each request, so a new key works without a restart. `root_api_key` is never used.

import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { obj, opt, str } from "@earendil-works/pi-roam/v1";
import { type ConfigState, defineConfigFile } from "@earendil-works/pi-roam/v1/server";
import { MemoryFailure } from "./failure.ts";

/**
 * `{ "connection": "/path/to/ovcli.conf" }`: the file that names the server and the key, in place of the environment
 * and `~/.openviking/ovcli.conf`. The key itself has no place here.
 */
export const MemoryFile = defineConfigFile({
	name: "tenant.memory.json",
	format: "json",
	schema: obj({ connection: opt(str({ pattern: "^/", max: 4096 })) }),
	display: { "/connection": "value" },
	reporters: [],
});

type Settings = { readonly connection?: string };

/** The connection file that the settings name, the device policy's before the Pi's; `undefined`: none. */
export function connectionFileOf({ layers }: ConfigState<Settings, Settings>): string | undefined {
	for (const layer of [layers.admin, layers.pi]) {
		const value = layer.kind === "read" ? layer.value : layer.kind === "unreadable" ? layer.held?.value : undefined;
		if (value?.connection !== undefined) return value.connection;
	}
	return undefined;
}

/** A server and the headers that sign a request to it. */
export type Connection = { readonly url: string; readonly headers: Readonly<Record<string, string>> };

/** Whether `a` and `b` are the same server with the same key, account and user. */
export function isSameConnection(a: Connection, b: Connection): boolean {
	const names = Object.keys(a.headers);
	return (
		a.url === b.url &&
		names.length === Object.keys(b.headers).length &&
		names.every((name) => a.headers[name] === b.headers[name])
	);
}

/** The connection: `file` alone when it is set, else the environment and then `ovcli.conf`. */
export async function connectionOf(file: string | undefined): Promise<Connection> {
	const env = (name: string) => (file === undefined ? text(process.env[name]) : undefined);
	const path = file ?? env("OPENVIKING_CLI_CONFIG_FILE") ?? join(homedir(), ".openviking", "ovcli.conf");
	const conf = await confAt(path);
	const url = env("OPENVIKING_URL") ?? env("OPENVIKING_BASE_URL") ?? text(conf.url);
	const key = env("OPENVIKING_BEARER_TOKEN") ?? env("OPENVIKING_API_KEY") ?? text(conf.api_key);
	const account = env("OPENVIKING_ACCOUNT") ?? text(conf.account);
	const user = env("OPENVIKING_USER") ?? text(conf.user);
	if (url === undefined || !/^https?:$/.test(URL.parse(url)?.protocol ?? "")) throw new MemoryFailure("config");
	return {
		url: url.replace(/\/+$/, ""),
		headers: {
			...(key === undefined ? {} : { Authorization: `Bearer ${key}` }),
			...(account === undefined ? {} : { "X-OpenViking-Account": account }),
			...(user === undefined ? {} : { "X-OpenViking-User": user }),
		},
	};
}

/** The object in the file at `path`, which another program owns; empty without the file: the environment may do. */
async function confAt(path: string): Promise<Readonly<Record<string, unknown>>> {
	try {
		const conf: unknown = JSON.parse(await readFile(path, "utf8"));
		if (typeof conf === "object" && conf !== null) return conf as Record<string, unknown>;
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
	}
	// The parser's own message can quote the file, so it goes nowhere.
	throw new MemoryFailure("config");
}

/** `value` trimmed when it is a text with something in it. */
function text(value: unknown): string | undefined {
	return typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;
}
