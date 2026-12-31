// The server side, for owners only: what is read of the repositories when a page asks, the frame's route, and the places
// of the repositories for other plugins.

import { join } from "node:path";
import { defineFacet, type FacetHost, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { admitOwner, ConfigFiles, configFile } from "@earendil-works/pi-roam/v1/server";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { DocsiteFile, settingsOf, withTilde } from "./config.ts";
import { documentsIn, formatOf, readDocuments, type Titles } from "./documents.ts";
import { type Place, readWhole } from "./files.ts";
import { Copies, frameUrl, serveFrames } from "./frame-route.ts";
import { lastUsed, trackedFiles } from "./git.ts";
import { folderFor, operationsIn } from "./operations.ts";
import { Docs, type Document, type Not, type Repository } from "./own.ts";
import { servePageEntry } from "./page-entry.ts";
import { servePlaces } from "./places-server.ts";
import { Refusal } from "./refusal.ts";
import { type Clone, clonesIn, hasClone } from "./repositories.ts";

/** The largest document and the largest picture that are shown. */
const DOCUMENT_BYTES_MAX = 2 * 1024 * 1024;
const PICTURE_BYTES_MAX = 6 * 1024 * 1024;

/** The pictures that a browser shows, by the end of the name. An SVG shows as a picture, so its scripts never run. */
const PICTURES: ReadonlyMap<string, string> = new Map([
	["avif", "image/avif"],
	["gif", "image/gif"],
	["jpeg", "image/jpeg"],
	["jpg", "image/jpeg"],
	["png", "image/png"],
	["svg", "image/svg+xml"],
	["webp", "image/webp"],
]);

/** How long Git's list of a repository answers the next read too: a document asks for each of its pictures. */
const SHARED_MS = 2000;

/** How many repositories a list asks Git about at a time, with three commands for each one. */
const AT_A_TIME = 4;

/**
 * An element or a style that loads something else than what the document holds itself. `new URL(` is in scripts. Its
 * time grows only with the length of the text: no two parts of it can take the same blanks.
 */
const BESIDE =
	/<(?:img|script|source|video|audio|iframe|embed)\b[^<>]*?\ssrc\s*=(?!\s*(?:["']\s*)?(?:data|blob):)|<link\b[^<>]*?\bstylesheet\b|(?<!new )\burl\((?!\s*["']?(?:data:|blob:|#))/i;

/** What Git says of a repository: the files that it tracks, and when it was used last. */
type GitRead = { readonly tracked: ReadonlySet<string>; readonly used: number };

export default defineFacet((host: FacetHost<PiRoamPrincipal>, self) => {
	self.contribute(ConfigFiles, [DocsiteFile]);
	const copies = new Copies();
	const titles = new Map<string, Titles>();
	const reads = new Map<string, Promise<GitRead>>();

	/** What Git says of the repository `root`, read once for who asks shortly after. A failure is not kept. */
	const gitRead = (root: string): Promise<GitRead> => {
		const running = reads.get(root);
		if (running !== undefined) return running;
		const started = Promise.all([trackedFiles(root), lastUsed(root)]).then(([tracked, used]) => ({ tracked, used }));
		reads.set(root, started);
		started.then(
			() => setTimeout(() => reads.delete(root), SHARED_MS).unref(),
			() => reads.delete(root),
		);
		return started;
	};
	/** The documents among `tracked` of the repository `root`. `key`: the list, whose titles are kept for the next read. */
	const documentsOf = async (key: string, root: string, tracked: ReadonlySet<string>): Promise<Document[]> => {
		const read = await readDocuments(root, tracked, titles.get(key));
		titles.set(key, read.titles);
		return [...read.documents];
	};
	/** What the repository for operations, the one of `clones` with the name `named`, holds for `clone`. */
	const operationsFor = async (clone: Clone, clones: readonly Clone[], named: string | undefined) => {
		const operations = operationsIn(clones, named);
		if (operations.kind === "none" || operations.clone.root === clone.root) return null;
		const { name, root } = operations.clone;
		const folder = folderFor(clone.name);
		try {
			const all = [...(await gitRead(root)).tracked];
			const its = new Set(all.filter((path) => path.startsWith(`${folder}/`)));
			const documents = await documentsOf(join(root, folder), root, its);
			// Without `docs` and the folder of the repository, which each of them stands in.
			return { repository: name, documents: documents.map((one) => ({ ...one, above: one.above.slice(2) })) };
		} catch (error) {
			// The list of the repositories says that Git cannot read this one: the documents of `clone` show without it.
			if (error instanceof Refusal) return null;
			throw error;
		}
	};
	const placeOf = async (folders: readonly string[], repository: string, path: string): Promise<Place> => {
		const { root } = cloneIn((await clonesIn(folders)).clones, repository);
		return { root, tracked: (await gitRead(root)).tracked, path };
	};

	host.serve(
		Docs,
		(_params, principal, _admitted, own) => {
			const settings = own.follow(configFile(own, DocsiteFile).attach);
			const signIns = own.get(SignIns, {});
			const folders = () => settingsOf(settings.value).folders;
			return {
				repositories: () =>
					answered(async () => {
						const now = settingsOf(settings.value);
						const { clones, unread } = await clonesIn(now.folders);
						const operations = operationsIn(clones, now.operations);
						const wrongOperations =
							operations.kind === "none" && operations.why === "not-listed" ? operations.named : null;
						const failed = unread.map(withTilde);
						const repositories: Repository[] = [];
						const add = async ({ name, root }: Clone) => {
							try {
								const { tracked, used } = await gitRead(root);
								const documents = documentsIn(tracked).length;
								repositories.push({ name, folder: withTilde(root), documents, used });
							} catch (error) {
								// One repository that Git cannot read does not take the others away; no Git does.
								if (!(error instanceof Refusal) || error.why === "no-git") throw error;
								failed.push(withTilde(root));
							}
						};
						for (let at = 0; at < clones.length; at += AT_A_TIME)
							await Promise.all(clones.slice(at, at + AT_A_TIME).map(add));
						repositories.sort((a, b) => b.used - a.used || a.name.localeCompare(b.name));
						return { kind: "repositories" as const, repositories, unread: failed, wrongOperations };
					}),
				tree: ({ repository }) =>
					answered(async () => {
						const now = settingsOf(settings.value);
						const { clones } = await clonesIn(now.folders);
						const clone = cloneIn(clones, repository);
						const { root } = clone;
						const [documents, operations] = await Promise.all([
							gitRead(root).then(({ tracked }) => documentsOf(root, root, tracked)),
							operationsFor(clone, clones, now.operations),
						]);
						return { kind: "tree" as const, folder: withTilde(root), documents, operations };
					}),
				document: ({ repository, path, known }) =>
					answered(async () => {
						const format = formatOf(path);
						if (format === undefined) throw new Refusal("gone");
						const place = await placeOf(folders(), repository, path);
						const { stamp, bytes } = await readWhole(place, DOCUMENT_BYTES_MAX, known);
						if (bytes === undefined) return { kind: "same" as const };
						const text = textOf(bytes);
						if (format === "markdown") return { kind: "markdown" as const, stamp, text };
						return { kind: "html" as const, stamp, beside: BESIDE.test(text) };
					}),
				picture: ({ repository, path }) =>
					answered(async () => {
						const type = PICTURES.get(/\.([^./]+)$/.exec(path)?.[1]?.toLowerCase() ?? "");
						if (type === undefined) throw new Refusal("gone");
						const { bytes } = await readWhole(await placeOf(folders(), repository, path), PICTURE_BYTES_MAX);
						return { kind: "picture" as const, type, data: (bytes ?? Buffer.alloc(0)).toString("base64") };
					}),
				frame: ({ repository, path }, ctx) =>
					answered(async () => {
						if (formatOf(path) !== "html") throw new Refusal("gone");
						const { bytes } = await readWhole(await placeOf(folders(), repository, path), DOCUMENT_BYTES_MAX);
						const html = textOf(bytes ?? Buffer.alloc(0));
						return {
							kind: "frame" as const,
							// All browsers of a person share this object: the frame gets the sign-in of the one that asks.
							url: await frameUrl(html, copies, signIns, ctx.principal ?? principal, ctx),
						};
					}),
			};
		},
		{ admit: admitOwner },
	);
	serveFrames(host, copies);
	servePlaces(host);
	servePageEntry(host, (own) => {
		const settings = own.follow(configFile(own, DocsiteFile).attach);
		return () => hasClone(settingsOf(settings.value).folders);
	});
});

/** The one among `clones` with this name. */
function cloneIn(clones: readonly Clone[], name: string): Clone {
	const clone = clones.find((each) => each.name === name);
	if (clone === undefined) throw new Refusal("gone");
	return clone;
}

/** `bytes` as UTF-8 text. */
function textOf(bytes: Buffer): string {
	try {
		return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
	} catch {
		throw new Refusal("no-text");
	}
}

/** What `read` answers, or why there is nothing. */
async function answered<T>(read: () => Promise<T>): Promise<T | Not> {
	try {
		return await read();
	} catch (error) {
		if (error instanceof Refusal) return { kind: "not", why: error.why };
		throw error;
	}
}
