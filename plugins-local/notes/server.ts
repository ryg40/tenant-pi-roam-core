// The server facet: owner-only project resolution, open hc space projects, live per-project file watching, and
// serialized atomic saves of `<project>/.local/NOTES.md`.

import {
	defineFacet,
	type FacetHost,
	method,
	nullable,
	obj,
	type PiRoamPrincipal,
	str,
} from "@earendil-works/pi-roam/v1";
import { admitOwner } from "@earendil-works/pi-roam/v1/server";
import type { Refused } from "./fs-safe.ts";
import { openHcSpaces } from "./hc.ts";
import { checkProjectDir, writeNote } from "./note-file.ts";
import { Folder, NOTE_MAX_BYTES, NoteSnapshot, Notes, ProjectNote, SaveResult } from "./own.ts";
import { notesPlugin } from "./plugin.ts";
import { resolveProject } from "./project.ts";
import { startWatch } from "./watch.ts";

/** Shared live watcher and serialized writer for one project folder; ends when no page holds `ProjectNote`. */
const WatchedNote = notesPlugin.local("watched-note", {
	version: 1,
	params: { project: Folder },
	members: {
		snapshot: NoteSnapshot,
		save: method(obj({ expected: nullable(str()), text: str({ max: NOTE_MAX_BYTES }) }), SaveResult),
	},
});

export default defineFacet((host: FacetHost<PiRoamPrincipal>) => {
	const serialize = projectQueue();

	host.serve(WatchedNote, ({ project }, self) => {
		const snapshot = self.writable<NoteSnapshot>({ kind: "loading" });
		let record: (next: NoteSnapshot) => Promise<void> = async (next) => {
			snapshot.set(next);
		};
		let heldProject: string | undefined;
		let resolving: Promise<{ readonly kind: "project"; readonly project: string } | Refused> | undefined;

		// Resolve `project` once after proving it is its own real path; a later symlink swap never redirects saves.
		const resolveHeld = () => {
			if (heldProject !== undefined) return Promise.resolve({ kind: "project" as const, project: heldProject });
			resolving ??= (async () => {
				const problem = await checkProjectDir(project);
				if (problem !== undefined) return problem;
				const resolved = await resolveProject(project);
				if (resolved.kind === "project") heldProject = resolved.project;
				return resolved;
			})().finally(() => {
				resolving = undefined;
			});
			return resolving;
		};

		self.onLive(async (ctx) => {
			const target = await resolveHeld();
			if (ctx.abortSignal?.aborted) return;
			if (target.kind === "refused") return snapshot.set(target);
			const watched = startWatch(
				target.project,
				(next) => snapshot.set(next),
				ctx.abortSignal,
				(act) => serialize(target.project, act),
			);
			record = watched.record;
			await watched.done;
		});

		return {
			snapshot: self.derive([snapshot], ([now]) => now),
			save: async ({ expected, text }) => {
				const target = await resolveHeld();
				if (target.kind === "refused") {
					snapshot.set(target);
					return target;
				}
				if (target.project !== project) {
					const originProblem = await checkProjectDir(project);
					if (originProblem !== undefined) return originProblem;
				}
				return await serialize(target.project, async () => {
					const result = await writeNote(target.project, text, expected);
					const next: NoteSnapshot | undefined =
						result.kind === "saved"
							? { kind: "ok", exists: true, text, stamp: result.stamp }
							: result.kind === "conflict"
								? { kind: "ok", ...result.current }
								: undefined;
					if (next !== undefined) await record(next);
					return result;
				});
			},
		};
	});

	host.serve(Notes, () => ({ resolve: ({ folder }) => resolveProject(folder), spaces: () => openHcSpaces() }), {
		admit: admitOwner,
	});

	host.serve(
		ProjectNote,
		({ project }, _principal, _admitted, self) => {
			const watched = self.get(WatchedNote, { project });
			return { snapshot: watched.snapshot, save: (args, ctx) => watched.save(args, ctx) };
		},
		{ admit: admitOwner },
	);
});

/** Runs writes and watcher reads for one project one at a time so saves and reads never race. */
function projectQueue(): <T>(project: string, act: () => Promise<T>) => Promise<T> {
	const tails = new Map<string, Promise<unknown>>();
	return <T>(project: string, act: () => Promise<T>): Promise<T> => {
		const next = (tails.get(project) ?? Promise.resolve()).then(act, act);
		const drop = () => {
			if (tails.get(project) === settled) tails.delete(project);
		};
		const settled = next.then(drop, drop);
		tails.set(project, settled);
		return next;
	};
}
