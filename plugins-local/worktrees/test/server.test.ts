// The server side on a real server, with repositories that each test makes in a folder of its own and a stand-in for
// hc's core: who may use it, what a removal refuses, and which names never reach Git or the file system.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { cp, mkdir, mkdtemp, readdir, readFile, realpath, rename, rm, symlink, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, isChordError, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { ids, owner, person, type TestServer, testServer } from "@earendil-works/pi-roam/v1/testing";
import { type AddOrder, type Removal, Worktrees } from "../own.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let base: string;
let core: Server;
let server: TestServer;
let boss: PiRoamPrincipal;
/** What the stand-in core lists: the folders of its live terminals. */
let terminals: string[] = [];
let main: string;
let count = 0;
const { HOME, HC_SOCKET, PI_ROAM_FAMILY } = process.env;
const variables = { HOME, HC_SOCKET, PI_ROAM_FAMILY };

before(async () => {
	base = await realpath(await mkdtemp(join(tmpdir(), "worktrees-")));
	// The default directory is below the home folder, and the plugin finds the core here: never the real ones.
	process.env.HOME = join(base, "home");
	process.env.HC_SOCKET = join(base, "core.sock");
	await mkdir(process.env.HOME);
	core = createServer((socket) =>
		socket.on("data", () => {
			const listed = terminals.map((cwd, at) => ({ address: `t${at + 1}`, state: "live", title: "Work", cwd }));
			socket.write(`${JSON.stringify({ jsonrpc: "2.0", id: 1, result: { terminals: listed } })}\n`);
		}),
	);
	await new Promise<void>((resolve) => core.listen(process.env.HC_SOCKET, resolve));
	// A server refuses a plugin with others inside, as in this folder's `node_modules`.
	const plugin = join(base, "worktrees");
	await cp(ROOT, plugin, { recursive: true, filter: (from) => !/\/(?:node_modules|test)$/.test(from) });
	server = await testServer({ plugins: [plugin] }, context);
	boss = await owner(server, context);
});

after(async () => {
	await server?.close(context);
	core?.close();
	await rm(base, { recursive: true, force: true });
	for (const [name, value] of Object.entries(variables)) {
		if (value === undefined) delete process.env[name];
		else process.env[name] = value;
	}
});

beforeEach(async () => {
	terminals = [];
	main = join(base, `repo${++count}`);
	await mkdir(main);
	git(main, "init", "-q", "-b", "main");
	await writeFile(join(main, "a.txt"), "a\n");
	await writeFile(join(main, ".gitignore"), "*.log\n");
	git(main, "add", ".");
	git(main, "commit", "-qm", "first");
});

