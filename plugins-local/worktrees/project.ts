// The page's view of a project: its worktrees with their changes, commits and users, and what a new one can start from.

import { mkdir, realpath } from "node:fs/promises";
import { join } from "node:path";
import { aheadOf, branchesOf, changedOf, type Entry, entriesOf, innerOf, isIn, upstreamsOf } from "./checkouts.ts";
import type { Known, Project, Projects, User, Worktree } from "./own.ts";
import { Git, linkedCount, type Repository, repositoryOf } from "./repository.ts";
import { Refusal } from "./run.ts";
import { type Everyone, realOf } from "./users.ts";

/** How many worktrees are read at a time: each one starts some programs. */
const AT_A_TIME = 4;

/** The project of `repository`; `directory`: where new worktrees go, `undefined` while nothing says it. */
export async function projectOf(
	repository: Repository,
	directory: string | undefined,
	everyone: Everyone,
): Promise<Project> {
	const git = new Git(repository);
	const entries = await entriesOf(git);
	const main = entries[0];
	if (main === undefined) throw new Refusal("no-repository", repository.main);
	const [upstreams, { branches, more }, place] = await Promise.all([
		upstreamsOf(git),
		branchesOf(git, entries),
		directory === undefined ? "" : placeOf(repository, directory),
	]);
	const worktrees: Worktree[] = [];
	for (let at = 0; at < entries.length; at += AT_A_TIME)
		worktrees.push(
			...(await Promise.all(
				entries.slice(at, at + AT_A_TIME).map(async (entry) => {
					const [changed, ahead] = await Promise.all([
						// One folder that Git cannot read takes no other one away.
						changedOf(repository, entry).catch(() => null),
						aheadOf(git, entry, main, upstreams).catch(() => ({ kind: "unknown" }) as const),
					]);
					const { real: _real, ...shown } = entry;
					return { ...shown, changed, ahead, users: usersOf(entry, entries, everyone) };
				}),
			)),
		);
	return {
		kind: "project",
		main: repository.main,
		name: repository.name,
		place,
		worktrees,
		branches,
		moreBranches: more,
		usersUnknown: everyone.unknown,
	};
}

/** Who works in `entry`, and not in a worktree that lies in it. */
function usersOf(entry: Entry, entries: readonly Entry[], { working }: Everyone): User[] {
	const inner = innerOf(entry, entries);
	const isHere = (folder: string) => isIn(folder, entry) && !inner.some((one) => isIn(folder, one));
	return working.filter(({ folders }) => folders.some(isHere)).map(({ user }) => user);
}

/** The folder that holds the new worktrees of `repository`, with the links of `directory` itself followed. */
export async function placeOf({ name }: Repository, directory: string): Promise<string> {
	return join(await realOf(directory), name);
}

/** Makes the folder `place`; a `Refusal` when a link leads it to somewhere else. */
export async function makePlace(place: string): Promise<void> {
	await mkdir(place, { recursive: true }).catch((error: NodeJS.ErrnoException) => {
		throw new Refusal("directory", `${place}: ${error.code}`);
	});
	if ((await realpath(place)) !== place) throw new Refusal("outside", place);
}

/** The projects that someone works in, and those of this Pi, by name. */
export async function knownProjects({ working, projects, unknown }: Everyone): Promise<Projects> {
	const folders = new Set([...working.flatMap(({ folders: some }) => some), ...projects.map(({ folder }) => folder)]);
	const found = new Map<string, Known>();
	await Promise.all(
		[...folders].map(async (folder) => {
			// Many folders are in no repository.
			const repository = await repositoryOf(folder).catch(() => undefined);
			if (repository === undefined || found.has(repository.main)) return;
			const { main, name } = repository;
			found.set(main, { main, name, linked: await linkedCount(repository) });
		}),
	);
	const sorted = [...found.values()].sort((a, b) => a.name.localeCompare(b.name) || a.main.localeCompare(b.main));
	return { kind: "projects", projects: sorted, unknown };
}
