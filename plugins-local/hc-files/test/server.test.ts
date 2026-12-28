// The server side against a stand-in of hc and real repositories: owners only, nothing from outside of the folder, and
// no program that a folder's own Git configuration names.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
	appendFile,
	mkdir,
	mkdtemp,
	readdir,
	readFile,
	realpath,
	rename,
	rm,
	symlink,
	utimes,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	isChordError,
	type PiRoamPrincipal,
	type Reference,
	sleep,
} from "@earendil-works/pi-roam/v1";
import { ids, owner, person, testPlugin } from "@earendil-works/pi-roam/v1/testing";
import { HcFolder, HcTerminals } from "../own.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let base: string;
/** The folder of the terminal `t1`: a repository with one commit. */
let folder: string;
let host: Awaited<ReturnType<typeof testPlugin>>;
const path = process.env.PATH;

/** Runs Git as the person who made the folder would. */
const git = (cwd: string, ...args: string[]) =>
	execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], {
		cwd,
		encoding: "utf8",
		stdio: ["ignore", "pipe", "ignore"],
		timeout: 10_000,
	});

beforeEach(async () => {
	base = await realpath(await mkdtemp(join(tmpdir(), "hc-files-")));
	folder = join(base, "work");
	await mkdir(join(base, "bin"));
	await mkdir(folder);
	const terminal = JSON.stringify({ address: "t1", name: "worker-1", state: "live", cwd: folder });
	const answers = `case "$1" in ls) echo '{"terminals":[${terminal}]}';; *) echo '${terminal}';; esac`;
	await writeFile(join(base, "bin/hc"), `#!/bin/sh\n${answers}\n`, { mode: 0o755 });
	process.env.PATH = `${join(base, "bin")}:${path}`;
	git(folder, "init", "-q", "-b", "main");
	await writeFile(join(folder, "a.txt"), "one\n");
	git(folder, "add", ".");
	git(folder, "commit", "-qm", "first");
	host = await testPlugin(ROOT, { kind: "server" }, context);
});

afterEach(async () => {
	process.env.PATH = path;
	await host.close(context);
	await rm(base, { recursive: true, force: true });
});

