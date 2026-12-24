// What the plugin keeps: when each task was first seen (a task that is here had its notice), the devices that want
// notices, and the key pair that the push services know this Pi by.

import {
	arr,
	bool,
	EpochMs,
	type FacetHost,
	json,
	lt,
	method,
	nullable,
	obj,
	PersonId,
	type PiRoamPrincipal,
	query,
	SignInId,
	type Static,
	str,
} from "@earendil-works/pi-roam/v1";
import { Endpoint, Wants } from "./own.ts";
import { ownerTasksPlugin } from "./plugin.ts";
import { newKeyPair, PushKeys } from "./push.ts";

/** A device with a switch on: whose it is, by which sign-in, and how its browser is reached. */
export const Device = obj({
	endpoint: Endpoint,
	person: PersonId,
	signIn: SignInId,
	wants: Wants,
	keys: obj({ p256dh: str(), auth: str() }),
});

/** A device with a switch on. */
export type Device = Static<typeof Device>;

const Seen = obj({ key: str(), at: EpochMs });

/** The plugin's store, once per server. */
export const Store = ownerTasksPlugin.local("store", {
	version: 1,
	params: {},
	members: {
		seen: method(undefined, arr(Seen)),
		/** Adds first sights, and forgets the ones of long ago. */
		see: method(arr(Seen)),
		devices: method(undefined, arr(Device)),
		/** Whether some device wants a notice for a blocked or a done agent. */
		agentsWanted: bool(),
		setDevice: method(Device),
		forgetDevice: method(Endpoint),
		/** The key pair, made at the first call. */
		pushKeys: method(undefined, PushKeys),
	},
});

/** How long a first sight is kept. Only a task that is open for longer would get a second notice. */
const KEEP_MS = 90 * 24 * 60 * 60 * 1000;

const SeenTasks = ownerTasksPlugin.table("seen", {
	version: 1,
	columns: { key: str(), at: EpochMs },
	key: ["key"],
});

const Devices = ownerTasksPlugin.table("devices", {
	version: 1,
	columns: { endpoint: str(), device: json(Device, { version: 1 }) },
	key: ["endpoint"],
});

const Keys = ownerTasksPlugin.document("push-keys", {
	schema: obj({ pair: nullable(PushKeys) }),
	version: 1,
	initial: () => ({ pair: null }),
	persist: true,
	// One small value that is written once.
	checkpointWhen: () => true,
});

/** More devices than an owner has. */
const DEVICES_MAX = 100;

/** Serves `Store` on `host`. */
export function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(Store, (_params, self) => {
		const seen = self.table(SeenTasks);
		const devices = self.table(Devices);
		const keys = self.document(Keys);
		const live = self.query(devices, query(Devices), DEVICES_MAX);
		return {
			seen: (ctx) =>
				self.tx(async (tx) => {
					const rows: Static<typeof Seen>[] = [];
					for await (const { key, at } of tx.rows(seen, query(SeenTasks))) rows.push({ key, at });
					return rows;
				}, ctx),
			see: (rows, ctx) =>
				self.tx(async (tx) => {
					tx.deleteWhere(seen, (row) => lt(row.at, (Date.now() - KEEP_MS) as EpochMs));
					for (const row of rows) tx.put(seen, row);
					return null;
				}, ctx),
			devices: (ctx) =>
				self.tx(
					async (tx) => (await tx.page(devices, query(Devices), DEVICES_MAX)).items.map(({ device }) => device),
					ctx,
				),
			agentsWanted: self.derive([live], ([rows]) =>
				rows.some(({ device: { wants } }) => wants.blocked || wants.done !== "off"),
			),
			setDevice: (device, ctx) =>
				self.tx(async (tx) => {
					tx.put(devices, { endpoint: device.endpoint, device });
					return null;
				}, ctx),
			forgetDevice: (endpoint, ctx) =>
				self.tx(async (tx) => {
					tx.delete(devices, { endpoint });
					return null;
				}, ctx),
			pushKeys: (ctx) =>
				self.tx(async (tx) => {
					const draft = await tx.draft(keys);
					draft.pair ??= newKeyPair();
					return { ...draft.pair };
				}, ctx),
		};
	});
}
