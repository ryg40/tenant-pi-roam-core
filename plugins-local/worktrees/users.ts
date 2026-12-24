// Who works in the folders of this computer: the live terminals of hc and the sessions of this Pi, whoever made them.

import { realpath } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import {
	type Context,
	type Ctx,
	PI_WORKSPACE,
	type PiRoamPrincipal,
	type SessionId,
	until,
	Workspace,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { type MachineId, ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { callerKey, OneThing, type ServerRuntime, SessionAccess } from "@earendil-works/pi-roam/v1/server";
import { PlaceFoldersOf } from "@earendil-works/pi-roam/v1/server/files";
import { nearestDefaults } from "@earendil-works/pi-roam/v1/server/sessions";
import { AgentKind, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { liveTerminals } from "./core.ts";
import type { User } from "./own.ts";

/** Someone and the real folders in which they work. */
export type Working = { readonly user: User; readonly folders: readonly string[] };

/** A project of this Pi and the folder in which its sessions start. */
export type PiProject = { readonly workspace: WorkspaceId; readonly folder: string };

/** Who works on this computer. `unknown`: why the list is not whole; `""` when it is. */
export type Everyone = {
	readonly working: readonly Working[];
	readonly projects: readonly PiProject[];
	readonly unknown: string;
};

/** The longest time that Pi may take to say where its sessions work. */
const PI_MS = 10_000;

/** Everyone who works on this computer. A part that cannot be read leaves the other one. */
export async function everyone(runtime: ServerRuntime, context: Context): Promise<Everyone> {
	const [terminals, inPi] = await Promise.allSettled([terminalUsers(), withLimit(piUsers(runtime, context))]);
	return {
		working: [
			...(terminals.status === "fulfilled" ? terminals.value : []),
			...(inPi.status === "fulfilled" ? inPi.value.sessions : []),
		],
		projects: inPi.status === "fulfilled" ? inPi.value.projects : [],
		unknown: [terminals, inPi]
			.flatMap((read) => (read.status === "rejected" ? [wordsOf(read.reason)] : []))
			.join("; "),
	};
}

/** This device, the one machine that this plugin looks at. */
export async function thisDevice(ctx: Ctx<PiRoamPrincipal>): Promise<MachineId> {
	// This device's one thing implements the machine interface.
	return (await ctx.get(OneThing, { kind: ThisDevice.name })).thing.value as MachineId;
}

async function terminalUsers(): Promise<Working[]> {
	return await Promise.all(
		(await liveTerminals()).map(async ({ address, name, folders }) => ({
			user: { kind: "terminal" as const, address, name },
			folders: await realFolders(folders),
		})),
	);
}

/** The sessions and the projects of this Pi, read as the server: an owner does not see the private ones of others. */
async function piUsers(
	runtime: ServerRuntime,
	context: Context,
): Promise<{ readonly sessions: Working[]; readonly projects: PiProject[] }> {
	return await runtime.host.root(async (ctx) => {
		const machine = await thisDevice(ctx);
		const sessions: { readonly session: SessionId; readonly name: string }[] = [];
		const places: WorkspaceId[] = [];
		const waiting: WorkspaceId[] = [PI_WORKSPACE];
		for (let at = waiting.pop(); at !== undefined; at = waiting.pop()) {
			const place = await ctx.get(Workspace, { workspace: at });
			const children = await place.children.watch(ctx);
			for (const { workspace, kind, name } of children.value.rows) {
				// A child of the session kind is a session: its id is had here only.
				if (kind === SessionWorkspace.name) sessions.push({ session: workspace as SessionId, name });
				else waiting.push(workspace);
				if (kind === Project.name) places.push(workspace);
			}
			await children.stop();
			place.release();
		}
		return {
			sessions: await Promise.all(
				sessions.map(async ({ session, name }): Promise<Working> => {
					const place = await ctx.get(PlaceFoldersOf, { workspace: session, machine });
					const watch = await place.folders.watch(ctx);
					// A source of this list that failed counts there as one without folders: no folder is no answer.
					const folders = watch.value.length > 0 ? watch.value : await ownFolders(session, machine, ctx);
					await watch.stop();
					place.release();
					return { user: { kind: "session", session, name }, folders: await realFolders(folders) };
				}),
			),
			projects: (
				await Promise.all(
					places.map(async (workspace): Promise<PiProject[]> => {
						const { location } = await nearestDefaults(workspace, ctx);
						return location?.kind === "folder" && location.location.machine === machine
							? [{ workspace, folder: location.location.folder }]
							: [];
					}),
				)
			).flat(),
		};
	}, context);
}

/**
 * The folders on `machine` that the agent of `session` itself names: its own and the ones of its conversations. It
 * throws when they cannot be read, and then nobody knows where the session works. The way is the one of
 * `apps/roam/plugins/terminals/locations.ts`.
 */
async function ownFolders(session: SessionId, machine: MachineId, ctx: Ctx<PiRoamPrincipal>): Promise<string[]> {
	const access = await ctx.get(SessionAccess, { session, callerKey: callerKey(ctx.principal as PiRoamPrincipal) });
	const answer = await until(access.answer, (value) => value !== undefined, ctx);
	access.release();
	if (answer === null) throw new Error("a session of Pi does not say where it works");
	const agent = await ctx.get(AgentKind.contract, { workspace: session, thing: answer.agentThing });
	const own = await until(agent.location, (value) => value !== undefined, ctx);
	const { rows } = await until(agent.conversations, (value) => value !== undefined, ctx);
	agent.release();
	const locations = [own, ...rows.map(({ location }) => location)];
	return locations.flatMap((location) => (location?.machine === machine ? [location.folder] : []));
}

/** Each of `folders` with its links followed, once. */
async function realFolders(folders: readonly string[]): Promise<string[]> {
	return [...new Set(await Promise.all(folders.map(realOf)))];
}

/** `path` with its links followed as far as it exists. */
export async function realOf(path: string): Promise<string> {
	const real = await realpath(path).catch(() => undefined);
	return real ?? (path === dirname(path) ? path : join(await realOf(dirname(path)), basename(path)));
}

/** Whether `path` is `folder` or below it. */
export function isInside(path: string, folder: string): boolean {
	return path === folder || path.startsWith(folder.endsWith("/") ? folder : `${folder}/`);
}

async function withLimit<T>(work: Promise<T>): Promise<T> {
	const { promise, reject } = Promise.withResolvers<never>();
	const timer = setTimeout(() => reject(new Error("Pi did not say where its sessions work")), PI_MS);
	return await Promise.race([work, promise]).finally(() => clearTimeout(timer));
}

function wordsOf(reason: unknown): string {
	return reason instanceof Error ? reason.message : String(reason);
}
