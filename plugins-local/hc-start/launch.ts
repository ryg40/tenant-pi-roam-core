// Starts a terminal with the command and the labels that Herdr gives it, so a Herdr window knows it as its own. The
// scripts are fixed texts: the program and its options are arguments of their own after them.

import { randomBytes } from "node:crypto";
import { homedir, userInfo } from "node:os";
import { basename } from "node:path";
import type { StartOrder } from "./own.ts";

/** The shell that agents start in: the owner's own, as in Herdr. */
function ownShell(): string {
	return process.env.SHELL || userInfo().shell || "/bin/sh";
}

/** The shells that take the script of `agentArgv`. */
const POSIX_SHELLS = new Set(["sh", "bash", "zsh", "dash", "ksh"]);

/** `run` in the owner's interactive shell, which stays open after the agent ends. */
export function agentArgv(run: readonly string[], machine: string | null): readonly string[] {
	if (machine !== null)
		return inShellThere(
			'"$@"; exec "$0" -li',
			"command $argv[2..]; exec $argv[1] -li",
			`"$@"; exec "\${SHELL:-sh}" -i`,
			run,
		);
	const shell = ownShell();
	const name = basename(shell);
	if (name === "fish") return [shell, "-ic", "command $argv[2..]; exec $argv[1] -i", shell, ...run];
	if (POSIX_SHELLS.has(name)) return [shell, "-ic", '"$@"; exec "$0" -i', shell, ...run];
	return ["/bin/sh", "-c", '"$@"; exec "$0" -i', shell, ...run];
}

/** The line before the path of each command that a check found. */
const FOUND = "hc-start-found:";

/** The last line of a check that ran to its end. */
const CHECKED = "hc-start-checked";

/** Asks the shell that agents start in which of `commands` it has. It counts functions, but no aliases. */
export function checkArgv(commands: readonly string[], machine: string | null): readonly string[] {
	const posix = `for c; do unalias -- "$c" 2>/dev/null; p=$(command -v -- "$c" 2>/dev/null) && printf '\\n${FOUND}%s\\t%s\\n' "$c" "$p"; done; printf '\\n${CHECKED}\\n'`;
	const fish = `for c in $argv[2..]; set -l p (command -v $c 2>/dev/null); and printf '\\n${FOUND}%s\\t%s\\n' $c $p[1]; end; printf '\\n${CHECKED}\\n'`;
	if (machine !== null) return inShellThere(posix, fish, posix, commands);
	const shell = ownShell();
	const name = basename(shell);
	if (name === "fish") return [shell, "-ic", fish, shell, ...commands];
	if (POSIX_SHELLS.has(name)) return [shell, "-ic", posix, shell, ...commands];
	return ["/bin/sh", "-c", posix, "sh", ...commands];
}

/** The path of each command that a check found, by its name; `undefined`: the check did not run to its end. */
export function foundBy(output: string): ReadonlyMap<string, string> | undefined {
	const lines = output.split("\n");
	if (!lines.includes(CHECKED)) return undefined;
	return new Map(
		lines
			.filter((line) => line.startsWith(FOUND))
			.map((line) => {
				const [command = "", path = ""] = line.slice(FOUND.length).split("\t");
				return [command, path] as const;
			}),
	);
}

/** The login shell of the other machine, chosen there, as Herdr does it. */
function inShellThere(posix: string, fish: string, fallback: string, args: readonly string[]): readonly string[] {
	const quoted = (script: string) => script.replaceAll("'", "'\\''");
	const script = `shell=\${SHELL:-/bin/sh}
case "\${shell##*/}" in
  fish) exec "$shell" -lic '${quoted(fish)}' "$shell" "$@" ;;
  sh|bash|zsh|dash|ksh) exec "$shell" -lic '${quoted(posix)}' "$shell" "$@" ;;
  *) exec sh -c '${quoted(fallback)}' sh "$@" ;;
esac`;
	return ["sh", "-c", script, "sh", ...args];
}

/** The label that names the one start that made a terminal. Herdr writes the id of the new pane there, in this form. */
export function launchLabel({ id }: Pick<StartOrder, "id">): string {
	return `p${id}`;
}

/** A new id as Herdr makes them. */
export function freshId(prefix: "sp" | "tb"): string {
	return `${prefix}${randomBytes(16).toString("hex")}`;
}

/** The id of the new tab that a start makes, in the form of Herdr. */
export function newTabId({ id }: Pick<StartOrder, "id">): string {
	return `tb${id}`;
}

/** `id` as its own machine knows it: labels hold it so. */
export function localId(id: string, machine: string | null): string {
	return machine !== null && id.startsWith(`${machine}/`) ? id.slice(machine.length + 1) : id;
}

/** The parameters of `terminal.run` for `order`; `run` is empty for the machine's own shell. */
export function runParams(order: StartOrder, folder: string, run: readonly string[]): object {
	const { machine, space, tab, split, name } = order;
	return {
		argv: run.length === 0 ? [] : agentArgv(run, machine),
		cwd: folder,
		env: { TERM: "xterm-256color", COLORTERM: "truecolor", TERM_PROGRAM: "herdr" },
		labels: {
			"herdr.space": space === null ? freshId("sp") : localId(space, machine),
			"herdr.tab": tab === null ? newTabId(order) : localId(tab, machine),
			"herdr.seen": "0",
			"herdr.launch": launchLabel(order),
			// The kit makes the terminal of a first tab the coordinator by this text. Only in a new space is the tab surely the first.
			...(space === null ? { where: `${basename(folder) || "/"} / ${name.trim() || "1"}` } : {}),
			// Herdr's own window places its new pane itself. Each window places this one by these two labels.
			...(tab === null ? (name.trim() === "" ? {} : { "herdr.tab.name": name.trim() }) : { "herdr.split": split }),
		},
		on: machine,
		keep: true,
	};
}

/** The folder of an order: `~` is the home folder, on this machine only. `undefined`: no absolute path. */
export function folderOf(path: string, machine: string | null): string | undefined {
	const folder = machine === null ? path.replace(/^~(?=\/|$)/, () => homedir()) : path;
	return folder.startsWith("/") && !/\p{Cc}/u.test(folder) ? folder : undefined;
}
