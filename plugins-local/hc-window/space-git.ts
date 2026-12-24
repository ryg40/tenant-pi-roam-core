// The Git facts of each space for the rail: the branch and the distance from its upstream, in the folder where the first
// terminal of the space is now. hc does not know them, so it runs one short program on each machine that reads all folders
// there. It only reads: no lock, no fetch, no look at the files of the work tree.

import { CoreLink, LinkLost } from "./core-link.ts";
import { machineOf } from "./layout.ts";
import type { Live, SpaceGit } from "./own.ts";
import { json, text } from "./wire.ts";

/** How long each folder may take, and with it the program on a machine, in seconds: less than a call waits. */
const LIMIT_S = 8;

/**
 * How long a machine rests after a read that ran out of time. Each such read can leave Git programs there that no signal
 * ends, one for each folder on a dead mount, and with a read every 30 seconds they would pile up.
 */
const REST_MS = 5 * 60_000;

/** The most folders that one program reads: a list of arguments has a limit. */
const MAX_FOLDERS = 200;

/** The longest name that goes to the page. */
const MAX_NAME = 200;

/**
 * Prints a line for each folder in a repository: its number, ahead, behind, the ref of HEAD, the common Git folder. The
 * limits are those of `tenant.hc-files` (`git-run.ts`): no transport, and 1 GiB of data. All folders are read at one time,
 * so each has the whole time: one on a dead mount can hang so that no signal ends it, and it holds up no other one.
 */
const SCRIPT = `
unset GIT_DIR GIT_WORK_TREE GIT_COMMON_DIR GIT_INDEX_FILE
export GIT_OPTIONAL_LOCKS=0 GIT_NO_LAZY_FETCH=1 GIT_ALLOW_PROTOCOL= GIT_TERMINAL_PROMPT=0 GIT_PAGER=cat LC_ALL=C
ulimit -d 1048576 2>/dev/null
line='
'
read_one() {
	head=$(git -C "$2" rev-parse --symbolic-full-name HEAD --path-format=absolute --git-common-dir 2>/dev/null) || return
	common=\${head#*"$line"}
	case $common in *"$line"*) return ;; esac
	counts=$(git -C "$2" rev-list --left-right --count 'HEAD...@{upstream}' 2>/dev/null) || counts='0	0'
	printf '%s\\t%s\\t%s\\t%s\\n' "$1" "$counts" "\${head%%"$line"*}" "$common"
}
next=0
for folder do
	read_one "$next" "$folder" &
	next=$((next + 1))
done
wait
`;

/** A space and the folder that stands for it. */
type Folder = { readonly space: string; readonly folder: string };

/** The Git facts by folder. */
type Facts = ReadonlyMap<string, Omit<SpaceGit, "space">>;

const NO_FACTS: Facts = new Map();

/**
 * The machines whose last read failed, by name (`undefined` is this one): until when each one rests, on the clock of
 * `performance`, what that read found, and whether the machine gave no answer at all.
 */
export type Resting = Map<
	string | undefined,
	{ readonly until: number; readonly facts: Facts; readonly wasSilent: boolean }
>;

/**
 * The Git facts of the spaces of `live`, from the core at `path`. A space whose facts are not known is left out. It asks no
 * machine that rests, and notes in `resting` each one whose read ran out of time or got no answer.
 */
export async function readGit(
	path: string,
	live: Live,
	resting: Resting,
	signal: AbortSignal | undefined,
): Promise<SpaceGit[]> {
	const machines = foldersOf(live);
	if (machines.size === 0) return [];
	let link: CoreLink;
	try {
		link = await CoreLink.open(path, () => {}, signal);
	} catch {
		return [];
	}
	try {
		const read = [...machines].map(async ([machine, spaces]) => {
			const rest = resting.get(machine);
			if (rest !== undefined && performance.now() < rest.until) return gitOf(spaces, rest.facts);
			const { facts, end } = await readOn(link, machine, spaces).catch((error) => ({
				facts: NO_FACTS,
				end: error instanceof LinkLost && error.why === "silent" ? ("silent" as const) : ("done" as const),
			}));
			if (end === "done") resting.delete(machine);
			else {
				const wasSilent = end === "silent";
				// Silent one time can be a laptop that wakes up: the next read asks it again.
				const rests = !wasSilent || rest?.wasSilent === true;
				resting.set(machine, { until: rests ? performance.now() + REST_MS : 0, facts, wasSilent });
			}
			return gitOf(spaces, facts);
		});
		return (await Promise.all(read)).flat();
	} finally {
		link.close();
	}
}

/** The folders to read, by machine; `undefined` is this one. */
function foldersOf({ spaces, terminals }: Live): Map<string | undefined, Folder[]> {
	const folderAt = new Map(terminals.map(({ address, folder }) => [address, folder]));
	const machines = new Map<string | undefined, Folder[]>();
	for (const { id, kind, tabs } of spaces) {
		const first = kind === "space" ? tabs[0]?.nodes.find((node) => node.kind === "pane")?.address : undefined;
		const folder = first === undefined ? undefined : folderAt.get(first);
		if (first === undefined || !folder?.startsWith("/")) continue;
		const machine = machineOf(first);
		machines.set(machine, [...(machines.get(machine) ?? []), { space: id, folder }]);
	}
	return machines;
}

/** The facts of each space whose folder has some: a space that went to another folder since the read has none. */
function gitOf(spaces: readonly Folder[], facts: Facts): SpaceGit[] {
	return spaces.flatMap(({ space, folder }) => {
		const fact = facts.get(folder);
		return fact === undefined ? [] : [{ space, ...fact }];
	});
}

/** What one machine answers. `late`: the program ran out of time. */
async function readOn(
	link: CoreLink,
	machine: string | undefined,
	spaces: readonly Folder[],
): Promise<{ readonly facts: Facts; readonly end: "done" | "late" }> {
	const folders = [...new Set(spaces.map(({ folder }) => folder))].slice(0, MAX_FOLDERS);
	const { stdout, timed_out } = json(
		await link.callFar("machine.exec", {
			argv: ["sh", "-c", SCRIPT, "sh", ...folders],
			on: machine ?? null,
			timeout: LIMIT_S,
		}),
	);
	// A program that ran out of time printed each folder but the slow ones.
	const facts = new Map<string, Omit<SpaceGit, "space">>();
	for (const line of Buffer.from(text(stdout), "base64").toString("utf8").split("\n")) {
		const [, nth, ahead, behind, ref, common] = LINE.exec(line) ?? [];
		const folder = folders[Number(nth)];
		if (ref === undefined || common === undefined || folder === undefined) continue;
		facts.set(folder, {
			repo: repoOf(common).slice(0, MAX_NAME).toWellFormed(),
			branch: ref
				.replace(/^refs\/heads\//, "")
				.slice(0, MAX_NAME)
				.toWellFormed(),
			ahead: Number(ahead),
			behind: Number(behind),
		});
	}
	return { facts, end: timed_out === true ? "late" : "done" };
}

/** One line of `SCRIPT`. A HEAD on no branch is the word `HEAD`. */
const LINE = /^(\d{1,4})\t(\d{1,9})\t(\d{1,9})\t(HEAD|refs\/[^\t]+)\t(\/.+)$/;

/** The name of a repository by its common Git folder: `/work/app/.git`, `/work/app/.bare` and `/work/app.git` are `app`. */
function repoOf(common: string): string {
	const parts = common.split("/").filter((part) => part !== "");
	const last = parts.at(-1) ?? "";
	return last === ".git" || last === ".bare" ? (parts.at(-2) ?? "") : last.replace(/\.git$/, "");
}
