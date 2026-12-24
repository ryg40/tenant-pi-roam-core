// The writes: connect, rename, forget. hc gets each text as a value of its own in a JSON message, never in a shell line.

import { type Call, CoreLost, CoreRefusal, json, list, text, withCore } from "./core.ts";
import { causeOf } from "./overview.ts";
import {
	type Changed,
	type Connected,
	type ForgetOrder,
	isHost,
	type Refused,
	type RenameOrder,
	type Why,
} from "./own.ts";

const CHANGED: Changed = { kind: "changed" };

/** A call that did nothing, with the reason for the owner. */
export const refused = (why: Why, detail = ""): Refused => ({ kind: "refused", why, detail });

/** How long hc may take to add a machine: it gives up by itself after 20 seconds without an answer from there. */
const ADD_MS = 45_000;

/**
 * Adds the machine that SSH reaches as `host`. Asked over its socket, hc installs nothing there and asks nobody for a
 * password: it refuses, and only `hc machine add` in a terminal does either. `isNew`: hc's list had no machine with this
 * target just before; `false` also when nobody knows.
 */
export async function connect(host: string): Promise<{ readonly ended: Connected; readonly isNew: boolean }> {
	if (!isHost(host)) return { ended: refused("host"), isNew: false };
	let isNew = false;
	try {
		const { name } = await withCore(async (call) => {
			const { machines } = await call("machine.list", {});
			isNew = !list(machines).some((one) => json(one).target === host);
			return await call("machine.add", { target: host }, ADD_MS);
		});
		return { ended: { kind: "connected", name: text(name) }, isNew };
	} catch (error) {
		return { ended: refusedBy(error, "host"), isNew };
	}
}

/** Gives it another name here. */
export const rename = ({ newName, ...shown }: RenameOrder): Promise<Changed> =>
	onMachine(shown, async (call) => {
		await call("machine.rename", { machine: shown.name, new_name: newName });
		return CHANGED;
	});

/** Takes it out of hc's list here. Nothing changes there. */
export const forget = (shown: ForgetOrder): Promise<Changed> =>
	onMachine(shown, async (call) => {
		await call("machine.rm", { machine: shown.name });
		return CHANGED;
	});

/**
 * Runs `change` when the core with this id still has the name and the address that the page showed. hc's own calls take
 * a name only, so the id is checked on the same connection just before; a change in that moment is not seen.
 */
async function onMachine(
	{ id, name, target }: ForgetOrder,
	change: (call: Call) => Promise<Changed>,
): Promise<Changed> {
	try {
		return await withCore(async (call) => {
			const { machines } = await call("machine.list", {});
			const now = list(machines)
				.map(json)
				.find((one) => one.id === id);
			if (now === undefined) return refused("gone");
			if (now.name !== name || now.target !== target) return refused("changed");
			return await change(call);
		});
	} catch (error) {
		return refusedBy(error, "name");
	}
}

/** What `error` of the core says to the owner; an error of this plugin's own code goes on. `value`: what the owner gave. */
function refusedBy(error: unknown, value: "host" | "name"): Refused {
	if (error instanceof CoreLost) return refused(error.why === "no-core" ? "no-core" : "unknown", error.message);
	if (!(error instanceof CoreRefusal)) throw error;
	const { message } = error;
	switch (error.kind) {
		case "invalid_params":
			return refused(value, message);
		case "needs_login":
			return refused("login", message);
		case "hc_missing":
			return refused("hc-missing", message);
		case "incompatible":
			return refused("incompatible", message);
		case "unreachable":
			return refused(causeOf(message) === "host-key" ? "host-key" : "unreachable", message);
		case "already_added":
			return refused("already", message);
		case "name_taken":
			return refused("taken", message);
		case "machine_unknown":
			return refused("gone");
		default:
			return refused("refused", message);
	}
}