function git(cwd: string, ...args: string[]): string {
	const who = ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "core.hooksPath=/dev/null"];
	return execFileSync("git", [...who, ...args], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

type RootContext = Parameters<Parameters<typeof server.host.root>[0]>[0];
const held = (ctx: RootContext) => ctx.get(Worktrees, {});

/** Runs `work` with the plugin's object as `principal` gets it. */
const as = <T>(
	principal: PiRoamPrincipal,
	work: (worktrees: Awaited<ReturnType<typeof held>>, ctx: RootContext) => Promise<T>,
) => server.host.root(async (ctx) => work(await held(ctx), ctx), context, { principal });

const freshId = () => `${++count}`.padStart(32, "0");

/** A linked worktree beside the repository, on a branch of its own. */
function linked(name = "topic"): string {
	const path = `${main}-${name}`;
	git(main, "worktree", "add", "-q", "-b", name, path);
	return path;
}

/** The owner's question about the end of `path`. */
async function asked(path: string): Promise<Removal> {
	const removal = await as(boss, (worktrees, ctx) => worktrees.removal({ main, path }, ctx));
	assert.ok(removal.kind === "removal", JSON.stringify(removal));
	return removal;
}

const removeWith = ({ path, stamp }: Removal) =>
	as(boss, (worktrees, ctx) => worktrees.remove({ id: freshId(), main, path, stamp }, ctx));

/** An order for a new branch at the head, in the folder that the page would show. */
const orderOf = (branch: string, folder = branch): AddOrder => ({
	id: freshId(),
	main,
	path: join(base, "home/.herdr/worktrees", main.slice(base.length + 1), folder),
	branch,
	from: { kind: "new", start: "HEAD", commit: git(main, "rev-parse", "HEAD").trim() },
});

describe("who may see and change worktrees", () => {
	it("is an owner, and not another person or a session's agent", async () => {
		const path = linked();
		const { stamp } = await asked(path);
		const others: PiRoamPrincipal[] = [
			await person(server, { name: "Leo" }, context),
			{ kind: "worker", session: ids.session("s1") },
		];
		const forbidden = (error: unknown) => isChordError(error) && error.code === "forbidden";
		for (const principal of others) {
			await assert.rejects(
				as(principal, (worktrees, ctx) => worktrees.project({ folder: main }, ctx)),
				forbidden,
			);
			await assert.rejects(
				as(principal, (worktrees, ctx) => worktrees.add(orderOf("theirs"), ctx)),
				forbidden,
			);
			await assert.rejects(
				as(principal, (worktrees, ctx) => worktrees.remove({ id: freshId(), main, path, stamp }, ctx)),
				forbidden,
			);
		}
		assert.ok(existsSync(path));
		assert.equal(git(main, "branch", "--list", "theirs"), "");

		// The same orders of the owner count, and a second one with the same id does nothing.
		const order = orderOf("mine");
		// A hook of the repository runs as one of the Pi's family, so that a `pi-roam` in it acts on that family.
		const seen = join(base, "family");
		await writeFile(join(main, ".git/hooks/post-checkout"), `#!/bin/sh\nprintf %s "$PI_ROAM_FAMILY" >'${seen}'\n`, {
			mode: 0o755,
		});
		process.env.PI_ROAM_FAMILY = "core";
		const added = await as(boss, (worktrees, ctx) => worktrees.add(order, ctx));
		assert.deepEqual(added, { kind: "added", path: order.path, warning: "" });
		assert.equal(await readFile(seen, "utf8"), "core");
		assert.deepEqual(await as(boss, (worktrees, ctx) => worktrees.add(order, ctx)), added);
		assert.deepEqual(await removeWith(await asked(path)), { kind: "removed", isLeft: false, warning: "" });
		assert.ok(!existsSync(path));
		assert.notEqual(git(main, "branch", "--list", "topic"), "", "the branch stays");
	});
});

describe("a removal", () => {
	/** That neither the page's question nor an order removes `path`, for the reason `why`. */
	const refuses = async (path: string, why: string) => {
		const question = await asked(path);
		assert.ok(
			question.blockers.some((blocker) => blocker.why === why),
			`${why} in ${JSON.stringify(question.blockers)}`,
		);
		const ended = await removeWith(question);
		assert.equal(ended.kind, "again", why);
		assert.ok(existsSync(path), why);
		return question;
	};

	it("is refused with changed or new files, and names them", async () => {
		const path = linked();
		await writeFile(join(path, "a.txt"), "b\n");
		await writeFile(join(path, "new.txt"), "new\n");
		assert.deepEqual((await refuses(path, "changed")).files.toSorted(), ["a.txt", "new.txt"]);
	});

	it("is refused for work that Git would take away without a word", async () => {
		const hidden = linked("hidden");
		git(hidden, "update-index", "--assume-unchanged", "a.txt");
		await writeFile(join(hidden, "a.txt"), "b\n");
		await refuses(hidden, "unwatched");

		const loose = linked("loose");
		git(loose, "checkout", "-q", "--detach");
		git(loose, "commit", "-q", "--allow-empty", "-m", "on no branch");
		await refuses(loose, "loose");

		const outer = linked("outer");
		git(main, "worktree", "add", "-q", "-b", "inner", join(outer, "inner.log"));
		await refuses(outer, "holds");
	});

	it("is refused for a repository of its own in a folder with tracked files", async () => {
		await mkdir(join(main, "lib"));
		await writeFile(join(main, "lib/x.txt"), "x\n");
		git(main, "add", ".");
		git(main, "commit", "-qm", "lib");
		const path = linked();
		const lib = join(path, "lib");
		git(lib, "init", "-q");
		git(lib, "add", ".");
		git(lib, "commit", "-qm", "only here");
		const { blockers, files } = await refuses(path, "unlisted");
		assert.deepEqual([blockers, files], [[{ why: "unlisted", detail: "lib/.git" }], []]);
	});

	it("is refused for new files in the folder of a submodule that is not checked out", async () => {
		const head = git(main, "rev-parse", "HEAD").trim();
		git(main, "update-index", "--add", "--cacheinfo", `160000,${head},sm`);
		git(main, "commit", "-qm", "submodule");
		const path = linked();
		assert.deepEqual((await asked(path)).blockers, [], "its empty folder is no reason");
		await writeFile(join(path, "sm/new.txt"), "new\n");
		const { blockers, files } = await refuses(path, "unlisted");
		assert.deepEqual([blockers, files], [[{ why: "unlisted", detail: "sm/new.txt" }], []]);
	});

	it("is refused for the main checkout and a locked one", async () => {
		await refuses(main, "main");
		const path = linked();
		git(main, "worktree", "lock", path);
		await refuses(path, "locked");
	});

	it("is refused while a terminal or a session works there", async () => {
		const path = linked();
		await mkdir(join(path, "src"));
		terminals = [join(path, "src")];
		const { users } = await refuses(path, "used");
		assert.deepEqual(users, [{ kind: "terminal", address: "t1", name: "Work" }]);
		terminals = [];

		const started = await as(boss, (worktrees, ctx) => worktrees.startSession({ id: freshId(), main, path }, ctx));
		assert.equal(started.kind, "started", JSON.stringify(started));
		const question = await refuses(path, "used");
		assert.deepEqual(question.users, [{ ...started, kind: "session", name: "topic" }]);
	});

	it("is refused while a terminal works in a folder that was moved, with a link in its place", async () => {
		const path = linked();
		const moved = `${path}-moved`;
		await rename(path, moved);
		await symlink(moved, path);
		await writeFile(join(moved, "secret.log"), "secret\n");
		terminals = [moved];
		assert.deepEqual((await refuses(path, "used")).ignored, ["secret.log"]);
		assert.ok(existsSync(join(moved, "secret.log")));

		// With nobody there Git empties the folder, but it cannot delete the link: that is no whole removal.
		terminals = [];
		const ended = await removeWith(await asked(path));
		assert.ok(ended.kind === "removed" && ended.isLeft && ended.warning !== "", JSON.stringify(ended));
	});

	it("is refused when the worktree changed after the page showed it", async () => {
		const changes: readonly (readonly [name: string, change: (path: string) => unknown])[] = [
			["commit", (path) => git(path, "commit", "-q", "--allow-empty", "-m", "second")],
			["branch", (path) => git(path, "checkout", "-q", "-b", "other")],
			["file", (path) => writeFile(join(path, "new.txt"), "new\n")],
			["ignored", (path) => writeFile(join(path, "new.log"), "new\n")],
			["lock", (path) => git(main, "worktree", "lock", path)],
		];
		for (const [name, change] of changes) {
			const path = linked(name);
			const question = await asked(path);
			assert.deepEqual(question.blockers, [], name);
			await change(path);
			const ended = await removeWith(question);
			assert.ok(ended.kind === "again" && ended.now.stamp !== question.stamp, name);
			assert.ok(existsSync(path), name);
		}
	});
});

describe("a new worktree", () => {
	/** That `order` does nothing, for the reason `why`. */
	const refuses = async (order: AddOrder, why: string) => {
		const branches = git(main, "for-each-ref");
		const ended = await as(boss, (worktrees, ctx) => worktrees.add(order, ctx));
		assert.equal(ended.kind === "refused" && ended.why, why, `${order.branch}: ${JSON.stringify(ended)}`);
		assert.equal(git(main, "for-each-ref"), branches, order.branch);
		assert.equal(git(main, "worktree", "list").trim().split("\n").length, 1, order.branch);
	};

	it("is refused for a name that Git can read as an option or as something else", async () => {
		git(main, "checkout", "-q", "-b", "other");
		git(main, "checkout", "-q", "main");
		const names = [
			"--force",
			"-b",
			"-",
			"@",
			"@{-1}",
			"HEAD",
			"a..b",
			"a b",
			"a\nb",
			"../../out",
			".hidden",
			"x.lock",
		];
		for (const name of names) await refuses(orderOf(name, "x"), "name");
	});

	it("is refused outside of the directory", async () => {
		await refuses({ ...orderOf("a"), path: join(base, "elsewhere") }, "place-changed");
		await refuses(orderOf("a", "../../../../out"), "place-changed");

		// A link in the place of the project's folder leads out of the directory.
		const directory = join(base, "home/.herdr/worktrees");
		const outside = await mkdtemp(join(base, "outside-"));
		await mkdir(directory, { recursive: true });
		await symlink(outside, join(directory, main.slice(base.length + 1)));
		await refuses(orderOf("a"), "outside");
		assert.deepEqual(await readdir(outside), []);
	});
});
