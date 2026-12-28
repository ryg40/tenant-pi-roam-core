// A machine's kept terminals (`KeptTerminals`): pi-env's kept terminal calls bound to one pi-env connection.

import {
	attachTerminal,
	type Connection,
	closeTerminal,
	listTerminals,
	openTerminal,
} from "@earendil-works/pi-roam/v1/server";
import type { KeptTerminals } from "./contract.server.ts";

/** The kept terminals of the machine behind `connection`, each opened with `env` (fork) below its own variables. */
export function keptTerminals(connection: Connection, env: Readonly<Record<string, string>> = {}): KeptTerminals {
	return {
		open: (options) => openTerminal(connection, { ...options, env: { ...env, ...options.env } }),
		attach: (options) => attachTerminal(connection, options),
		list: (scope) => listTerminals(connection, scope),
		close: (scope, id) => closeTerminal(connection, scope, id),
	};
}
