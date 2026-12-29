// Starts hc for an owner with `hc server start`, which uses a core that listens already. hc puts its core and the
// holders of its terminals into systemd units or a launchd job of their own, so they outlive this server.

import { execFile } from "node:child_process";
import { constants } from "node:fs";
import { access, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { type Context, sleep } from "@earendil-works/pi-roam/v1";
import type { CoreState, Overview, StartBy } from "./own.ts";

/** hc itself waits 15 s for an older core to end, and 15 s for the new one. */
const START_MS = 45_000;

/** The one start of hc for all pages, and what they show of it. */
export class CoreStart {
	readonly #show: (state: CoreState) => void;
	#starting = false;
	/** Whether an opened window may still start hc in this run of the server. */
	#opens = true;
	#absent = false;
	/** Why the last start failed. */
	#failure: string | undefined;
	/** Whether hc was started here since the last wait began. */
	#started = false;
	#wake = () => {};

	constructor(show: (state: CoreState) => void) {
		this.#show = show;
	}

	/** Takes each new state of the link. hc that was seen here once and is gone was stopped: no window starts it again. */
	saw(now: Overview): void {
		this.#absent = now.kind === "lost" && now.why === "no-core";
		if (now.kind === "live") {
			this.#opens = false;
			this.#failure = undefined;
			this.#show({ kind: "unknown" });
		} else if (this.#absent) void this.#look();
	}

	/** Starts hc, once for all who ask at the same time. A window that opened gets one start in a run of the server. */
	async start(by: StartBy): Promise<void> {
		if (this.#starting || !this.#absent || (by === "window" && !this.#opens)) return;
		this.#starting = true;
		this.#show({ kind: "starting" });
		const program = await findHc();
		if (program !== undefined) {
			this.#opens = false;
			this.#failure = await run(program);
		}
		this.#starting = false;
		if (program === undefined || this.#failure !== undefined) return await this.#look();
		this.#started = true;
		this.#wake();
	}

	/** Waits `ms` before the next try of the link, or until hc was started here. */
	async pause(ms: number, ctx: Context): Promise<void> {
		const { promise, resolve } = Promise.withResolvers<void>();
		this.#wake = resolve;
		if (!this.#started) await Promise.race([sleep(ms, ctx), promise]);
		this.#started = false;
	}

	/** Shows whether there is an hc to start, and why the last start failed. */
	async #look(): Promise<void> {
		if (this.#starting) return;
		const state: CoreState =
			(await findHc()) === undefined
				? { kind: "missing", command: await installCommand() }
				: this.#failure === undefined
					? { kind: "stopped", opens: this.#opens }
					: { kind: "failed", detail: this.#failure };
		if (this.#absent && !this.#starting) this.#show(state);
	}
}

/** The program `hc` of the server's `PATH`. */
async function findHc(): Promise<string | undefined> {
	for (const folder of (process.env.PATH ?? "").split(delimiter)) {
		const program = join(folder, "hc");
		if (folder !== "" && (await isProgram(program))) return program;
	}
	return undefined;
}

async function isProgram(path: string): Promise<boolean> {
	try {
		await access(path, constants.X_OK);
		return (await stat(path)).isFile();
	} catch {
		return false;
	}
}

/** The command that installs the hc of a build of Pi Roam Core on this computer; `null` without such a build. */
async function installCommand(): Promise<string | null> {
	const cache = process.env.XDG_CACHE_HOME || join(homedir(), ".cache");
	const script = join(cache, "tenant-pi-roam/channel-core/hc/install.sh");
	try {
		await access(script);
		return `sh '${script.replaceAll("'", "'\\''")}'`;
	} catch {
		return null;
	}
}

/** Runs `hc server start`; answers why it failed. */
function run(program: string): Promise<string | undefined> {
	const { promise, resolve } = Promise.withResolvers<string | undefined>();
	const options = { cwd: homedir(), env: coreEnvironment(process.env), timeout: START_MS };
	execFile(program, ["server", "start"], options, (error, _out, said) => {
		if (error === null) resolve(undefined);
		else if (error.killed) resolve(`no answer in ${START_MS / 1000} s`);
		else resolve((said.trim().split("\n").at(-1) || error.message).slice(0, 300).toWellFormed());
	});
	return promise;
}

/**
 * What hc gets of the server's environment, and each terminal from hc: what a login gives, and hc's own variables. No
 * other one, so no secret and nothing of Pi Roam. hc itself takes out those of an SSH login, and reads the login's
 * settings then.
 */
const PASSED = [
	"HOME",
	"USER",
	"LOGNAME",
	"SHELL",
	"LANG",
	"LC_ALL",
	"LC_CTYPE",
	"TZ",
	"TMPDIR",
	"ZDOTDIR",
	"XDG_RUNTIME_DIR",
	"XDG_CONFIG_HOME",
	"XDG_DATA_HOME",
	"XDG_STATE_HOME",
	"XDG_CACHE_HOME",
	"DISPLAY",
	"WAYLAND_DISPLAY",
	"XAUTHORITY",
	"DBUS_SESSION_BUS_ADDRESS",
	"SSH_AUTH_SOCK",
	"SSH_CONNECTION",
	"SSH_CLIENT",
	"SSH_TTY",
	"HC_SOCKET",
	"HC_SESSION",
];

/** The environment for hc. */
export function coreEnvironment(env: NodeJS.ProcessEnv): Record<string, string> {
	const passed = Object.fromEntries(PASSED.flatMap((name) => (env[name] ? [[name, env[name]]] : [])));
	// The folder with the core's own `pi-roam` (`apps/roam/src/family-command.ts`): both editions share one hc.
	const zsh = env.PI_ROAM_TERMINAL_ZDOTDIR;
	const own = zsh === undefined ? undefined : join(dirname(zsh), "bin");
	const path = (env.PATH ?? "").split(delimiter).filter((folder) => folder !== own);
	return { ...passed, PATH: path.join(delimiter) };
}
