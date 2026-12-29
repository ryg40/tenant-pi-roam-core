// Fork: which `pi-roam` the agents, plugins and terminals of the app Pi Roam Core find (docs/branches.md, "Pi Roam Core
// beside the full edition"). Its Pis run apart from the usual ones only while each command names the family core
// (`FAMILY_VARIABLE`), which an older `pi-roam` on the person's `PATH` does not read: its `stop` would stop the usual
// Pi. So each server of the family writes a `pi-roam` that runs its own build for the family, and puts it first.

import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { chmod, mkdir, rename, writeFile } from "node:fs/promises";
import { dirname, posix } from "node:path";
import { FAMILY_VARIABLE, piFoldersOn } from "@earendil-works/pi-env";

/** The variable that names the `ZDOTDIR` of This device's terminals (`plugins/environments/this-device.ts`). */
export const TERMINAL_ZDOTDIR = "PI_ROAM_TERMINAL_ZDOTDIR";

/**
 * Makes the `pi-roam` that programs started with `env` (this server's environment, changed here) find the one of the
 * server's own family, on macOS, for the user whose home is `home`; `command` is this build's program and arguments.
 *
 * A server of the family core writes the command and the terminals' start file, then puts the command's folder first on
 * `PATH`; a failure is the start's. Any other server drops both from an environment inherited from the core.
 */
export async function ownCommandFirst(
	env: NodeJS.ProcessEnv,
	home: string,
	command: readonly string[],
	platform: NodeJS.Platform = process.platform,
): Promise<void> {
	if (platform !== "darwin") return;
	const folder = piFoldersOn("darwin", { [FAMILY_VARIABLE]: "core" }, home).data;
	const bin = posix.join(folder, "bin");
	const zsh = posix.join(folder, "zsh");
	const others = (env.PATH ?? "/usr/bin:/bin:/usr/sbin:/sbin").split(":").filter((entry) => entry !== bin);
	if (env[FAMILY_VARIABLE] !== "core") {
		if (env.PATH !== undefined) env.PATH = others.join(":");
		delete env[TERMINAL_ZDOTDIR];
		return;
	}
	await replace(
		posix.join(bin, "pi-roam"),
		`#!/bin/sh\n# Written by Pi Roam Core at each start of a Pi: its own pi-roam.\n${FAMILY_VARIABLE}=core exec ${command.map(quoted).join(" ")} "$@"\n`,
		0o755,
	);
	// The `pi` of the build (`scripts/terminal-pi.sh`). The mark in the second line lets it start another `pi` on `PATH`.
	const pi = posix.join(command.at(-1)!, "../../../pi-coding-agent/pi");
	if (existsSync(pi)) {
		const text = `#!/bin/sh\n# terminal-pi of tenant-pi-roam, written by Pi Roam Core.\nexec ${quoted(pi)} "$@"\n`;
		await replace(posix.join(bin, "pi"), text, 0o755);
	}
	await replace(posix.join(zsh, ".zshenv"), zshenv(bin), 0o644);
	env.PATH = [bin, ...others].join(":");
	env[TERMINAL_ZDOTDIR] = zsh;
}

/**
 * Puts the user's `~/.local/bin` last on `PATH` when it is not there: a service and an app start with a short `PATH`,
 * and the installers of this fork put `hc`, `pi` and the programs of the kit there, which plugins call by their names.
 */
export function userProgramsLast(
	env: NodeJS.ProcessEnv,
	home: string,
	platform: NodeJS.Platform = process.platform,
): void {
	if (platform === "win32") return;
	const bin = posix.join(home, ".local", "bin");
	const folders = (env.PATH ?? "/usr/bin:/bin:/usr/sbin:/sbin").split(":");
	if (!folders.includes(bin)) env.PATH = [...folders, bin].join(":");
}

/**
 * The `.zshenv` of a terminal of the core. A terminal is a login shell, whose start files build `PATH` anew, often with
 * `~/.local/bin` first. This one gives zsh the person's own start files back, then puts `bin` first again once, before
 * the first prompt, when all of them ran.
 */
function zshenv(bin: string): string {
	return `# Written by Pi Roam Core at each start of a Pi, for its terminals: their pi-roam is the core's.
if [[ -n \${PI_ROAM_OWN_ZDOTDIR-} ]]; then export ZDOTDIR=$PI_ROAM_OWN_ZDOTDIR; else unset ZDOTDIR; fi
unset PI_ROAM_OWN_ZDOTDIR
_pi_roam_first() {
	local own=${quoted(bin)}
	path=("$own" "\${(@)path:#$own}")
	precmd_functions=(\${precmd_functions:#_pi_roam_first})
	unfunction _pi_roam_first
}
typeset -ga precmd_functions
precmd_functions+=(_pi_roam_first)
if [[ -r \${ZDOTDIR:-$HOME}/.zshenv ]]; then source "\${ZDOTDIR:-$HOME}/.zshenv"; fi
`;
}

/** `text` as one word of a shell. */
function quoted(text: string): string {
	return `'${text.replaceAll("'", "'\\''")}'`;
}

/** Puts a file with `text` and `mode` at `path` in one step: a shell may be reading the one there. */
async function replace(path: string, text: string, mode: number): Promise<void> {
	await mkdir(dirname(path), { recursive: true, mode: 0o700 });
	const temporary = `${path}.${randomBytes(6).toString("hex")}`;
	await writeFile(temporary, text, { flag: "wx" });
	await chmod(temporary, mode);
	await rename(temporary, path);
}
