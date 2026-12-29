// The public address of servr's own server, for the button "Open in the browser" (`pop-out.tsx`): the key `publicOrigin`
// of servr's configuration. That file names secrets too, so this takes the one value, and nothing else of the file goes
// to a page, a log or an error. Every plugin with a page of servr has this same file, because a plugin cannot import
// from another one: change all of them together.

import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import type { FacetHost, PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { admitOwner } from "@earendil-works/pi-roam/v1/server";
import { ServrAddress } from "./own.ts";

/** Serves the address to owners. `read` runs each time that a page asks after a while without one. */
export function serveServrAddress(host: FacetHost<PiRoamPrincipal>, read: () => Promise<string | null>): void {
	host.serve(
		ServrAddress,
		(_params, _principal, _admitted, own) => {
			const origin = own.writable<string | null>(null);
			own.onLive(async () => origin.set(await read()));
			return { origin: own.derive([origin], ([now]) => now) };
		},
		{ admit: admitOwner },
	);
}

/** The address in the configuration of this computer; `null`: none, no https origin, or no readable file. */
export async function originHere(): Promise<string | null> {
	const { XDG_CONFIG_HOME: xdg } = process.env;
	const folder = xdg !== undefined && isAbsolute(xdg) ? xdg : join(homedir(), ".config");
	try {
		return httpsOrigin(JSON.parse(await readFile(join(folder, "tenant-servr", "config.json"), "utf8")).publicOrigin);
	} catch {
		// The words of the error can quote the file.
		return null;
	}
}

/** `value` in small letters, as servr reads it, when it is an https address. servr takes only a plain origin here. */
export function httpsOrigin(value: unknown): string | null {
	const origin = String(value).toLowerCase();
	return origin.startsWith("https://") ? origin : null;
}
