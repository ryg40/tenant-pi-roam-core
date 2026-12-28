// Resolving a local folder to its project (the main checkout of its Git repository, so all linked worktrees share one
// note). Reads `.git` entries directly and never runs Git. A `.git` file is only a hint and leads to another folder
// only when that folder proves it owns this checkout.

import type { Stats } from "node:fs";
import { lstat, realpath, stat } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { errnoCode, isPlain, isRealDir, readSafeFile } from "./fs-safe.ts";
import { isFolder, type ProjectResolution } from "./own.ts";

const GIT_POINTER_MAX = 8_192;
const GIT_TEXT_MAX = 500_000;

type GitInspection =
	| { readonly kind: "none" }
	| { readonly kind: "repo"; readonly project: string }
	| { readonly kind: "invalid" };

/** Resolves `folder` to its canonical project (main checkout of its repo, or the folder itself). */
export async function resolveProject(folder: string): Promise<ProjectResolution> {
	if (!isFolder(folder)) return { kind: "refused", reason: "not-found", detail: "" };
	let start: string;
	try {
		start = await realpath(folder);
		if (!(await stat(start)).isDirectory()) return { kind: "refused", reason: "not-directory", detail: "" };
	} catch (error) {
		const code = errnoCode(error);
		return code === "ENOENT" || code === "ENOTDIR"
			? { kind: "refused", reason: "not-found", detail: "" }
			: { kind: "refused", reason: "io", detail: code };
	}
	for (let at = start; ; at = dirname(at)) {
		const git = await inspectGit(at);
		if (git.kind === "repo") return { kind: "project", project: git.project };
		// Stop at an unproved `.git` so we never redirect to a parent or foreign folder.
		if (git.kind === "invalid") return { kind: "project", project: at };
		if (dirname(at) === at) return { kind: "project", project: start };
	}
}

async function inspectGit(at: string): Promise<GitInspection> {
	if (at === "/") return { kind: "none" };
	const entry = join(at, ".git");
	let found: Stats;
	try {
		found = await lstat(entry);
	} catch (error) {
		return errnoCode(error) === "ENOENT" ? { kind: "none" } : { kind: "invalid" };
	}
	if (found.isSymbolicLink()) return { kind: "invalid" };
	if (found.isDirectory()) return (await hasGitEntries(entry)) ? { kind: "repo", project: at } : { kind: "none" };
	if (!found.isFile()) return { kind: "invalid" };

	const dotGit = await readSafeFile(entry, GIT_POINTER_MAX);
	if (dotGit.kind !== "ok") return { kind: "invalid" };
	const firstLine = dotGit.text.split("\n")[0]?.replace(/\r$/, "") ?? "";
	if (!firstLine.startsWith("gitdir: ")) return { kind: "invalid" };
	const rawTarget = firstLine.slice("gitdir: ".length);
	if (rawTarget === "" || rawTarget.includes("\0")) return { kind: "invalid" };

	const gitDir = resolve(at, rawTarget);
	if (!(await isRealDir(gitDir))) return { kind: "invalid" };

	// Proof 1: linked worktree (`<commonDir>/worktrees/<name>/gitdir` points back to `<at>/.git`).
	const worktree = await verifyWorktree(at, entry, gitDir);
	if (worktree !== undefined) return worktree;
	// Proof 2: submodule (real Git dir whose `[core] worktree` names `<at>`).
	const submodule = await verifySubmodule(at, gitDir);
	if (submodule !== undefined) return submodule;
	return { kind: "invalid" };
}

async function verifyWorktree(at: string, dotGitPath: string, gitDir: string): Promise<GitInspection | undefined> {
	const back = await readSafeFile(join(gitDir, "gitdir"), GIT_POINTER_MAX);
	if (back.kind === "absent") return undefined;
	if (back.kind !== "ok" || back.text.trim() === "") return { kind: "invalid" };
	if (resolveDirect(gitDir, back.text.trim()) !== dotGitPath) return { kind: "invalid" };
	if (!(await hasHead(gitDir))) return { kind: "invalid" };

	const common = await readSafeFile(join(gitDir, "commondir"), GIT_POINTER_MAX);
	if (common.kind !== "ok" || common.text.trim() === "") return { kind: "invalid" };
	const commonDir = resolve(gitDir, common.text.trim());
	// Require `gitDir` directly under `<commonDir>/worktrees/` so a forged folder cannot redirect `commondir`.
	if (dirname(gitDir) !== join(commonDir, "worktrees")) return { kind: "invalid" };
	if (!(await isRealGitDir(commonDir))) return { kind: "invalid" };

	const { bare } = await readCoreConfig(commonDir);
	const project = !bare && basename(commonDir) === ".git" && dirname(commonDir) !== "/" ? dirname(commonDir) : at;
	return { kind: "repo", project };
}