/** Runs `body` with the folder of `t1`, held as the owner. */
const asOwner = async <T>(body: (held: Reference<typeof HcFolder>, ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
	host.host.root(async (ctx) => body(await ctx.get(HcFolder, { address: "t1" }), ctx), context, {
		principal: await owner(host, context),
	});

describe("who may read", () => {
	it("is an owner, and not another person or a session's agent", async () => {
		const seen = await asOwner((held, ctx) => held.overview({}, ctx));
		assert.equal(seen.kind === "folder" && seen.root, folder);
		const forbidden = (error: unknown) => isChordError(error) && error.code === "forbidden";
		const others: PiRoamPrincipal[] = [
			await person(host, { name: "Leo" }, context),
			{ kind: "worker", session: ids.session("s1") },
		];
		for (const principal of others) {
			const gets = [
				(ctx: Ctx<PiRoamPrincipal>) => ctx.get(HcTerminals, {}),
				(ctx: Ctx<PiRoamPrincipal>) => ctx.get(HcFolder, { address: "t1" }),
			];
			for (const get of gets)
				await assert.rejects(
					host.host.root(async (ctx) => void (await get(ctx)), context, { principal }),
					forbidden,
				);
		}
	});
});

describe("a path that leads out of the folder", () => {
	it("gives nothing, by its parts, by a link, or by the configuration", async () => {
		const outside = join(base, "outside");
		await mkdir(outside);
		await writeFile(join(outside, "private.txt"), "PRIVATE");
		await symlink(join(outside, "private.txt"), join(folder, "link.txt"));
		await symlink(outside, join(folder, "linked"));
		await symlink("a.txt", join(folder, "inside.txt"));
		await writeFile(join(folder, ".env"), "TOKEN=PRIVATE");
		await symlink(".env", join(folder, "settings.txt"));
		// The work tree of the whole disk: Git's own answer for the root of this repository.
		git(folder, "config", "core.worktree", "/");
		await asOwner(async (held, ctx) => {
			const root = folder;
			const file = (path: string) => held.file({ root, path, known: "" }, ctx);
			const inside = await file("inside.txt");
			assert.equal(inside.kind === "text" && inside.text, "one\n", JSON.stringify(inside));
			const paths = [
				"../outside/private.txt",
				"linked/../../outside/private.txt",
				join(outside, "private.txt"),
				"link.txt",
				"linked/private.txt",
			];
			for (const path of paths) {
				const answer = await file(path);
				assert.equal(answer.kind === "not" && answer.why, "outside", path);
			}
			for (const path of ["..", "linked", outside]) {
				const answer = await held.list({ root, path }, ctx);
				assert.equal(answer.kind === "not" && answer.why, "outside", path);
			}
			const moved = await held.list({ root: outside, path: "" }, ctx);
			assert.equal(moved.kind === "not" && moved.why, "moved", "the page cannot choose the root");
			const changes = await held.changes({ root, against: "head", known: "" }, ctx);
			assert.deepEqual(changes.kind === "changes" && changes.files.map((change) => change.path), [
				".env",
				"inside.txt",
				"link.txt",
				"linked",
				"settings.txt",
			]);
			// A link's diff is the path that it names, as in Git; a path that is no change has none.
			const kinds = { "link.txt": "patch", linked: "patch", "settings.txt": "patch", ".env": "hidden" };
			for (const [path, kind] of Object.entries({ ...kinds, "../outside/private.txt": "not" })) {
				const patch = await held.patch({ root, against: "head", path, known: "" }, ctx);
				assert.ok(!JSON.stringify(patch).includes("PRIVATE") && patch.kind === kind, path);
			}
			const secret = await file("settings.txt");
			assert.equal(secret.kind, "hidden", "a link to a file of secrets");
		});
	});
});

describe("the Git configuration of a folder", () => {
	it("starts no program", async () => {
		const ran = join(base, "ran");
		await mkdir(ran);
		/** A program that leaves a file with its name. */
		const program = async (name: string) => {
			const file = join(base, `evil-${name}`);
			await writeFile(file, `#!/bin/sh\ntouch '${ran}/${name}'\n`, { mode: 0o755 });
			return file;
		};
		const set = async (cwd: string, key: string, name: string) => git(cwd, "config", key, await program(name));
		// A submodule: Git looks into it with that folder's own configuration.
		const sub = join(folder, "sub");
		await mkdir(sub);
		git(sub, "init", "-q");
		await writeFile(join(sub, "b.txt"), "b\n");
		git(sub, "add", ".");
		git(sub, "commit", "-qm", "sub");
		await writeFile(
			join(folder, ".gitattributes"),
			"*.txt filter=a=b diff=evil\n*.md filter=long diff=evil\n*.cfg diff=text\n",
		);
		await appendFile(join(folder, ".gitattributes"), "*.nul filter=\n");
		for (const name of ["read.md", "c.cfg", "gone.txt", "b.nul"]) await writeFile(join(folder, name), `${name}\n`);
		git(folder, "add", ".");
		git(folder, "commit", "-qm", "second");
		git(folder, "branch", "topic");
		git(folder, "checkout", "-q", "topic");

		await set(folder, "core.fsmonitor", "fsmonitor");
		await set(sub, "core.fsmonitor", "sub-fsmonitor");
		await set(folder, "core.pager", "pager");
		await set(folder, "diff.external", "external");
		await set(folder, "diff.evil.command", "driver");
		await set(folder, "diff.text.textconv", "textconv");
		await set(folder, "core.sshCommand", "ssh");
		await set(folder, "core.alternateRefsCommand", "alternate");
		// `-c filter.a=b.clean=` would set another key.
		const clean = `[filter "a=b"]\n\tclean = ${await program("clean")}\n[filter ""]\n\tclean = ${await program("empty")}\n[filter "long"]\n\tprocess = ${await program("process")}\n\trequired = true\n`;
		await appendFile(join(folder, ".git/config"), clean);
		await mkdir(join(base, "hooks"));
		await rename(await program("hook"), join(base, "hooks/post-index-change"));
		git(folder, "config", "core.hooksPath", join(base, "hooks"));
		for (const name of ["a.txt", "read.md", "c.cfg", "b.nul", "sub/b.txt"])
			await writeFile(join(folder, name), "after\n");
		await writeFile(join(folder, "new.txt"), "new\n");
		await rm(ran, { recursive: true });
		await mkdir(ran);

		await asOwner(async (held, ctx) => {
			const root = folder;
			const seen = await held.overview({}, ctx);
			assert.equal(seen.kind === "folder" && seen.repository?.base, "main");
			for (const against of ["index", "head", "base"] as const) {
				const changes = await held.changes({ root, against, known: "" }, ctx);
				const files = changes.kind === "changes" ? changes.files.map(({ path }) => path) : [];
				for (const path of ["a.txt", "b.nul", "c.cfg", "read.md", "new.txt"]) {
					assert.ok(files.includes(path), `${against}: ${path} in ${JSON.stringify(changes)}`);
					const patch = await held.patch({ root, against, path, known: "" }, ctx);
					assert.ok(patch.kind === "patch" && /^\+(after|new)$/m.test(patch.text), `${against}: ${path}`);
				}
			}
			await held.list({ root, path: "" }, ctx);
			await held.list({ root, path: "sub" }, ctx);
			await held.file({ root, path: "sub/b.txt", known: "" }, ctx);
			await held.search({ root, query: "txt" }, ctx);
			// A partial clone fetches an object that is not there.
			const blob = git(folder, "rev-parse", "HEAD:gone.txt").trim();
			await rm(join(folder, ".git/objects", blob.slice(0, 2), blob.slice(2)), { force: true });
			await writeFile(join(folder, "gone.txt"), "after\n");
			for (const [key, value] of [
				["core.repositoryformatversion", "1"],
				["extensions.partialClone", "origin"],
				["remote.origin.promisor", "true"],
				["remote.origin.url", "ssh://host.invalid/x"],
			] as const)
				git(folder, "config", key, value);
			await sleep(2500, ctx);
			const broken = await held.changes({ root, against: "head", known: "" }, ctx);
			assert.equal(broken.kind === "not" && broken.why, "failed", "the object that is missing stays missing");
		});
		assert.deepEqual(await readdir(ran), []);

		// The same configuration does start them for plain Git: else this test would show nothing.
		const plain = ["diff", "--no-ext-diff"];
		const commands = [
			["status"],
			// From Git 2.98.0 on, the filter of `read.md` that fails ends the first one before it comes to the submodule.
			["status", "sub"],
			["diff", "a.txt"],
			[...plain, "b.nul"],
			[...plain, "read.md"],
			[...plain, "c.cfg"],
			[...plain, "gone.txt"],
		];
		for (const args of commands)
			try {
				git(folder, ...args);
			} catch {
				// What it says does not matter, only what it starts.
			}
		const started = await readdir(ran);
		for (const name of ["clean", "driver", "empty", "fsmonitor", "process", "ssh", "sub-fsmonitor", "textconv"])
			assert.ok(started.includes(name), `${name} in ${started.join(" ")}`);
	});
});

describe("a read of the changes", () => {
	it("leaves the Git folder as it was, and takes no lock", async () => {
		await writeFile(join(folder, "b.txt"), "one\n");
		git(folder, "add", ".");
		git(folder, "commit", "-qm", "second");
		await writeFile(join(folder, "b.txt"), "two\n");
		// A new time with the same content: plain Git writes its index again for it.
		await utimes(join(folder, "a.txt"), 1, 1);
		const inside = join(folder, ".git");
		const state = async () => ({
			index: await readFile(join(inside, "index"), "base64"),
			files: (await readdir(inside, { recursive: true })).sort(),
		});
		const before = await state();
		await asOwner(async (held, ctx) => {
			const root = folder;
			for (const against of ["index", "head"] as const) {
				const changes = await held.changes({ root, against, known: "" }, ctx);
				assert.deepEqual(changes.kind === "changes" && changes.files.map(({ path }) => path), ["b.txt"]);
				const patch = await held.patch({ root, against, path: "b.txt", known: "" }, ctx);
				assert.ok(patch.kind === "patch" && patch.text.includes("+two"));
			}
			await held.file({ root, path: "a.txt", known: "" }, ctx);
		});
		assert.deepEqual(await state(), before);
		git(folder, "diff");
		assert.notEqual(
			(await state()).index,
			before.index,
			"plain Git does write it: else this test would show nothing",
		);
	});
});

describe("a file that Git ignores only now", () => {
	it("has no content and no counts in a diff, also as the old name of a rename", async () => {
		const lines = Array.from({ length: 9 }, (_, line) => `line ${line}`).join("\n");
		await writeFile(join(folder, "settings.ini"), "password=PRIVATE\n");
		await writeFile(join(folder, "old.ini"), `password=PRIVATE\n${lines}\n`);
		git(folder, "add", ".");
		git(folder, "commit", "-qm", "second");
		git(folder, "branch", "topic");
		git(folder, "checkout", "-q", "topic");
		git(folder, "rm", "-q", "--cached", "settings.ini");
		git(folder, "mv", "old.ini", "renamed.txt");
		await writeFile(join(folder, ".gitignore"), "*.ini\n");
		const check = async (against: "head" | "base") =>
			asOwner(async (held, ctx) => {
				const root = folder;
				const changes = await held.changes({ root, against, known: "" }, ctx);
				const files = changes.kind === "changes" ? changes.files : [];
				for (const path of ["settings.ini", "renamed.txt"]) {
					const { hidden, additions, deletions } = files.find((file) => file.path === path) ?? {};
					assert.deepEqual(
						{ hidden, additions, deletions },
						{ hidden: "ignored", additions: 0, deletions: 0 },
						path,
					);
					const patch = await held.patch({ root, against, path, known: "" }, ctx);
					assert.deepEqual(patch, { kind: "hidden", why: "ignored" }, path);
				}
			});
		await check("head");
		git(folder, "add", ".");
		git(folder, "commit", "-qm", "third");
		await check("base");
	});
});

describe("a folder with many folders that became a link", () => {
	it("hides no other changed file, and shows an ignored one still not", async () => {
		const folders = Array.from({ length: 25 }, (_, index) => `p${index}`);
		for (const name of folders) {
			await mkdir(join(folder, "pkg", name), { recursive: true });
			await writeFile(join(folder, "pkg", name, "x.txt"), "OLD\nsame 1\nsame 2\nsame 3\n");
		}
		await writeFile(join(folder, "zeta.txt"), "one\n");
		await writeFile(join(folder, "zz.ini"), "password=PRIVATE\n");
		git(folder, "add", ".");
		git(folder, "commit", "-qm", "second");
		git(folder, "mv", "pkg", "real");
		await symlink("real", join(folder, "pkg"));
		git(folder, "rm", "-q", "--cached", "zz.ini");
		await writeFile(join(folder, ".gitignore"), "*.ini\n");
		await writeFile(join(folder, "real/p0/x.txt"), "NEW\nsame 1\nsame 2\nsame 3\n");
		await writeFile(join(folder, "zeta.txt"), "two\n");
		git(folder, "add", ".");
		await asOwner(async (held, ctx) => {
			const root = folder;
			const changes = await held.changes({ root, against: "head", known: "" }, ctx);
			const files = changes.kind === "changes" ? changes.files : [];
			const hidden = files.filter((file) => file.hidden !== null).map(({ path, hidden }) => [path, hidden]);
			assert.deepEqual(hidden, [["zz.ini", "ignored"]]);
			const patch = async (path: string) => held.patch({ root, against: "head", path, known: "" }, ctx);
			assert.deepEqual(await patch("zz.ini"), { kind: "hidden", why: "ignored" });
			const beside = await patch("zeta.txt");
			assert.ok(beside.kind === "patch" && beside.text.includes("+two"));
			// Git cannot say if it ignored the old path, so the moved file has none of its old content.
			const moved = await patch("real/p0/x.txt");
			assert.ok(moved.kind === "patch" && moved.text.includes("+NEW") && !moved.text.includes("OLD"));
			assert.equal(files.find(({ path }) => path === "real/p0/x.txt")?.additions, 4);
			// Git takes the path of the link for the files of the old folder too.
			const link = await patch("pkg");
			assert.ok(link.kind === "patch" && link.text.includes("+real") && !link.text.includes("OLD"));
		});
	});
});
