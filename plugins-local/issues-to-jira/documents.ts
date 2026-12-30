// The documents of tickets as files in the repository for operations. Each write is one file in place of the one that the
// person saw, and one commit of this file alone. Nothing is pushed.

import { createHash, randomUUID } from "node:crypto";
import { link, lstat, mkdir, readdir, readFile, realpath, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { DocumentFailure } from "./document-failure.ts";
import { cleanText, documentIn, fileNameOf, fileOf, hasGaps, isOf, tableOf } from "./document-text.ts";
import { git } from "./git.ts";
import { DOCUMENT_TEXT_MAX } from "./own-documents.ts";

/** The repository for operations, as the plugin that shows the documents names it. */
export type Operations = {
	readonly name: string;
	readonly folder: string;
	/** The other repositories, each with its folder in this one. */
	readonly repositories: readonly { readonly name: string; readonly folder: string }[];
	/** The folder for a document that belongs to none. */
	readonly noRepository: string;
};

/** A document of a ticket. `repository`: `null` for none. */
export type Found = {
	readonly path: string;
	readonly title: string;
	readonly repository: string | null;
	readonly hasGaps: boolean;
	readonly isCommitted: boolean;
};

/** The documents of `ticket`, by their names. Throws a `DocumentFailure` when Git can't use the repository. */
export async function documentsOf(operations: Operations, ticket: string): Promise<Found[]> {
	const { folder: root, repositories, noRepository } = operations;
	await checkRoot(root);
	const all = dirname(noRepository);
	await checkFolder(root, all);
	const known = await knownIn(root, all);
	const paths: string[] = [];
	// A link is neither a folder nor a file here: it can lead out of the repository.
	for (const folder of await entriesOf(join(root, all))) {
		if (!folder.isDirectory()) continue;
		for (const file of await entriesOf(join(root, all, folder.name)))
			if (file.isFile() && isOf(ticket, file.name)) paths.push(`${all}/${folder.name}/${file.name}`);
	}
	return Promise.all(
		paths.sort().map(async (path) => {
			const { title, text } = documentIn((await readDocument(root, path)).whole);
			const folder = dirname(path);
			return {
				path,
				title: title ?? path.slice(folder.length + 1),
				repository:
					folder === noRepository
						? null
						: (repositories.find((one) => one.folder === folder)?.name ?? folder.slice(all.length + 1)),
				hasGaps: hasGaps(text),
				isCommitted: isCommitted(known, path),
			};
		}),
	);
}

/** The file at `path` with the mark of its content. */
export async function readDocument(root: string, path: string) {
	const file = join(root, path);
	const bytes = await onDisk(async () => {
		// Four bytes for each character that the form takes.
		if ((await stat(file)).size > 4 * DOCUMENT_TEXT_MAX) throw new DocumentFailure("disk", "too large");
		return readFile(file);
	});
	return { whole: bytes.toString("utf8"), version: createHash("sha256").update(bytes).digest("hex") };
}

/** What a person wrote. `title`: `null` for a file that does not begin with one. */
type Written = { readonly title: string | null; readonly text: string };

/** Writes the first document of a ticket and answers its path; `undefined`: something is there by now. */
export async function writeNew(
	{ folder: root, repositories, noRepository }: Operations,
	ticket: string,
	address: string,
	repository: string | null,
	{ title, text }: Written,
): Promise<string | undefined> {
	const folder = repository === null ? noRepository : repositories.find(({ name }) => name === repository)?.folder;
	if (folder === undefined) return undefined;
	const path = `${folder}/${fileNameOf(ticket, title ?? "")}`;
	const table = tableOf(ticket, address, repository, new Date());
	const whole = fileOf({ title: lineOf(title), table, text: cleanText(text) });
	await checkPath(root, path);
	return onDisk(async () => {
		await mkdir(join(root, folder), { recursive: true });
		// Unlike `rename`, `link` never takes the place of a file.
		const isWritten = await withWhole(root, whole, async (temporary) =>
			link(temporary, join(root, path)).then(
				() => true,
				(error: NodeJS.ErrnoException) => {
					if (error.code === "EEXIST") return false;
					throw error;
				},
			),
		);
		return isWritten ? path : undefined;
	});
}

/** Writes `text` in place of the document at `path`; `false`: the file is not the one with the mark `version` any more. */
export async function writeOver(
	root: string,
	path: string,
	version: string,
	{ title, text }: Written,
): Promise<boolean> {
	await checkPath(root, path);
	return onDisk(async () => {
		const { table } = documentIn((await readDocument(root, path)).whole);
		const whole = fileOf({ title: lineOf(title), table, text: cleanText(text) });
		return withWhole(root, whole, async (temporary) => {
			// The look at the file comes last: another program can write it at any time.
			if ((await readDocument(root, path)).version !== version) return false;
			await rename(temporary, join(root, path));
			return true;
		});
	});
}

/** Gives the document at `path` to Git in a commit of its own. What else is staged there stays as it is. */
export async function commit(root: string, path: string, message: string): Promise<void> {
	// Nothing changed: Git would refuse a commit without a change.
	if (isCommitted(await knownIn(root, path), path)) return;
	// Only its name: `commit --only` takes the text from the disk, and when Git refuses, no staged version stays behind.
	await git(root, ["add", "--intent-to-add", "--", path]);
	await git(root, ["commit", "--only", "-m", message, "--", path]);
	if (!isCommitted(await knownIn(root, path), path))
		throw new DocumentFailure("git", `git status: ${path} is not committed`);
}

/**
 * Throws when a write to `path`, or a commit of it, would reach a file outside of the repository, or take away what
 * somebody staged. It comes before the write: after it, a version that is staged always differs from the disk.
 */
export async function checkPath(root: string, path: string): Promise<void> {
	await checkFolder(root, dirname(path));
	// Two letters: one version is staged, and the disk has another. `??` and `!!` are files that Git does not have.
	if (/^[^ ?!][^ ]$/.test((await knownIn(root, path)).changed.get(path) ?? ""))
		throw new DocumentFailure("staged", path);
}

/** Throws when `folder`, or the nearest one above it that exists, is not a folder of this repository. */
async function checkFolder(root: string, folder: string): Promise<void> {
	let nearest = folder;
	while (nearest !== "." && !(await isThere(join(root, nearest)))) nearest = dirname(nearest);
	const real = await onDisk(() => realpath(root));
	const isLink = (await onDisk(() => realpath(join(root, nearest)))) !== join(real, nearest);
	if (isLink || (await topOf(join(root, nearest))) !== real) throw new DocumentFailure("outside", nearest);
}

/** Throws when `root` is not the top of a repository that Git can use. */
async function checkRoot(root: string): Promise<void> {
	const top = await topOf(root);
	// A broken `.git` leads Git to a repository around it.
	if (top !== (await onDisk(() => realpath(root)))) throw new DocumentFailure("git", top);
}

/** The top folder of the repository that Git uses in `folder`. */
const topOf = async (folder: string) => (await git(folder, ["rev-parse", "--show-toplevel"])).replace(/\n$/, "");

/** What Git knows of some files. */
type Known = {
	/** The files that it has, staged ones too. */
	readonly listed: ReadonlySet<string>;
	/** The two letters of `git status` for each file that it does not have as it is on the disk. */
	readonly changed: ReadonlyMap<string, string>;
};

/** What Git knows of the files at `path` and below it. */
async function knownIn(root: string, path: string): Promise<Known> {
	const asked = ["status", "--porcelain", "-z", "--no-renames", "--untracked-files=all", "--ignored", "--", path];
	const [listed, changed] = await Promise.all([git(root, ["ls-files", "-z", "--", path]), git(root, asked)]);
	return {
		listed: new Set(listed.split("\0")),
		changed: new Map(changed.split("\0").map((line) => [line.slice(3), line.slice(0, 2)])),
	};
}

/** Git says nothing of a file in a repository of its own below this one: only its list tells that it lacks the file. */
const isCommitted = ({ listed, changed }: Known, path: string) => listed.has(path) && !changed.has(path);

/** Runs `work` with a file outside of the working tree that has `whole`, so that no half of it ever stands there. */
async function withWhole<T>(root: string, whole: string, work: (temporary: string) => Promise<T>): Promise<T> {
	const temporary = join(root, ".git", `issues-to-jira-${randomUUID()}`);
	try {
		await writeFile(temporary, whole);
		return await work(temporary);
	} finally {
		await rm(temporary, { force: true });
	}
}

/** Whether something is at `path`, also a link that leads nowhere. */
const isThere = (path: string) =>
	onDisk(() =>
		lstat(path).then(
			() => true,
			(error: NodeJS.ErrnoException) => {
				if (error.code === "ENOENT") return false;
				throw error;
			},
		),
	);

const entriesOf = (folder: string) =>
	onDisk(() =>
		readdir(folder, { withFileTypes: true }).catch((error: NodeJS.ErrnoException) => {
			if (error.code === "ENOENT") return [];
			throw error;
		}),
	);

const lineOf = (title: string | null) => title?.trim().replace(/\s+/g, " ") ?? null;

/** What `work` answers; a refusal of the disk becomes a `DocumentFailure` with its code. */
async function onDisk<T>(work: () => Promise<T>): Promise<T> {
	try {
		return await work();
	} catch (error) {
		if (error instanceof DocumentFailure || !(error instanceof Error) || !("code" in error)) throw error;
		throw new DocumentFailure("disk", String(error.code));
	}
}
