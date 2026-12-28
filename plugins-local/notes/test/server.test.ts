// Server tests for `tenant.notes`: stale save refusal, `.local/.gitignore` (including linked worktrees, re-included
// `*.md`, later `git init`, and incomplete existing `.local/.gitignore`), foreign `.git` pointer isolation against a
// real repository, symlink refusal for `NOTES.md` and `.local`, and owner-only admission.

import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	isChordError,
	type PiRoamPrincipal,
	type Reference,
	until,
} from "@earendil-works/pi-roam/v1";
import { ids, owner, person, testPlugin, within } from "@earendil-works/pi-roam/v1/testing";
import { readNote, writeNote } from "../note-file.ts";
import { Notes, ProjectNote, type SaveResult } from "../own.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let host: Awaited<ReturnType<typeof testPlugin>>;
let scratch: string;

beforeEach(async () => {
	host = await testPlugin(ROOT, { kind: "server" }, context);
	scratch = await realpath(await mkdtemp(join(tmpdir(), "tenant-notes-test-")));
});

afterEach(async () => {
	await host?.close(context);
	if (scratch !== undefined) await rm(scratch, { recursive: true, force: true });
});

type HeldNote = Reference<typeof ProjectNote>;
type HeldNotes = Reference<typeof Notes>;

const asPrincipal = <T>(principal: PiRoamPrincipal, body: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
	host.host.root(body, context, { principal });

const withNote = <T>(
	principal: PiRoamPrincipal,
	project: string,
	body: (note: HeldNote, ctx: Ctx<PiRoamPrincipal>) => Promise<T>,
) => asPrincipal(principal, async (ctx) => await body(await ctx.get(ProjectNote, { project }), ctx));

const withNotes = <T>(principal: PiRoamPrincipal, body: (notes: HeldNotes, ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
	asPrincipal(principal, async (ctx) => await body(await ctx.get(Notes, {}), ctx));

const git = (cwd: string, ...args: string[]) =>
	execFileSync("git", args, {
		cwd,
		encoding: "utf8",
		env: {
			...process.env,
			GIT_CONFIG_GLOBAL: "/dev/null",
			GIT_CONFIG_SYSTEM: "/dev/null",
		},
	}).trim();

describe("stale saves", () => {
	it("refuses a save from an old text and keeps both texts", async () => {
		const project = join(scratch, "shop");
		await mkdir(project);
		const me = await owner(host, context);

		await withNote(me, project, async (note, ctx) => {
			const initial = await until(note.snapshot, (s) => s.kind !== "loading", within("initial snapshot", ctx));
			assert.equal(initial.kind, "ok");
			assert.equal(initial.exists, false);

			const first = await note.save({ expected: null, text: "Version 1\n" }, ctx);
			assert.equal(first.kind, "saved");

			const second = await note.save({ expected: first.stamp, text: "Version 2\n" }, ctx);
			assert.equal(second.kind, "saved");

			const stale = await note.save({ expected: first.stamp, text: "Stale edit from version 1\n" }, ctx);
			assert.equal(stale.kind, "conflict");
			assert.deepEqual(stale.current, { exists: true, text: "Version 2\n", stamp: second.stamp });
			assert.equal(await readFile(join(project, ".local", "NOTES.md"), "utf8"), "Version 2\n");
		});
	});
});

describe("two Pi servers on one computer", () => {
	it("saves only one of two texts written at the same time from the same version", async () => {
		const project = join(scratch, "two-servers");
		await mkdir(project);
		// Each writer is a process of its own, as two servers are, and answers one line for each line it gets.
		const program = `
			import { createInterface } from "node:readline";
			import { writeNote } from ${JSON.stringify(new URL("../note-file.ts", import.meta.url).href)};
			for await (const line of createInterface({ input: process.stdin })) {
				const { text, expected } = JSON.parse(line);
				console.log(JSON.stringify(await writeNote(${JSON.stringify(project)}, text, expected)));
			}`;
		const writers = ["a", "b"].map((name) => {
			const child = spawn(
				process.execPath,
				[...process.execArgv.filter((arg) => !arg.startsWith("--test")), "--input-type=module", "-e", program],
				{
					stdio: ["pipe", "pipe", "inherit"],
				},
			);
			const answers = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
			const write = async (text: string, expected: string | null): Promise<{ text: string; result: SaveResult }> => {
				child.stdin.write(`${JSON.stringify({ text, expected })}\n`);
				const { value } = await answers.next();
				return { text, result: JSON.parse(value) };
			};
			return { name, child, write };
		});
		try {
			let expected: string | null = null;
			for (let round = 0; round < 80; round++) {
				const base: string | null = expected;
				const ended: { text: string; result: SaveResult }[] = await Promise.all(
					writers.map(({ name, write }) => write(`${name}${round}`, base)),
				);
				const saved = ended.filter(({ result }) => result.kind === "saved");
				assert.equal(saved.length, 1, `round ${round}: ${JSON.stringify(ended)}`);
				const disk = await readNote(project);
				assert.ok(disk.kind === "ok");
				assert.equal(disk.text, saved[0]?.text);
				expected = disk.stamp;
			}
		} finally {
			for (const { child } of writers) child.kill();
		}
	});
});

describe("the lock file", () => {
	it("leaves a database of somebody else under its name unchanged and still saves", async () => {
		const lock = join(scratch, ".local", ".NOTES.md.lock.tmp");
		await mkdir(join(scratch, ".local"));
		const other = new DatabaseSync(lock);
		other.exec("PRAGMA journal_mode = WAL; CREATE TABLE thing (id INTEGER)");
		other.close();
		const before = await readFile(lock);

		assert.equal((await writeNote(scratch, "Mine\n", null)).kind, "saved");
		assert.deepEqual(await readFile(lock), before);
	});
});

describe("Git ignore", () => {
	it("shares one note across linked worktrees and keeps git status clean via .local/.gitignore", async () => {
		const main = join(scratch, "repo-main");
		const wt = join(scratch, "repo-wt");
		await mkdir(main);
		git(main, "init", "-q", "-b", "main");
		git(main, "config", "user.name", "Test");
		git(main, "config", "user.email", "test@example.invalid");
		git(main, "commit", "-q", "--allow-empty", "-m", "init");
		git(main, "worktree", "add", "-q", "-b", "topic/wt", wt);

		const me = await owner(host, context);
		const resolved = await withNotes(me, (notes, ctx) => notes.resolve({ folder: wt }, ctx));
		assert.deepEqual(resolved, { kind: "project", project: main });

		const firstStamp = await withNote(me, main, async (note, ctx) => {
			const res = await note.save({ expected: null, text: "Saved from main\n" }, ctx);
			assert.equal(res.kind, "saved");
			return res.stamp;
		});

		await withNote(me, wt, async (note, ctx) => {
			const res = await note.save({ expected: firstStamp, text: "Saved from worktree\n" }, ctx);
			assert.equal(res.kind, "saved");
		});

		assert.equal(await readFile(join(main, ".local", "NOTES.md"), "utf8"), "Saved from worktree\n");
		assert.equal(existsSync(join(wt, ".local")), false);
		assert.equal(existsSync(join(main, ".gitignore")), false);
		assert.equal(git(main, "status", "--porcelain", "-uall"), "");
		assert.equal(git(wt, "status", "--porcelain", "-uall"), "");
	});

	it("keeps NOTES.md out of Git when the repository .gitignore re-includes *.md", async () => {
		const repo = join(scratch, "reinclude-md");
		await mkdir(repo);
		git(repo, "init", "-q", "-b", "main");
		git(repo, "config", "user.name", "Test");
		git(repo, "config", "user.email", "test@example.invalid");
		await writeFile(join(repo, ".gitignore"), "*\n!*/\n!*.md\n");
		git(repo, "add", "-f", ".gitignore");
		git(repo, "commit", "-q", "-m", "init");

		const me = await owner(host, context);
		const res = await withNote(me, repo, (note, ctx) => note.save({ expected: null, text: "Private note\n" }, ctx));
		assert.equal(res.kind, "saved");
		assert.equal(git(repo, "status", "--porcelain", "-uall"), "");
	});

	it("keeps NOTES.md out of Git when the folder or a parent becomes a repository after the note", async () => {
		const me = await owner(host, context);

		const later = join(scratch, "later-repo");
		await mkdir(later);
		const res1 = await withNote(me, later, (note, ctx) => note.save({ expected: null, text: "Before init\n" }, ctx));
		assert.equal(res1.kind, "saved");
		git(later, "init", "-q", "-b", "main");
		assert.equal(git(later, "status", "--porcelain", "-uall"), "");

		const outer = join(scratch, "outer-later");
		const inner = join(outer, "inner");
		await mkdir(inner, { recursive: true });
		const res2 = await withNote(me, inner, (note, ctx) => note.save({ expected: null, text: "In subfolder\n" }, ctx));
		assert.equal(res2.kind, "saved");
		git(outer, "init", "-q", "-b", "main");
		assert.equal(git(outer, "status", "--porcelain", "-uall"), "");
	});

	it("refuses to save and leaves an existing .local/.gitignore unchanged when it does not cover the note", async () => {
		const me = await owner(host, context);

		const partial = join(scratch, "existing-gitignore");
		await mkdir(join(partial, ".local"), { recursive: true });
		await writeFile(join(partial, ".local", ".gitignore"), "*.log\n");
		const res1 = await withNote(me, partial, (note, ctx) =>
			note.save({ expected: null, text: "Should refuse\n" }, ctx),
		);
		assert.equal(res1.kind, "refused");
		assert.equal(res1.reason, "gitignore-missing");
		assert.equal(await readFile(join(partial, ".local", ".gitignore"), "utf8"), "*.log\n");
		assert.equal(existsSync(join(partial, ".local", "NOTES.md")), false);

		const negated = join(scratch, "negated-local-gitignore");
		await mkdir(join(negated, ".local"), { recursive: true });
		await writeFile(join(negated, ".local", ".gitignore"), "*\n!keep.txt\n");
		const res2 = await withNote(me, negated, (note, ctx) =>
			note.save({ expected: null, text: "Should refuse\n" }, ctx),
		);
		assert.equal(res2.kind, "refused");
		assert.equal(res2.reason, "gitignore-missing");
		assert.equal(await readFile(join(negated, ".local", ".gitignore"), "utf8"), "*\n!keep.txt\n");
		assert.equal(existsSync(join(negated, ".local", "NOTES.md")), false);
	});
});

describe("foreign .git pointer isolation", () => {
	it("writes nothing to a real foreign repository when a .git file is not proved", async () => {
		const me = await owner(host, context);

		// A real foreign repository with a real linked worktree so removing the back-pointer proof redirects here.
		const foreign = join(scratch, "foreign-repo");
		const foreignWt = join(scratch, "foreign-wt");
		await mkdir(foreign);
		git(foreign, "init", "-q", "-b", "main");
		git(foreign, "config", "user.name", "Test");
		git(foreign, "config", "user.email", "test@example.invalid");
		git(foreign, "commit", "-q", "--allow-empty", "-m", "init");
		git(foreign, "worktree", "add", "-q", "-b", "topic/foreign", foreignWt);

		// Case 1: `.git` points at the foreign repo's real worktree gitdir (back-pointer points to `foreignWt`, not here).
		const badWorktree = join(scratch, "bad-worktree");
		await mkdir(badWorktree);
		await writeFile(join(badWorktree, ".git"), `gitdir: ${join(foreign, ".git", "worktrees", "foreign-wt")}\n`);

		const resolved1 = await withNotes(me, (notes, ctx) => notes.resolve({ folder: badWorktree }, ctx));
		assert.deepEqual(resolved1, { kind: "project", project: badWorktree });
		const res1 = await withNote(me, badWorktree, (note, ctx) => note.save({ expected: null, text: "hello\n" }, ctx));
		assert.equal(res1.kind, "saved");
		assert.equal(existsSync(join(foreign, ".local")), false);
		assert.equal(existsSync(join(foreignWt, ".local")), false);

		// Case 2: forged worktree folder whose `gitdir` points back here, but `commondir` points at `foreign/.git`.
		const badCommon = join(scratch, "bad-common");
		const forgedWt = join(badCommon, "forged-wt");
		await mkdir(forgedWt, { recursive: true });
		await writeFile(join(badCommon, ".git"), `gitdir: ${forgedWt}\n`);
		await writeFile(join(forgedWt, "gitdir"), `${join(badCommon, ".git")}\n`);
		await writeFile(join(forgedWt, "HEAD"), "ref: refs/heads/main\n");
		await writeFile(join(forgedWt, "commondir"), `${join(foreign, ".git")}\n`);

		const resolved2 = await withNotes(me, (notes, ctx) => notes.resolve({ folder: badCommon }, ctx));
		assert.deepEqual(resolved2, { kind: "project", project: badCommon });
		const res2 = await withNote(me, badCommon, (note, ctx) => note.save({ expected: null, text: "hello\n" }, ctx));
		assert.equal(res2.kind, "saved");
		assert.equal(existsSync(join(foreign, ".local")), false);
	});
});

describe("symbolic link refusal", () => {
	it("refuses a symbolic link in place of NOTES.md or .local and leaves its target unchanged", async () => {
		const me = await owner(host, context);

		const fileTarget = join(scratch, "outside-note.md");
		await writeFile(fileTarget, "keep file target\n");
		const projFileLink = join(scratch, "proj-file-link");
		await mkdir(join(projFileLink, ".local"), { recursive: true });
		await symlink(fileTarget, join(projFileLink, ".local", "NOTES.md"));

		await withNote(me, projFileLink, async (note, ctx) => {
			const snap = await until(note.snapshot, (s) => s.kind !== "loading", within("file symlink snapshot", ctx));
			assert.equal(snap.kind, "refused");
			assert.equal(snap.reason, "file-symlink");

			const res = await note.save({ expected: null, text: "overwrite attempt" }, ctx);
			assert.equal(res.kind, "refused");
			assert.equal(res.reason, "file-symlink");
		});
		assert.equal(await readFile(fileTarget, "utf8"), "keep file target\n");

		const dirTarget = join(scratch, "outside-dir");
		await mkdir(dirTarget);
		await writeFile(join(dirTarget, "NOTES.md"), "keep dir target\n");
		const projDirLink = join(scratch, "proj-dir-link");
		await mkdir(projDirLink);
		await symlink(dirTarget, join(projDirLink, ".local"));

		await withNote(me, projDirLink, async (note, ctx) => {
			const snap = await until(note.snapshot, (s) => s.kind !== "loading", within("dir symlink snapshot", ctx));
			assert.equal(snap.kind, "refused");
			assert.equal(snap.reason, "local-symlink");

			const res = await note.save({ expected: null, text: "overwrite attempt" }, ctx);
			assert.equal(res.kind, "refused");
			assert.equal(res.reason, "local-symlink");
		});
		assert.equal(await readFile(join(dirTarget, "NOTES.md"), "utf8"), "keep dir target\n");
	});

	it("refuses a save when the held project folder became a symbolic link and writes nothing to the other folder", async () => {
		const me = await owner(host, context);
		const project = join(scratch, "proj-became-link");
		const other = join(scratch, "other-folder");
		await mkdir(project);
		await mkdir(other);

		await withNote(me, project, async (note, ctx) => {
			const initial = await until(note.snapshot, (s) => s.kind !== "loading", within("initial snapshot", ctx));
			assert.equal(initial.kind, "ok");

			await rm(project, { recursive: true, force: true });
			await symlink(other, project);

			const res = await note.save({ expected: null, text: "must not escape\n" }, ctx);
			assert.equal(res.kind, "refused");
		});
		assert.equal(existsSync(join(other, ".local")), false);
	});
});

describe("owner-only access", () => {
	it("refuses everyone except an owner from reading or writing", async () => {
		const project = join(scratch, "private-proj");
		await mkdir(join(project, ".local"), { recursive: true });
		await writeFile(join(project, ".local", "NOTES.md"), "owner only\n");

		const others: PiRoamPrincipal[] = [
			await person(host, { name: "Leo" }, context),
			{ kind: "worker", session: ids.session("s1") },
		];
		const forbidden = (error: unknown) => isChordError(error) && error.code === "forbidden";

		for (const principal of others) {
			await assert.rejects(
				withNotes(principal, (notes, ctx) => notes.resolve({ folder: project }, ctx)),
				forbidden,
			);
			await assert.rejects(
				withNote(principal, project, async (note) => note.snapshot.value),
				forbidden,
			);
			await assert.rejects(
				withNote(principal, project, (note, ctx) => note.save({ expected: null, text: "intrusion" }, ctx)),
				forbidden,
			);
		}
		assert.equal(await readFile(join(project, ".local", "NOTES.md"), "utf8"), "owner only\n");
	});
});
