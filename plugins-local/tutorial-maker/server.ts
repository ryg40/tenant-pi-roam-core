// The server side, for owners only: the list of the projects, each open project with a look at its folder every second,
// and the routes for its files and for the frame of the editor.

import { setTimeout as pause } from "node:timers/promises";
import { contribute, defineFacet, type FacetHost, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { admitOwner, ConfigFiles, configFile, Http } from "@earendil-works/pi-roam/v1/server";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { folderOf, MakerFile } from "./config.ts";
import { fileRoutes, fileUrl, hostUrl } from "./files-route.ts";
import { listProjects, mediaOf, pathBelow } from "./folder.ts";
import { frameRoutes } from "./frame-route.ts";
import { type Disk, type FileRow, Project, Projects, type Saved } from "./own.ts";
import { makerPlugin } from "./plugin.ts";
import { type Found, readProject, saveProject } from "./project-file.ts";
import { createProject } from "./template.ts";

/** The time between two looks at the folder of an open project. */
const LOOK_MS = 1_000;

export default defineFacet((host: FacetHost<PiRoamPrincipal>, self) => {
	self.contribute(ConfigFiles, [MakerFile]);
	const inTurn = turns();

	contribute(host, makerPlugin.id("routes"), (own) => {
		const settings = own.follow(configFile(own, MakerFile).attach);
		own.contribute(Http, {
			csp: { "frame-src": ["'self'"] },
			routes: { ...fileRoutes(() => folderOf(settings.value)), ...frameRoutes },
		});
	});

	host.serve(
		Projects,
		(_params, _principal, _admitted, own) => {
			const settings = own.follow(configFile(own, MakerFile).attach);
			return {
				list: () => listProjects(folderOf(settings.value)),
				create: ({ name }) => createProject(folderOf(settings.value), name.trim()),
			};
		},
		{ admit: admitOwner },
	);

	host.serve(
		Project,
		({ name }, _principal, _admitted, own) => {
			const settings = own.follow(configFile(own, MakerFile).attach);
			const signIns = own.get(SignIns, {});
			const disk = own.writable<Disk>({ kind: "loading" });
			const files = own.writable<FileRow[]>([]);
			const folder = () => folderOf(settings.value);
			// From the clock: it rises also over a restart of the server, while the page stays open.
			let turn = 0;
			const nextTurn = () => {
				turn = Math.max(turn + 1, Date.now());
				return turn;
			};

			/** Looks at the folder once. In turn with the saves: a slow look never gives on an older text after a save. */
			const look = () =>
				inTurn(async () => {
					const path = await pathBelow(folder(), [name]);
					const nextDisk = await readProject(path);
					if (nextDisk !== undefined && !sameDisk(disk.value, nextDisk))
						disk.set({ ...nextDisk, turn: nextTurn() });
					const nextFiles = path === undefined ? [] : [...(await mediaOf(path))];
					if (!sameFiles(files.value, nextFiles)) files.set(nextFiles);
				});
			own.onLive(async (ctx) => {
				while (!ctx.abortSignal?.aborted) {
					await look();
					await pause(LOOK_MS, undefined, { signal: ctx.abortSignal, ref: false }).catch(() => {});
				}
			});

			return {
				path: own.derive([settings], ([state]) => `${folderOf(state).replace(/\/$/, "")}/${name}`),
				disk: own.derive([disk], ([now]) => now),
				files: own.derive([files], ([now]) => now),
				save: ({ expected, text }) =>
					inTurn(async (): Promise<Saved> => {
						const saved = await saveProject(await pathBelow(folder(), [name]), expected, text);
						if (saved.kind !== "saved") return saved;
						const { stamp } = saved;
						const now = { stamp, turn: nextTurn() };
						disk.set({ kind: "text", text, ...now });
						return { kind: "saved", ...now };
					}),
				addresses: async ({ files: wanted }, ctx) => {
					return await Promise.all(
						wanted.map(async (file) => ({ file, url: await fileUrl(name, file, { signIns, ctx }) })),
					);
				},
				host: ({ ending }, ctx) => hostUrl(folder(), name, ending, { signIns, ctx }),
			};
		},
		{ admit: admitOwner },
	);
});

function sameDisk(a: Disk, b: Found): boolean {
	if (a.kind === "text") return b.kind === "text" && a.stamp === b.stamp;
	return a.kind === "none" && b.kind === "none" && a.why === b.why;
}

function sameFiles(a: readonly FileRow[], b: readonly FileRow[]): boolean {
	return (
		a.length === b.length &&
		a.every((row, at) => row.file === b[at]!.file && row.size === b[at]!.size && row.changed === b[at]!.changed)
	);
}

/** Runs one act after the other: the saves of two pages, and the looks at the disk. */
function turns(): <T>(act: () => Promise<T>) => Promise<T> {
	let last: Promise<unknown> = Promise.resolve();
	return (act) => {
		const next = last.then(act, act);
		last = next.catch(() => {});
		return next;
	};
}
