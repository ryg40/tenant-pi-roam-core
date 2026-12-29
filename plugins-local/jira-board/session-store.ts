// The store of ticket sessions: one session per Jira site and ticket key. Survives server restarts.

import {
	type FacetHost,
	method,
	nullable,
	obj,
	type PiRoamPrincipal,
	str,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { Key } from "./own.ts";
import { jiraBoardPlugin } from "./plugin.ts";

/** One stored link between a Jira ticket and its Pi Roam session. */
const TicketSessions = jiraBoardPlugin.table("ticket-sessions", {
	version: 1,
	columns: { site: str(), key: str(), session: WorkspaceId },
	key: ["site", "key"],
});

/** The store of ticket sessions, once per server. */
export const SessionStore = jiraBoardPlugin.local("session-store", {
	version: 1,
	params: {},
	members: {
		/** Incremented on every write so open ticket objects refresh their `session` value. */
		version: str(),
		/** Reads the session id stored for `(site, key)`, or `null`. */
		get: method(obj({ site: str(), key: Key }), nullable(WorkspaceId)),
		/** Stores the session id for `(site, key)`. */
		put: method(obj({ site: str(), key: Key, session: WorkspaceId })),
		/** Removes the stored session for `(site, key)`. */
		forget: method(obj({ site: str(), key: Key })),
	},
});

/** Serves `SessionStore` on `host`. */
export function serveSessionStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(SessionStore, (_params, self) => {
		const table = self.table(TicketSessions);
		const version = self.writable("0");
		let count = 0;
		const bump = () => version.set(String(++count));
		return {
			version: self.derive([version], ([one]) => one),
			get: ({ site, key }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(table, { site, key });
					return row?.session ?? null;
				}, ctx),
			put: async ({ site, key, session }, ctx) => {
				await self.tx(async (tx) => {
					tx.put(table, { site, key, session });
					return null;
				}, ctx);
				bump();
				return null;
			},
			forget: async ({ site, key }, ctx) => {
				await self.tx(async (tx) => {
					tx.delete(table, { site, key });
					return null;
				}, ctx);
				bump();
				return null;
			},
		};
	});
}
