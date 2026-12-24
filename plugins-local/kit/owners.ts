// Whether only owners can reach a session. The private parts of the kit are given only then.

import {
	type Ctx,
	type ListOf,
	NO_THING,
	type PersonId,
	PI_WORKSPACE,
	type PiRoamPrincipal,
	type Self,
	type SessionId,
	ShareList,
	type ShareRow,
	type Watchable,
	Workspace,
} from "@earendil-works/pi-roam/v1";
import { RolePersons } from "@earendil-works/pi-roam/v1/server";

/** What the rule reads of a session's place. */
type Place = { readonly present: false } | { readonly present: true; readonly private: boolean };

/**
 * True while each party with a role at `session` is an owner or the session's own agents, no other person has a role on
 * a thing in it, and no agent of a session with other people can reach it: the Pi has no person with a role who is no
 * owner, or the session is Private. A group and the agents of another session count as other people: who is behind them
 * can change. A list that isn't whole is no answer: false.
 */
function reachedByOwnersOnly(
	session: SessionId,
	list: ListOf<ShareRow>,
	inside: readonly PersonId[],
	anywhere: readonly PersonId[],
	place: Place,
): boolean {
	if (list.moreAfter || !place.present) return false;
	const owners = new Set<string>();
	for (const { party, owner } of list.rows) {
		if (party.kind === "person" && owner) owners.add(party.person);
		else if (party.kind !== "agent" || party.session !== session) return false;
	}
	if (owners.size === 0 || !inside.every((person) => owners.has(person))) return false;
	return place.private || anywhere.every((person) => owners.has(person));
}

/** Whether only owners can reach `session`, live, for a member that is followed only while followed. */
export function onlyOwners(self: Self<PiRoamPrincipal>, session: SessionId): Watchable<boolean> {
	const share = self.get(ShareList, { workspace: session, thing: NO_THING }).list;
	const inside = self.get(RolePersons, { workspace: session }).persons;
	const anywhere = self.get(RolePersons, { workspace: PI_WORKSPACE }).persons;
	const info = self.get(Workspace, { workspace: session }).info;
	return self.derive([share, inside, anywhere, info], ([list, here, all, place]) =>
		reachedByOwnersOnly(session, list, here, all, place),
	);
}

/** Whether only owners can reach `session` now, read anew for one call: what each private answer asks. */
export async function onlyOwnersNow(session: SessionId, ctx: Ctx<PiRoamPrincipal>): Promise<boolean> {
	const share = await ctx.get(ShareList, { workspace: session, thing: NO_THING });
	const inside = await ctx.get(RolePersons, { workspace: session });
	const anywhere = await ctx.get(RolePersons, { workspace: PI_WORKSPACE });
	const { info } = await ctx.get(Workspace, { workspace: session });
	const watched = await share.list.watch(ctx);
	try {
		return reachedByOwnersOnly(session, watched.value, inside.persons.value, anywhere.persons.value, info.value);
	} finally {
		await watched.stop();
	}
}
