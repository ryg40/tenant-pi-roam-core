// A stand-in for the plugin that shows the documents of the repositories: its contract `Places` in the process of the
// test, with the repository `shop` and a real Git repository for operations.

import { execFile } from "node:child_process";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { defineFacet, type FacetHost, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { Places } from "../docsite.ts";

const start = promisify(execFile);

/** Makes the stand-in with its repository. `facet` serves it. */
export async function standInPlaces() {
	const folder = await realpath(await mkdtemp(join(tmpdir(), "ops-docs-")));
	const git = async (...args: readonly string[]) => (await start("git", args, { cwd: folder })).stdout;
	/** Writes a file there. */
	const write = async (path: string, text: string) => {
		await mkdir(dirname(join(folder, path)), { recursive: true });
		await writeFile(join(folder, path), text);
	};
	await git("init", "-q");
	await git("config", "user.name", "Ada");
	await git("config", "user.email", "ada@example.com");
	await write("README.md", "# Operations\n");
	await git("add", "--all");
	await git("commit", "-qm", "first");
	const facet = defineFacet((host: FacetHost<PiRoamPrincipal>) =>
		host.serve(Places, () => ({
			read: async () => ({
				clones: [{ name: "shop", folder: "/nowhere/shop", documents: "docs/shop" }],
				operations: { kind: "folder", name: "ops-docs", folder, noRepository: "docs/no-repository" },
			}),
			address: async ({ name, path }) => `/-/~doc/${name}/${path}`,
		})),
	);
	return { facet, folder, git, write, remove: () => rm(folder, { recursive: true, force: true }) };
}

/** The stand-in. */
export type StandInPlaces = Awaited<ReturnType<typeof standInPlaces>>;
