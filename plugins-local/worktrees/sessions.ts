// The sessions of this Pi as an owner may see them, and a new one that works in a worktree.

import { basename } from "node:path";
import {
	type Ctx,
	isChordError,
	PI_WORKSPACE,
	type PiRoamPrincipal,
	sessionOf,
	Workspace,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { checkoutOf, entriesOf, entryAt } from "./checkouts.ts";
import type { SessionOrder, Started, User } from "./own.ts";
import { Git, repositoryOf } from "./repository.ts";
import { Refusal } from "./run.ts";
import { type PiProject, thisDevice } from "./users.ts";

/** `users` with no name for a session that the caller of `ctx` may not open: a private one of another person. */
export async function namedFor(users: readonly User[], ctx: Ctx<PiRoamPrincipal>): Promise<User[]> {
	return await Promise.all(
		users.map(async (user) =>
			user.kind === "terminal" || (await mayOpen(user.session, ctx)) ? user : { ...user, name: "" },
		),
	);
}

async function mayOpen(workspace: Extract<User, { kind: "session" }>["session"], ctx: Ctx<PiRoamPrincipal>) {
	try {
		(await ctx.get(Workspace, { workspace })).release();
		return true;
	} catch (error) {
		if (isChordError(error)) return false;
		throw error;
	}
}

/** Makes a session in the worktree of `order`: in the project of this Pi that has the same repository, else in Pi. */
export async function startSession(
	{ main, path }: SessionOrder,
	projects: readonly PiProject[],
	ctx: Ctx<PiRoamPrincipal>,
): Promise<Started> {
	const repository = await repositoryOf(main);
	const entry = entryAt(await entriesOf(new Git(repository)), path);
	const checkout = await checkoutOf(repository, entry);
	if (checkout === undefined) throw new Refusal("no-folder", path);
	const machine = await thisDevice(ctx);
	const places = await Promise.all(
		projects.map(async ({ workspace, folder }) => {
			const its = await repositoryOf(folder).catch(() => undefined);
			return its?.main === repository.main ? [workspace] : [];
		}),
	);
	for (const workspace of [...places.flat(), PI_WORKSPACE]) {
		// An owner can have no role in a private project of another person.
		const place = await ctx.get(Workspace, { workspace }).catch(() => undefined);
		const maker = withTicks(place, "make");
		if (maker === undefined) continue;
		const made = await maker.makeWorkspace(
			{
				kind: SessionWorkspace.name,
				name: entry.branch || basename(path),
				input: { location: { kind: "folder", location: { machine, folder: checkout.root } } },
			},
			ctx,
		);
		return { kind: "started", session: sessionOf(made.workspace) };
	}
	throw new Refusal("no-place");
}
