// Who gets a notice: each device with the switch on, while its sign-in lasts and its person is an owner. A notice has
// the name of the space and nothing else of a task or an agent; the one of a done agent opens its terminal.

import { type Context, isChordError, type PiRoamPrincipal, reportWarning } from "@earendil-works/pi-roam/v1";
import type { ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import type { Done } from "./agents.ts";
import { Notices } from "./own.ts";
import { mustShow, type PushKeys, push } from "./push.ts";
import type { Device } from "./store.ts";

/** What a notice needs of the plugin's host. */
export type NoticeUses = {
	readonly devices: (ctx: Context) => Promise<readonly Device[]>;
	readonly forgetDevice: (endpoint: string, ctx: Context) => Promise<unknown>;
	readonly pushKeys: (ctx: Context) => Promise<PushKeys>;
	/** The sign-in of a device as a principal; `undefined`: it ended. */
	readonly signedIn: (device: Device, ctx: Context) => Promise<PiRoamPrincipal | undefined>;
	readonly runtime: { readonly value: ServerRuntime };
};

/** Tells the devices that want `kind` of one new thing in each of `spaces`: one notice for each space. */
export async function tell(
	kind: "tasks" | "blocked",
	spaces: readonly string[],
	uses: NoticeUses,
	ctx: Context,
): Promise<void> {
	const payloads = [...Map.groupBy(spaces, (space) => space)].map(([space, { length }]) =>
		JSON.stringify({ kind, space, count: length }),
	);
	await send(({ wants }) => (wants[kind] ? payloads : []), uses, ctx);
}

/** Tells the devices that want it of `agents` that are done: one notice for each, because it opens that agent. */
export async function tellDone(agents: readonly Done[], uses: NoticeUses, ctx: Context): Promise<void> {
	const of = { off: [], coordinators: agents.filter((one) => one.coordinator), all: agents };
	await send(
		({ endpoint, wants }) =>
			of[wants.done].map(({ space, address }) =>
				JSON.stringify({ kind: "done", space, count: 1, address, mustShow: mustShow(endpoint) }),
			),
		uses,
		ctx,
	);
}

/** Sends each device the payloads that `payloadsFor` has for it. */
async function send(payloadsFor: (device: Device) => readonly string[], uses: NoticeUses, ctx: Context): Promise<void> {
	const wanting = (await uses.devices(ctx)).flatMap((device) => {
		const payloads = payloadsFor(device);
		return payloads.length === 0 ? [] : [{ device, payloads }];
	});
	if (wanting.length === 0) return;
	const keys = await uses.pushKeys(ctx);
	await Promise.all(
		wanting.map(async ({ device, payloads }) => {
			try {
				if (!(await mayStillKnow(device, uses, ctx))) return void (await uses.forgetDevice(device.endpoint, ctx));
				for (const payload of payloads)
					if ((await push(device, payload, keys, ctx)) === "gone")
						return void (await uses.forgetDevice(device.endpoint, ctx));
			} catch (error) {
				reportWarning(`owner-tasks: a notice was not sent (${String(error)})`, ctx);
			}
		}),
	);
}

/** Whether the device's sign-in lasts and its person is an owner now: holding the owners' object as them says so. */
async function mayStillKnow(device: Device, { signedIn, runtime }: NoticeUses, ctx: Context): Promise<boolean> {
	const principal = await signedIn(device, ctx);
	if (principal === undefined) return false;
	return await runtime.value.host.root(
		async (own) => {
			try {
				(await own.get(Notices, {})).release();
				return true;
			} catch (error) {
				if (isChordError(error) && error.code === "forbidden") return false;
				throw error;
			}
		},
		ctx,
		{ principal },
	);
}
