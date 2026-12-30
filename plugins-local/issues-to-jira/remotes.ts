// Whether the documents of tickets may stand in the repository for operations. Nothing is pushed from here, but the next
// push of the owner takes them along. So each remote must be private, and private is only what its tracker says.

import { git } from "./git.ts";
import type { Barred } from "./own-documents.ts";
import { repositoryOf } from "./project.ts";
import { offerOf, type Ways } from "./to-issue.ts";

/** The first remote of the repository in `folder` that is not proven private; `null`: there is none. */
export async function barredBy(folder: string, trackerOf: Ways["trackerOf"]): Promise<Barred | null> {
	// The addresses as a push uses them. One remote can have several.
	const lines = (await git(folder, ["remote", "-v"])).split("\n").filter((line) => line !== "");
	const remotes = new Map(
		lines.map((line) => {
			const [name = "", address = ""] = line.split("\t");
			const repository = trackedAt(address.replace(/ \((?:fetch|push)\).*$/, ""));
			return [repository ?? name, repository];
		}),
	);
	const all = await Promise.all(
		[...remotes].map(async ([remote, repository]): Promise<Barred | null> => {
			if (repository === undefined) return { kind: "elsewhere", remote };
			const offer = await offerOf(repository, trackerOf);
			switch (offer.kind) {
				case "private":
					return null;
				case "public":
					return { kind: "public", remote };
				case "unproved":
					return { kind: "unproved", remote, note: offer.note };
			}
		}),
	);
	return all.find((one) => one !== null) ?? null;
}

/**
 * The repository at `address` as a tracker has it; `undefined`: a folder, or another address without one. Another server
 * can answer at another port of a host, so a port that is not the usual one of http or https belongs to the name. The
 * port of an SSH address does not: a tracker often has its SSH and its pages at two ports.
 */
function trackedAt(address: string): string | undefined {
	const repository = repositoryOf(address);
	if (repository === undefined || !/^https?:/.test(address)) return repository;
	// Git takes a port that no address can have, and then nobody can be asked.
	const port = URL.parse(address)?.port;
	return port === "" ? repository : port && repository.replace("/", `:${port}/`);
}
