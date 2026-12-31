// The computer that holds servr's data, asked with one program (`bridge.ts`). Which computer that is, is the key
// `remote` of servr's own configuration, read anew for each ask as servr does; without the key it is this one. The ask
// goes over ssh with servr's own options.

import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import { promisify } from "node:util";
import { inflate } from "node:zlib";
import { checkValue, nullable, obj, opt, type Schema, str } from "@earendil-works/pi-roam/v1";
import { BRIDGE } from "./bridge.ts";
import { Failure } from "./own.ts";
import { run, ServrFailure } from "./run.ts";
import { httpsOrigin, originHere } from "./servr-address.ts";
import { servrHere } from "./servr-here.ts";

/** Longer than the program's own limit (50 s) with the connection (10 s), so it ends before this does. */
const ASK_MS = 65_000;

/** The most bytes of an answer: more than all options and rounds of a session. */
const ANSWER_MAX = 96 * 1024 * 1024;

const inflated = promisify(inflate);

/** One ask: `op` with its words. `servr`: the configured folder of servr on that computer. */
export type Ask = { readonly op: string; readonly servr: string | undefined; readonly [word: string]: unknown };

/** What the program answers around the answer itself: a failure, and the page token of Walkr as it is now. */
const Envelope = obj({ failure: opt(Failure), token: opt(nullable(str())) });

/** The answer to `ask` in the form of `answer`. `onToken` gets the page token of Walkr, also with a failure. */
export async function ask<T>(
	{ servr: configured, ...words }: Ask,
	answer: Schema<T>,
	onToken?: (token: string | null) => void,
	givenRemote?: string | null,
): Promise<T> {
	const remote = givenRemote === undefined ? await remoteHost() : givenRemote;
	const servr = await servrOn(remote, configured);
	const asked = Buffer.from(JSON.stringify({ servr, ...words })).toString("base64");
	const { code, stdout } = await python(`${BRIDGE}\nmain("${asked}")\n`, remote);
	if (code !== 0) throw new ServrFailure("failed");
	return decodeEnvelope(stdout, answer, onToken);
}

/**
 * The folder of servr for the program: the configured one, or the one on this computer. `""`: the program looks for it
 * where it runs, on the computer `remote`, or there is none.
 */
export async function servrOn(remote: string | null, configured: string | undefined): Promise<string> {
	if (configured !== undefined) return configured;
	return remote === null ? ((await servrHere(SERVR_MODULE)) ?? "") : "";
}

/** The module by which the program knows servr's folder (`has_modules` in `bridge.ts`). */
const SERVR_MODULE = "walkr_front.py";

/** Whether there is a servr to ask, or a setting that names one: what is wrong with a setting, the pages say. */
export async function hasServr(configured: string | undefined): Promise<boolean> {
	if (configured !== undefined) return true;
	try {
		if ((await remoteHost()) !== null) return true;
	} catch {
		return true;
	}
	return (await servrHere(SERVR_MODULE)) !== undefined;
}

/** Inflates and validates one compressed bridge envelope, updating `onToken` even on failure. */
export async function decodeEnvelope<T>(
	stdout: Buffer,
	answer: Schema<T>,
	onToken?: (token: string | null) => void,
): Promise<T> {
	const { answer: said, ...around } = await parsed(stdout);
	checked(Envelope, around);
	const { failure, token } = around;
	if (token !== undefined) onToken?.(token);
	if (failure !== undefined) throw new ServrFailure(failure.why, failure.detail);
	checked(answer, said);
	return said;
}

/** Fails unless `value` has the shape of `schema`: it comes from another program, often on another computer. */
function checked<T>(schema: Schema<T>, value: unknown): asserts value is T {
	if (checkValue(schema, value) !== undefined) throw new ServrFailure("unreadable");
}

/** Runs `program` with python where the data is. The program comes on standard input: no argument holds a word of it. */
async function python(program: string, remote: string | null) {
	const args = ["-I", "-B", "-"];
	if (remote === null) return run("python3", args, program, ASK_MS);
	const ran = await run("ssh", [...SSH_OPTIONS, "--", remote, ["python3", ...args].join(" ")], program, ASK_MS);
	if (ran.code === 255) throw new ServrFailure("connection");
	if (ran.code === 127) throw new ServrFailure("no-program", "python3");
	return ran;
}

/** The options of servr's own ssh call (`cli_shared.py`, `SSH_OPTIONS`): it asks nothing and forwards nothing. */
export const SSH_OPTIONS = ["-o", "BatchMode=yes", "-o", "ConnectTimeout=10", "-T", "-a", "-x"];

/** A plain ssh destination, by servr's own rule (`artifactr_store.py`, `REMOTE`): never an option. */
const REMOTE = /^(?:[A-Za-z0-9_][A-Za-z0-9._-]{0,31}@)?[A-Za-z0-9][A-Za-z0-9._-]{0,252}$/;

/** The key `remote` of servr's configuration; `null`: the data is on this machine. */
export async function remoteHost(): Promise<string | null> {
	const { XDG_CONFIG_HOME: xdg } = process.env;
	const folder = xdg !== undefined && isAbsolute(xdg) ? xdg : join(homedir(), ".config");
	let config: unknown;
	try {
		config = JSON.parse(await readFile(join(folder, "tenant-servr", "config.json"), "utf8"));
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
		throw new ServrFailure("config");
	}
	if (!isRecord(config)) throw new ServrFailure("config");
	const remote = config.remote ?? null;
	if (remote !== null && (typeof remote !== "string" || !REMOTE.test(remote))) throw new ServrFailure("config");
	return remote;
}

/** servr's public address on the computer that holds the data; `null`: it has none, or it can't be asked now. */
export async function servrOrigin(): Promise<string | null> {
	try {
		const remote = await remoteHost();
		if (remote === null) return await originHere();
		const { stdout } = await python(ORIGIN_PROGRAM, remote);
		return httpsOrigin(JSON.parse(stdout.toString("utf8")));
	} catch {
		// The page itself says what is wrong with the connection or the file.
		return null;
	}
}

/** The program for `python3` on the other computer: it prints this one value of servr's configuration as JSON. */
const ORIGIN_PROGRAM = `
import json, os
folder = os.environ.get('XDG_CONFIG_HOME', '')
if not os.path.isabs(folder):
    folder = os.path.join(os.path.expanduser('~'), '.config')
with open(os.path.join(folder, 'tenant-servr', 'config.json'), encoding='utf-8') as file:
    print(json.dumps(json.load(file).get('publicOrigin')))
`;

async function parsed(stdout: Buffer): Promise<Record<string, unknown>> {
	let said: unknown;
	try {
		said = JSON.parse((await inflated(stdout, { maxOutputLength: ANSWER_MAX })).toString("utf8"));
	} catch {
		throw new ServrFailure("unreadable");
	}
	if (!isRecord(said)) throw new ServrFailure("unreadable");
	return said;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