async function verifySubmodule(at: string, gitDir: string): Promise<GitInspection | undefined> {
	if (!(await isRealGitDir(gitDir))) return undefined;
	const { worktree } = await readCoreConfig(gitDir);
	if (worktree === undefined || worktree === "") return undefined;
	return resolveDirect(gitDir, worktree) === at ? { kind: "repo", project: at } : { kind: "invalid" };
}

/** Resolves `raw` textually from `base` without following links, refusing `..` after any real segment. */
function resolveDirect(base: string, raw: string): string | undefined {
	if (raw === "" || raw.includes("\0") || raw.includes("\n") || raw.includes("\r")) return undefined;
	let seenName = raw.startsWith("/");
	for (const part of raw.split("/")) {
		if (part === "" || part === ".") continue;
		if (part === "..") {
			if (seenName) return undefined;
		} else seenName = true;
	}
	return resolve(base, raw);
}

async function hasHead(dir: string): Promise<boolean> {
	// Git with `core.preferSymlinkRefs` uses a symbolic link for `HEAD` that dangles once `pack-refs` packs the ref.
	const info = await lstat(join(dir, "HEAD")).catch(() => undefined);
	return info !== undefined && (info.isFile() || info.isSymbolicLink());
}

async function hasGitEntries(dir: string): Promise<boolean> {
	const [h, o] = await Promise.all([hasHead(dir), stat(join(dir, "objects")).catch(() => undefined)]);
	return Boolean(h && o?.isDirectory());
}

async function isRealGitDir(dir: string): Promise<boolean> {
	const [d, h, o] = await Promise.all([isRealDir(dir), hasHead(dir), isPlain(join(dir, "objects"), "dir")]);
	return d && h && o;
}

async function readCoreConfig(dir: string): Promise<{ readonly worktree: string | undefined; readonly bare: boolean }> {
	const [wtCfg, cfg] = await Promise.all([
		readSafeFile(join(dir, "config.worktree"), GIT_TEXT_MAX),
		readSafeFile(join(dir, "config"), GIT_TEXT_MAX),
	]);
	const wt = wtCfg.kind === "ok" ? parseCoreConfig(wtCfg.text) : undefined;
	const base = cfg.kind === "ok" ? parseCoreConfig(cfg.text) : undefined;
	return { worktree: wt?.worktree ?? base?.worktree, bare: wt?.bare ?? base?.bare ?? false };
}

function parseCoreConfig(text: string): {
	readonly worktree: string | undefined;
	readonly bare: boolean | undefined;
} {
	let inCore = false;
	let worktree: string | undefined;
	let bare: boolean | undefined;
	for (const raw of text.split(/\r?\n/)) {
		const t = raw.trim();
		if (t === "" || t.startsWith("#") || t.startsWith(";")) continue;
		if (t.startsWith("[")) {
			inCore = /^\[core\](?:\s*[#;].*)?$/i.test(t);
			continue;
		}
		if (!inCore) continue;
		const eq = t.indexOf("=");
		if (eq < 0) continue;
		const key = t.slice(0, eq).trim().toLowerCase();
		if (key === "worktree") worktree = unquoteGitValue(t.slice(eq + 1));
		else if (key === "bare") bare = unquoteGitValue(t.slice(eq + 1)).toLowerCase() === "true";
	}
	return { worktree, bare };
}

function unquoteGitValue(raw: string): string {
	let out = "";
	let quoted = false;
	let i = 0;
	while (i < raw.length && (raw[i] === " " || raw[i] === "\t")) i++;
	for (; i < raw.length; i++) {
		const ch = raw[i]!;
		if (!quoted && (ch === "#" || ch === ";")) break;
		if (ch === '"') quoted = !quoted;
		else if (ch === "\\" && i + 1 < raw.length) {
			const next = raw[++i]!;
			out += next === "n" ? "\n" : next === "t" ? "\t" : next === "b" ? "\b" : next;
		} else out += ch;
	}
	return quoted ? out : out.trimEnd();
}
