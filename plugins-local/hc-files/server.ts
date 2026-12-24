// The server side, for owners only: the terminals and the folder of each. A folder is read when a page
// asks; what several pages ask at the same time is read once.

import { realpath, stat } from "node:fs/promises";
import { basename } from "node:path";
import { defineFacet, type FacetHost, type PiRoamPrincipal, type Self } from "@earendil-works/pi-roam/v1";
import { admitOwner, ConfigFiles, configFile } from "@earendil-works/pi-roam/v1/server";
import { type Branch, branchOf, changesOf, patchOf } from "./changes.ts";
import { FilesFile, keepConfig, type Setting, settingOf } from "./config.ts";
import { contentOf, entriesOf, namesOf, type Place, search } from "./files.ts";
import { liveTerminals, terminalAt, withTilde } from "./hc.ts";
import { type Against, HcFolder, HcTerminals, type Not } from "./own.ts";
import { findRepository, Git, nameOf } from "./repository.ts";
import { Refusal } from "./run.ts";

/** How long a read answers the next asker too: less than the wait between two asks of one page. */
const SHARED_MS = 2000;

export default defineFacet((host: FacetHost<PiRoamPrincipal>, self) => {
	self.contribute(ConfigFiles, [FilesFile]);
	keepConfig(host);
	const shared = sharing();

	/** Where the terminal `address` works now. */
	const located = (address: string) =>
		shared(`folder ${address}`, async () => {
			const terminal = await terminalAt(address);
			const folder = await realpath(terminal.folder).catch(() => undefined);
			if (folder === undefined || !(await stat(folder)).isDirectory()) throw new Refusal("no-folder");
			const found = await findRepository(folder);
			return { terminal, folder, root: found?.root ?? folder, repository: found };
		});
	/** What `read` answers of the folder of `address`, when it is still the one at `root` that the page shows. */
	const placed = async <T>(address: string, root: string, read: (place: Place) => Promise<T>): Promise<T> => {
		const now = await located(address);
		if (now.root !== root) throw new Refusal("moved");
		const git = now.repository === undefined ? undefined : new Git(now.repository);
		try {
			return await read({ root, git });
		} finally {
			await git?.end();
		}
	};
	const branched = (git: Git, setting: Setting): Promise<Branch> =>
		shared(`branch ${git.place.root}`, () => branchOf(git, setting.integrationBranches));
	const changed = async (place: Place, against: Against, setting: Setting) => {
		const { git } = place;
		if (git === undefined) throw new Refusal("no-repository");
		const at = await branched(git, setting);
		const changes = await shared(`changes ${against} ${place.root}`, () => changesOf(place, git, against, at));
		return { git, at, changes };
	};

	host.serve(
		HcTerminals,
		() => ({
			list: ({ folder }) =>
				answered(async () => ({
					kind: "terminals" as const,
					...(await shared(`terminals ${folder ?? ""}`, () => liveTerminals(folder))),
				})),
		}),
		{ admit: admitOwner },
	);
	host.serve(
		HcFolder,
		({ address }, _principal, _admitted, self) => {
			const setting = settingIn(self);
			return {
				overview: () =>
					answered(async () => {
						const { terminal, folder, root, repository } = await located(address);
						const git = repository === undefined ? undefined : new Git(repository);
						const at = git === undefined ? undefined : await branched(git, setting.value);
						return {
							kind: "folder" as const,
							root,
							shown: withTilde(root),
							below: folder === root ? "" : folder.slice(root.length).replace(/^\//, ""),
							name: terminal.name,
							title: terminal.title,
							repository:
								repository === undefined || at === undefined
									? null
									: {
											name: nameOf(repository) || basename(root),
											branch: at.branch,
											head: at.head?.slice(0, 9) ?? "",
											worktree: repository.common !== repository.gitDir,
											base: at.base?.name ?? "",
										},
						};
					}),
				changes: ({ root, against, known }) =>
					answered(() =>
						placed(address, root, async (place) => {
							const { changes } = await changed(place, against, setting.value);
							return changes.stamp === known ? SAME : changes;
						}),
					),
				patch: ({ root, against, path, known }) =>
					answered(() =>
						placed(address, root, async (place) => {
							const { git, at, changes } = await changed(place, against, setting.value);
							const change = changes.files.find((file) => file.path === path);
							if (change === undefined) throw new Refusal("gone");
							const patch = await patchOf(place, git, against, at, change);
							return patch.kind === "patch" && patch.stamp === known ? SAME : patch;
						}),
					),
				list: ({ root, path }) => answered(() => placed(address, root, (place) => entriesOf(place, path))),
				file: ({ root, path, known }) =>
					answered(() => placed(address, root, (place) => contentOf(place, path, known))),
				search: ({ root, query }) =>
					answered(() =>
						placed(address, root, async (place) =>
							search(place, await shared(`names ${root}`, () => namesOf(place)), query),
						),
					),
			};
		},
		{ admit: admitOwner },
	);
});

const SAME = { kind: "same" } as const;

/** The settings of the configuration file, followed by `self`. */
function settingIn(self: Pick<Self, "derive" | "follow" | "registry">) {
	return self.derive([self.follow(configFile(self, FilesFile).attach)], ([state]) => settingOf(state));
}

/** What `read` answers, or why there is nothing. */
async function answered<T>(read: () => Promise<T>): Promise<T | Not> {
	try {
		return await read();
	} catch (error) {
		if (error instanceof Refusal) return { kind: "not", why: error.why, detail: error.detail };
		// A file that went away while it was read, or that the Pi may not read.
		if (error instanceof Error && "code" in error && typeof error.code === "string") {
			const gone = error.code === "ENOENT" || error.code === "ENOTDIR";
			return { kind: "not", why: gone ? "gone" : "failed", detail: gone ? "" : error.code };
		}
		throw error;
	}
}

/** Runs one read for each key at a time, and gives its answer to who asks shortly after. A failure is not kept. */
function sharing(): <T>(key: string, read: () => Promise<T>) => Promise<T> {
	const reads = new Map<string, Promise<unknown>>();
	return <T>(key: string, read: () => Promise<T>): Promise<T> => {
		const running = reads.get(key);
		// The key names what is read, so the answer has the type of this read.
		if (running !== undefined) return running as Promise<T>;
		const started = read();
		reads.set(key, started);
		started.then(
			() => setTimeout(() => reads.delete(key), SHARED_MS).unref(),
			() => reads.delete(key),
		);
		return started;
	};
}
