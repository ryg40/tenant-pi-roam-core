// What hc says of its terminals: which there are, and in which folder one works.

import { existsSync, readFileSync } from "node:fs";
import { realpath } from "node:fs/promises";
import { homedir } from "node:os";
import { isAddress, type Terminal } from "./own.ts";
import { environment, Refusal, run } from "./run.ts";
import { type Fields, fieldsOf, listFrom, textOf } from "./wire.ts";

/** What hc needs to find its core. */
const ENVIRONMENT = ["PATH", "HOME", "USER", "LANG", "XDG_RUNTIME_DIR", "XDG_CONFIG_HOME", "HC_SOCKET", "HC_SESSION"];

/**
 * The live terminals of this machine by their place, and how many of other machines there are. With a `folder`: only
 * those that work in it or below it, with links followed.
 */
export async function liveTerminals(
	folder: string | null,
): Promise<{ readonly terminals: Terminal[]; readonly others: number }> {
	const { terminals: listed } = fieldsOf(await ask(["ls", "--json"]));
	const all = listFrom(listed).filter(({ address }) => isAddress(textOf(address)));
	const here = all.filter(({ address }) => !textOf(address).includes("/"));
	const terminals = (folder === null ? here : await inFolder(here, folder))
		.map((fields) => ({
			address: textOf(fields.address),
			name: textOf(fields.name),
			title: textOf(fields.title),
			place: textOf(fieldsOf(fields.labels).where),
			folder: withTilde(textOf(fields.cwd)),
		}))
		.sort(
			(a, b) => a.folder.localeCompare(b.folder) || a.address.localeCompare(b.address, undefined, { numeric: true }),
		);
	return { terminals, others: all.length - here.length };
}

async function inFolder(terminals: readonly Fields[], folder: string): Promise<Fields[]> {
	const asked = await realOf(folder);
	const real = await Promise.all(terminals.map(({ cwd }) => realOf(textOf(cwd))));
	return terminals.filter((_, index) => `${real[index]}/`.startsWith(`${asked}/`));
}

/** `path` with its links followed, or as it is when it is not there. */
async function realOf(path: string): Promise<string> {
	return await realpath(path).catch(() => path);
}

/** The terminal `address` of this machine; a `Refusal` for one of another machine and for one that ended. */
export async function terminalAt(
	address: string,
): Promise<{ readonly folder: string; readonly name: string; readonly title: string }> {
	if (!isAddress(address)) throw new Refusal("no-terminal");
	if (address.includes("/")) throw new Refusal("other-machine");
	const terminal: Fields = fieldsOf(await ask(["get", address, "--json"]));
	if (terminal.state !== "live") throw new Refusal("no-terminal");
	const folder = textOf(terminal.cwd);
	if (!folder.startsWith("/")) throw new Refusal("no-folder");
	return { folder, name: textOf(terminal.name) || address, title: textOf(terminal.title) };
}

/** `path` as a person reads it, with `~` for the home folder. */
export function withTilde(path: string): string {
	const home = homedir();
	return path === home || path.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path;
}

/**
 * Without `XDG_RUNTIME_DIR`: where the core of this account listens, for a program that starts `hc`. `hc` gets no state
 * folder here, so it finds neither a socket there nor the file with the place. Else `hc` finds the socket itself.
 */
function coreSocket(): { readonly HC_SOCKET?: string } {
	const { HC_SOCKET, HC_SESSION, XDG_RUNTIME_DIR, XDG_STATE_HOME } = process.env;
	if (HC_SOCKET || XDG_RUNTIME_DIR) return {};
	const session = HC_SESSION || "default";
	// Without a runtime folder, as on macOS, hc listens in its state folder. It stays there when the runtime folder comes
	// later, and core.lock says so. Any other place in that file can belong to another hc by now.
	const state = `${XDG_STATE_HOME || `${homedir()}/.local/state`}/herdr-core/${session}`;
	const own = `${state}/${session}.sock`;
	const stayed = existsSync(`${state}/core.lock`) && readFileSync(`${state}/core.lock`, "utf8") === own;
	const runtime = `/run/user/${process.getuid?.() ?? 0}`;
	return { HC_SOCKET: stayed || !existsSync(runtime) ? own : `${runtime}/herdr-core/${session}.sock` };
}

async function ask(args: readonly string[]): Promise<unknown> {
	const { code, out, error } = await run("hc", args, "no-hc", {
		// Without a folder for its state, hc cannot start a core of its own (as in `engine/hc.mjs` of `hc-chat`).
		env: { ...environment(ENVIRONMENT), ...coreSocket(), XDG_STATE_HOME: "/dev/null" },
		cwd: "/",
		maxBytes: 16 * 1024 * 1024,
	});
	let answer: unknown;
	try {
		answer = JSON.parse(out.toString("utf8"));
	} catch {
		throw new Refusal("no-hc", error);
	}
	if (code === 0) return answer;
	const failure = fieldsOf(fieldsOf(answer).error);
	throw new Refusal(failure.kind === "not_found" ? "no-terminal" : "no-hc", textOf(failure.message));
}
