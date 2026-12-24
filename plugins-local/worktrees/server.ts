// The server side, for owners only: the projects and their worktrees, read when a page asks, and the orders that make
// and remove a worktree, one at a time and each one once.

import { type Context, defineFacet, type FacetHost, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { admitOwner, ConfigFiles, configFile, ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { add } from "./addition.ts";
import { directoryOf, keepConfig, WorktreesFile } from "./config.ts";
import { Once } from "./once.ts";
import {
	type Added,
	type AddOrder,
	type Refused,
	type Removed,
	type RemoveOrder,
	type SessionOrder,
	type Started,
	Worktrees,
} from "./own.ts";
import { knownProjects, projectOf } from "./project.ts";
import { removalOf, remove } from "./removal.ts";
import { repositoryOf } from "./repository.ts";
import { Refusal } from "./run.ts";
import { namedFor, startSession } from "./sessions.ts";
import { type Everyone, everyone } from "./users.ts";

/** How long a read answers the next asker too: less than the wait between two asks of one page. */
const SHARED_MS = 2_000;

export default defineFacet((host: FacetHost<PiRoamPrincipal>, self) => {
	self.contribute(ConfigFiles, [WorktreesFile]);
	keepConfig(host);
	const shared = sharing();
	const alone = inTurn(shared.forget);
	const added = new Once<AddOrder, Added>(sameAdd);
	const removed = new Once<RemoveOrder, Removed>(
		(a, b) => a.main === b.main && a.path === b.path && a.stamp === b.stamp,
	);
	const started = new Once<SessionOrder, Started>((a, b) => a.main === b.main && a.path === b.path);

	host.serve(
		Worktrees,
		(_params, _principal, _admitted, own) => {
			const runtime = own.registry(ServerRuntime);
			const file = own.follow(configFile(own, WorktreesFile).attach);
			const readEveryone = (ctx: Context): Promise<Everyone> => everyone(runtime.value, ctx);
			const lately = (ctx: Context) => shared.read("everyone", () => readEveryone(ctx));
			return {
				projects: async (_args, ctx) => {
					const known = await lately(ctx);
					return await shared.read("projects", () => knownProjects(known));
				},
				project: ({ folder }, ctx) =>
					answered(async () => {
						const repository = await repositoryOf(folder);
						const directory = directoryOf(file.value);
						const known = await lately(ctx);
						const project = await shared.read(`project ${repository.main} ${directory}`, () =>
							projectOf(repository, directory, known),
						);
						const worktrees = await Promise.all(
							project.worktrees.map(async (one) => ({ ...one, users: await namedFor(one.users, ctx) })),
						);
						return { ...project, worktrees };
					}),
				removal: ({ main, path }, ctx) =>
					answered(async () => {
						const now = await removalOf(await repositoryOf(main), path, await readEveryone(ctx));
						return { ...now, users: await namedFor(now.users, ctx) };
					}),
				add: (order) =>
					answered(() =>
						added.run(order, () =>
							alone(async () => add(order, await repositoryOf(order.main), directoryOf(file.value))),
						),
					),
				remove: (order, ctx) =>
					answered(async () => {
						const ended = await removed.run(order, () =>
							alone(async () => remove(order, await repositoryOf(order.main), () => readEveryone(ctx))),
						);
						if (ended.kind !== "again") return ended;
						return { ...ended, now: { ...ended.now, users: await namedFor(ended.now.users, ctx) } };
					}),
				startSession: (order, ctx) =>
					answered(() =>
						started.run(order, async () =>
							startSession(order, (await lately(ctx)).projects, ctx).finally(shared.forget),
						),
					),
			};
		},
		{ admit: admitOwner },
	);
});

/** What `act` answers, or why there is nothing. */
async function answered<T>(act: () => Promise<T>): Promise<T | Refused> {
	try {
		return await act();
	} catch (error) {
		if (error instanceof Refusal) return { kind: "refused", why: error.why, detail: error.detail };
		throw error;
	}
}

function sameAdd(a: AddOrder, b: AddOrder): boolean {
	const isSameStart = a.from.kind === "new" ? b.from.kind === "new" && a.from.start === b.from.start : true;
	return (
		a.main === b.main &&
		a.path === b.path &&
		a.branch === b.branch &&
		a.from.kind === b.from.kind &&
		a.from.commit === b.from.commit &&
		isSameStart
	);
}

/** Lets one order change worktrees at a time: the state that one checked is not changed by another. `ended` runs after. */
function inTurn(ended: () => void): <T>(act: () => Promise<T>) => Promise<T> {
	let last: Promise<unknown> = Promise.resolve();
	return (act) => {
		const next = last.then(act, act).finally(ended);
		last = next;
		return next;
	};
}

/** Reads that several askers share. */
type Shared = {
	/** Runs one read for each key at a time, and gives its answer to who asks shortly after. A failure is not kept. */
	readonly read: <T>(key: string, read: () => Promise<T>) => Promise<T>;
	/** Lets nobody get a read that began before now: an order changed what it saw. */
	readonly forget: () => void;
};

function sharing(): Shared {
	const reads = new Map<string, Promise<unknown>>();
	return {
		read: <T>(key: string, read: () => Promise<T>): Promise<T> => {
			const running = reads.get(key);
			// The key names what is read, so the answer has the type of this read.
			if (running !== undefined) return running as Promise<T>;
			const begun = read();
			reads.set(key, begun);
			const drop = () => {
				if (reads.get(key) === begun) reads.delete(key);
			};
			begun.then(() => setTimeout(drop, SHARED_MS).unref(), drop);
			return begun;
		},
		forget: () => reads.clear(),
	};
}
