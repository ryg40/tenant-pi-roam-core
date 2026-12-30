// The two editions (docs/branches.md, "Editions"), with the real scripts in a small repository with bare remotes.
// The scanner is a stand-in that finds nothing: these tests are about which tree and which ref goes where.

import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { cp, mkdir, mkdtemp, readdir, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { devNull, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";

const top = fileURLToPath(new URL("..", import.meta.url));
const COPIED = [
	".gitleaks.toml",
	"apps/roam/src/terminal-text.ts",
	"scripts/edition-check.mjs",
	"scripts/edition-release.sh",
	"scripts/edition-remote.sh",
	"scripts/fork-build.sh",
	"scripts/hc-install.sh",
	"scripts/git-hooks",
	"scripts/host-values.deny",
	"scripts/host-values.regex",
	"scripts/install-hooks.sh",
	"scripts/promote.sh",
	"scripts/scan.sh",
	"scripts/setup-remotes.sh",
	"scripts/upstream-base",
	"scripts/upstream-daemons.sh",
	"scripts/core-ci.sh",
];
const TABLE = [
	"## Local plugins",
	"",
	"| Plugin | Edition | What it does |",
	"| --- | --- | --- |",
	"| `keep` | core | Stays |",
	"| `inside` | core | Stays, as a built-in plugin |",
	"| `home` | full | Leaves |",
	"",
].join("\n");

const README = [
	"# Plugins",
	"",
	"Plugins marked † are only in the full edition.",
	"",
	"| Plugin | In place of |",
	"| --- | --- |",
	"| `keep` | a window |",
	"| `home` † | nothing |",
	"",
	"| File | Needed |",
	"| --- | --- |",
	"| `tenant.home.json` † | yes |",
	"| `tenant.keep.json` | no |",
	"",
].join("\n");
const CORE_README = README.replace(/Plugins marked.*\n\n/, "").replace(/.*home.*\n/g, "");
/** The core gets the list only up to this line. */
const FULL_ONLY = "# Only in the list of the full edition.";

/** A repository on a topic branch, whose `local-dev` holds a kept plugin and one that the core list names. */
async function repository(t) {
	// The real path, as the scripts print it: the temporary folder of macOS is below the link /var.
	const root = await realpath(await mkdtemp(join(tmpdir(), "editions-test-")));
	t.after(() => rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
	const work = join(root, "work");
	const scanner = join(root, "betterleaks");
	// scan.sh stops when its scanner starts no `git diff` or `git log`, so the stand-in starts them as the real one does.
	const standIn = `#!/bin/sh
[ "$1" != version ] || echo 1.9.0
[ "$1" = git ] || exit 0
for folder; do :; done
case " $* " in
*" --pre-commit --staged "*) git -C "$folder" diff --cached ;;
*) git -C "$folder" log ;;
esac >/dev/null
exit 0
`;
	await writeFile(scanner, standIn, { mode: 0o755 });
	const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")));
	Object.assign(env, {
		BETTERLEAKS_BIN: scanner,
		GIT_CONFIG_GLOBAL: devNull,
		GIT_CONFIG_SYSTEM: devNull,
		...Object.fromEntries(
			["AUTHOR", "COMMITTER"].flatMap((who) => [
				[`GIT_${who}_NAME`, "Test"],
				[`GIT_${who}_EMAIL`, "test@example.invalid"],
			]),
		),
	});
	const run = (program, args, more = {}, cwd = work) =>
		new Promise((resolve) => {
			execFile(program, args, { cwd, env: { ...env, ...more } }, (error, stdout, stderr) =>
				resolve({ status: error === null ? 0 : error.code, out: stdout + stderr }),
			);
		});
	const git = async (...args) => {
		const { status, out } = await run("git", args);
		assert.equal(status, 0, out);
		return out.trim();
	};
	const write = async (files) => {
		for (const [path, text] of Object.entries(files)) {
			await mkdir(dirname(join(work, path)), { recursive: true });
			await writeFile(join(work, path), text);
		}
	};
	/** Commits `files` on `local-dev`. */
	const commit = async (files) => {
		await git("switch", "-q", "local-dev");
		await write(files);
		await git("add", "-A");
		await git("commit", "-q", "-m", "change");
		await git("switch", "-q", "-C", "topic/x");
	};
	for (const path of COPIED) await cp(join(top, path), join(work, path), { recursive: true });
	await git("init", "-q", "-b", "local-dev");
	await write({
		".gitignore": ".local/\npackages/env/bin/\n",
		".local/host-values.deny": "some-host\n",
		"docs/branches.md": TABLE,
		"docs/review.md": "A review of the full edition.\n",
		"plugins-local/README.md": README,
		"plugins-local/keep/plugin.json": '{ "name": "tenant.keep" }',
		"plugins-local/keep/server.ts": 'export { a } from "./own.ts";\n',
		"plugins-local/keep/own.ts": "export const a = 1;\n",
		"plugins-local/inside/plugin.json": '{ "name": "tenant.inside", "version": "0.1.0", "title": "Inside" }',
		"plugins-local/inside/server.ts": "export const c = 1;\n",
		"plugins-local/inside/package.json": "{}\n",
		"plugins-local/inside/test/server.test.ts": "\n",
		"apps/roam/plugins/package.json": "{}\n",
		"plugins-local/home/plugin.json": '{ "name": "tenant.home" }',
		"plugins-local/home/own.ts": "export const b = 1;\n",
		"scripts/editions/local-only.txt": "# the list\napps/roam-android/\n",
		"scripts/editions/core.txt": `# the list\n${FULL_ONLY}\nplugins-local/home/\ndocs/review.md\n`,
		"scripts/editions/core-allow.txt": "# none\n",
		"scripts/editions/core-names.txt": "# none\n",
		"scripts/editions/core-in.txt": "# the list\nplugins-local/inside/\n",
		"scripts/editions/core-off.txt": "# the list\nplugins/quiet/\n",
		"plugins/quiet/plugin.json": '{\n\t"name": "quiet",\n\t"title": "Quiet"\n}\n',
		"scripts/editions/core-words.txt": "# none\n",
	});
	await git("add", "-A");
	await git("commit", "-q", "-m", "first");
	await git("switch", "-q", "-c", "topic/x");
	for (const name of ["full", "core"]) await git("init", "-q", "--bare", join(root, `${name}.git`));
	assert.equal((await run("sh", ["scripts/install-hooks.sh"])).status, 0);
	const remotes = await run("sh", ["scripts/setup-remotes.sh"], {
		SHARED_URL: join(root, "full.git"),
		SHARED_CORE_URL: join(root, "core.git"),
	});
	assert.equal(remotes.status, 0, remotes.out);
	const promote = (...args) => run("sh", ["scripts/promote.sh", ...args]);
	return {
		root,
		git,
		run,
		commit,
		promote,
		/** Runs promote.sh, which must end with `status`. Another end shows its output. */
		promoteEnds: async (status, ...args) => {
			const ended = await promote(...args);
			assert.equal(ended.status, status, ended.out);
		},
		push: (...args) => run("git", ["push", ...args]),
		/** The refs of a bare remote, by short name. */
		remoteRefs: async (name) =>
			(await git("ls-remote", join(root, `${name}.git`)))
				.split("\n")
				.flatMap((line) => /\trefs\/(?:heads|tags)\/(.*(?<!\^\{\}))$/.exec(line)?.[1] ?? []),
	};
}

/** The pages with the steps for the core, which Pi for the terminal has beside its README. */
const CORE_PAGES = ["enterprise", "first-start", "licenses", "plugins", "project-chats", "remove", "update"].map(
	(name) => `${name}.md`,
);

// Each test has a repository of its own, and most of its time is a wait for Git.
describe("editions", { concurrency: 4 }, () => {
	test("a core run writes and pushes only the core, without a listed path", async (t) => {
		const { git, promote, remoteRefs } = await repository(t);
		// Only their count: the kilobytes beside it are of the file system, and on some file systems they change later by themselves.
		const countObjects = async () => (await git("count-objects")).split(",")[0];
		const objects = await countObjects();
		const dry = await promote("--edition", "core");
		assert.equal(dry.status, 0, dry.out);
		assert.equal(await countObjects(), objects, "a dry run writes no object");

		const made = await promote("--edition", "core", "--version", "1.0.0", "--push", "shared-core");
		assert.equal(made.status, 0, made.out);
		assert.deepEqual((await git("tag")).split("\n"), ["core-v1.0.0"]);
		assert.equal(await git("branch", "--list", "portable"), "");
		assert.deepEqual(await remoteRefs("core"), ["portable-core", "core-v1.0.0"]);
		assert.deepEqual(await remoteRefs("full"), []);

		const files = (await git("ls-tree", "-r", "--name-only", "portable-core")).split("\n");
		assert.ok(files.includes("plugins-local/keep/server.ts"));
		assert.equal(await git("show", "portable-core:docs/branches.md"), TABLE.replace(/.*`home`.*\n/, "").trim());
		assert.equal(await git("show", "portable-core:plugins-local/README.md"), CORE_README.trim());
		const list = await git("show", "portable-core:scripts/editions/core.txt");
		for (const path of ["plugins-local/home/", "docs/review.md"]) {
			assert.ok(!files.some((file) => file.startsWith(path)));
			assert.ok(!list.includes(path), list);
		}
	});

	test("a core release builds as the core from its one commit, and not as the full edition", async (t) => {
		const { git, promoteEnds, root, run } = await repository(t);
		await promoteEnds(0, "--edition", "core", "--version", "1.0.0");
		const release = join(root, "release");
		await git("clone", "-q", "--single-branch", "--branch", "portable-core", join(root, "work"), release);
		const base = await git("-C", release, "rev-parse", "HEAD");
		assert.equal(await git("-C", release, "rev-list", "--count", "HEAD"), "1");

		// Stand-ins for the network and the build. The release commit counts as the upstream one, with one daemon.
		const served = join(root, "served/pi-roam/stable/files");
		const daemon = async (text) => {
			const folder = await mkdtemp(join(root, "daemon-"));
			await mkdir(join(folder, "pi-env-linux-x64"));
			await writeFile(join(folder, "pi-env-linux-x64/pi-env"), text, { mode: 0o755 });
			await mkdir(served, { recursive: true });
			execFileSync("tar", ["-czf", join(served, "d.tar.gz"), "-C", folder, "pi-env-linux-x64"]);
			return createHash("sha256")
				.update(await readFile(join(served, "d.tar.gz")))
				.digest("hex");
		};
		const hash = await daemon("of upstream");
		await writeFile(
			join(release, "scripts/upstream-build"),
			`commit ${base}\npi-env 1\ndaemon linux-x64 d.tar.gz ${hash}\n`,
		);
		// It takes minutes and the network, so a stand-in gives the program.
		await writeFile(join(release, "scripts/hc-build.sh"), 'mkdir "$1"\nprintf hc >"$1/hc-linux-x64"\n');
		await mkdir(join(release, "programs"));
		await writeFile(join(release, "programs/hc.source"), "version 1.2\ncommit abc\n");
		// What the build takes for Pi in the terminal.
		for (const path of [
			...["package.json", "CHANGELOG.md", "docs/a", "examples/a", "dist/bundle/a", "dist/core/export-html/template.html"],
			...["dist/core/export-html/vendor/a", "dist/modes/interactive/theme/a.json", "dist/modes/interactive/assets/a"],
			...["README.md", "LICENSE", "scripts/terminal-pi.sh"].map((name) => `../../${name}`),
			...CORE_PAGES.map((name) => `../../docs/${name}`),
			...["jiti", "quickjs-wasi", "@silvia-odwyer/photon-node"].map((name) => `../../node_modules/${name}/a`),
		]) {
			const file = join(release, "packages/coding-agent", path);
			await mkdir(dirname(file), { recursive: true });
			await writeFile(file, "");
		}
		await git("-C", release, "add", "-A");
		await git("-C", release, "commit", "-q", "-m", "the upstream build");
		const head = await git("-C", release, "rev-parse", "HEAD");
		const bin = join(root, "bin");
		await mkdir(bin);
		const tools = {
			node: `[ "$1" = -e ] || exec '${process.execPath}' "$@"`,
			curl: 'while [ "$1" != -o ]; do url=$1; shift; done\ncp "${url#file://}" "$2"',
			npm: `case $2 in pieces:roam:local | release:roam:local) cp packages/env/bin/pi-env-linux-x64/pi-env '${join(root, "used")}' ;; esac\n[ "$2" = pieces:roam:local ] || exit 0\nrm -rf '${join(root, "shipped")}'\ncp -R apps/roam/plugins '${join(root, "shipped")}'\nmkdir -p "$5"\nprintf '{\\n\\t"sha": "%s",\\n\\t"build": "100"\\n}\\n' "$(git rev-parse HEAD)" >"$5/manifest.json"\nwhile [ $# -gt 1 ]; do [ "$1" != --add ] || cp -R "$2" '${join(root, "added")}'; shift; done`,
			unzip: "",
			ar: "",
			"c++": "",
		};
		for (const [name, text] of Object.entries(tools))
			await writeFile(join(bin, name), `#!/bin/sh\n${text}\n`, { mode: 0o755 });
		await mkdir(join(release, "packages/env"), { recursive: true });
		const cache = join(root, "cache");
		const env = {
			PATH: `${bin}:${process.env.PATH}`,
			XDG_CACHE_HOME: cache,
			PI_INSTALLER_DL_BASE: `file://${join(root, "served")}`,
		};
		const build = (...args) => run("sh", ["scripts/fork-build.sh", ...args], env, release);

		const full = await build("--edition", "full");
		assert.equal(full.status, 1, full.out);
		assert.match(full.out, /is a core release/);

		const made = await build();
		assert.equal(made.status, 0, made.out);
		const list = await readFile(join(cache, "tenant-pi-roam/channel-core/plugins/list"), "utf8");
		const values = (name) =>
			list.split("\n").flatMap((line) => (line.startsWith(`${name} `) ? [line.slice(name.length + 1)] : []));
		assert.deepEqual(values("edition"), ["core"]);
		assert.deepEqual(values("source"), [head]);
		assert.deepEqual(values("plugin"), ["keep"]);
		assert.deepEqual(values("built-in"), ["inside"]);
		// Pi Roam is packed with the plugin among its own ones, and the checkout is as it was before.
		const shipped = join(root, "shipped/tenant-inside");
		const manifest = JSON.parse(await readFile(join(shipped, "plugin.json"), "utf8"));
		assert.equal(manifest.name, "tenant.inside");
		assert.equal(manifest.version, undefined);
		assert.ok(existsSync(join(root, "added/pi")), "the packer gets Pi for the terminal");
		assert.deepEqual((await readdir(join(root, "added/docs"))).sort(), ["a", ...CORE_PAGES].sort());
		assert.equal(await git("-C", release, "status", "--porcelain"), "");
		assert.deepEqual(values("build"), ["1000"], "a core build has a number of its own");
		assert.deepEqual(values("hc"), ["1.2 abc"]);
		assert.deepEqual(values("hc-program"), [`linux-x64 ${createHash("sha256").update("hc").digest("hex")}`]);
		assert.equal(await readFile(join(cache, "tenant-pi-roam/channel-core/hc/hc-linux-x64"), "utf8"), "hc");

		// A folder of a person among the plugins, which Git ignores and no list names.
		await writeFile(join(release, ".git/info/exclude"), "/apps/roam/plugins/tenant-*/\n");
		const mine = join(release, "apps/roam/plugins/tenant-mine");
		await mkdir(mine);
		await writeFile(join(mine, "mine"), "mine");
		const refused = await build();
		assert.notEqual(refused.status, 0, refused.out);
		assert.ok(refused.out.includes(mine), refused.out);
		assert.equal(await readFile(join(mine, "mine"), "utf8"), "mine");
		await rm(mine, { recursive: true });

		// Other programs in the ignored folder, with the mark that an older version of the script left there.
		const change = async () => {
			await mkdir(join(release, "packages/env/bin/pi-env-linux-x64"), { recursive: true });
			await writeFile(join(release, "packages/env/bin/pi-env-linux-x64/pi-env"), "changed");
			await writeFile(join(release, "packages/env/bin/.fork-build"), "1\n");
			await writeFile(join(root, "used"), "");
		};
		const used = () => readFile(join(root, "used"), "utf8");
		assert.equal(await used(), "of upstream");
		await change();
		const inChannel = join(cache, "tenant-pi-roam/channel-core/hc");
		await writeFile(join(inChannel, "hc-backup"), "mine");
		await writeFile(join(inChannel, "hc-linux-x64"), "an older one");
		const again = await build();
		assert.equal(again.status, 0, again.out);
		assert.equal(await readFile(join(inChannel, "hc-backup"), "utf8"), "mine", "a file of a person stays");
		assert.equal(await readFile(join(inChannel, "hc-linux-x64"), "utf8"), "hc");
		assert.equal(await used(), "of upstream", "a build takes no changed daemon");
		await change();
		const ci = await run("sh", ["scripts/core-ci.sh", "release", join(root, "out")], env, release);
		assert.equal(ci.status, 0, ci.out);
		assert.equal(await used(), "of upstream", "the checks take the daemons by the same hashes");
		await daemon("changed on the server");
		await change();
		for (const refused of [
			await build(),
			await run("sh", ["scripts/core-ci.sh", "release", join(root, "out")], env, release),
		]) {
			assert.equal(refused.status, 1, refused.out);
			assert.match(refused.out, /d\.tar\.gz has not the hash/);
			assert.equal(await used(), "", "nothing was built");
		}

		// A build of the full edition, which has no file scripts/editions/edition, changes no file in hc/.
		await writeFile(
			join(release, "scripts/upstream-build"),
			`commit ${base}\npi-env 1\ndaemon linux-x64 d.tar.gz ${await daemon("of upstream")}\n`,
		);
		await git("-C", release, "rm", "-q", "scripts/editions/edition");
		await git("-C", release, "commit", "-q", "-a", "-m", "the full edition");
		const channel = join(root, "channel");
		await mkdir(join(channel, "hc"), { recursive: true });
		for (const name of ["LICENSE", "hc-backup"]) await writeFile(join(channel, "hc", name), "mine");
		const whole = await build("--edition", "full", channel);
		assert.equal(whole.status, 0, whole.out);
		for (const name of ["LICENSE", "hc-backup"])
			assert.equal(await readFile(join(channel, "hc", name), "utf8"), "mine");
	});

	test("a full run writes and pushes only portable, with the tree of local-dev", async (t) => {
		const { git, promote, remoteRefs } = await repository(t);
		const made = await promote("--version", "1.0.0", "--push", "shared");
		assert.equal(made.status, 0, made.out);
		assert.equal(await git("rev-parse", "portable^{tree}"), await git("rev-parse", "local-dev^{tree}"));
		assert.equal(await git("branch", "--list", "portable-core"), "");
		assert.deepEqual(await remoteRefs("full"), ["portable", "portable-v1.0.0"]);
		assert.deepEqual(await remoteRefs("core"), []);
	});

	test("apps/roam-android/ stays out of both editions and is refused in snapshot trees and history", async (t) => {
		const { commit, git, promote, push, remoteRefs, root } = await repository(t);
		await commit({ "apps/roam-android/app.txt": "android source\n", "apps/roam-android-x/keep.txt": "sibling\n" });

		// Development pushes with the app to origin stay allowed.
		await git("init", "-q", "--bare", join(root, "origin.git"));
		await git("remote", "add", "origin", join(root, "origin.git"));
		const toOrigin = await push("origin", "local-dev", "topic/x");
		assert.equal(toOrigin.status, 0, toOrigin.out);

		const countObjects = async () => (await git("count-objects")).split(",")[0];
		const objects = await countObjects();
		const dry = await promote();
		assert.equal(dry.status, 0, dry.out);
		assert.equal(await countObjects(), objects, "a full dry run writes no object");

		const coreTree = join(root, "core-tree");
		for (const args of [
			["--version", "1.0.0"],
			["--edition", "core", "--version", "1.0.0"],
			["--edition", "core", "--tree", coreTree],
		]) {
			const made = await promote(...args);
			assert.equal(made.status, 0, made.out);
		}
		for (const ref of ["portable", "portable-core"]) {
			const files = (await git("ls-tree", "-r", "--name-only", ref)).split("\n");
			assert.ok(
				!files.some((file) => file === "apps/roam-android" || file.startsWith("apps/roam-android/")),
				`${ref} holds apps/roam-android`,
			);
			assert.ok(files.includes("apps/roam-android-x/keep.txt"), `${ref} lost sibling`);
		}
		assert.equal(existsSync(join(coreTree, "apps/roam-android")), false);
		assert.equal(existsSync(join(coreTree, "apps/roam-android-x/keep.txt")), true);

		// If local-only.txt drops apps/roam-android/, promote refuses the finished tree for both editions.
		await commit({ "scripts/editions/local-only.txt": "# empty\n" });
		for (const args of [
			["--version", "1.0.1"],
			["--edition", "core", "--version", "1.0.1"],
		]) {
			const refused = await promote(...args);
			assert.equal(refused.status, 1, refused.out);
			assert.match(refused.out, /apps\/roam-android/);
		}
		assert.equal(await git("tag", "--list", "portable-v1.0.1"), "");
		assert.equal(await git("tag", "--list", "core-v1.0.1"), "");

		// A clean tip over a parent holding apps/roam-android/ cannot be promoted or pushed.
		await commit({ "scripts/editions/local-only.txt": "apps/roam-android/\n" });
		const cleanTree = await git("rev-parse", "portable^{tree}");
		const leaked = await git("commit-tree", "-p", "portable", "-m", "Promote local-dev", "local-dev^{tree}");
		await git("update-ref", "refs/heads/portable", leaked);
		const overLeaked = await promote("--version", "1.0.1", "--push", "shared");
		assert.equal(overLeaked.status, 1, overLeaked.out);
		assert.match(overLeaked.out, /apps\/roam-android/);

		const cleanTip = await git("commit-tree", "-p", leaked, "-m", "Promote local-dev", cleanTree);
		await git("update-ref", "refs/heads/portable", cleanTip);
		await git("tag", "-a", "-m", "Portable release 1.0.1", "portable-v1.0.1", cleanTip);
		for (const res of [
			await promote("--tag", "portable-v1.0.1", "--push", "shared"),
			await push("shared", "portable", "portable-v1.0.1"),
		]) {
			assert.notEqual(res.status, 0, res.out);
			assert.match(res.out, /apps\/roam-android/);
		}
		assert.deepEqual(await remoteRefs("full"), []);

		// Setting a release branch back to an older commit holding apps/roam-android/ (empty range) is refused.
		const fullRemote = join(root, "full.git");
		await git("--git-dir", fullRemote, "fetch", "-q", join(root, "work"), "refs/heads/portable:refs/heads/portable");
		await git("update-ref", "refs/heads/portable", leaked);
		const rewind = await push("shared", "--force", "portable");
		assert.notEqual(rewind.status, 0, rewind.out);
		assert.match(rewind.out, /apps\/roam-android/);
		assert.equal(await git("--git-dir", fullRemote, "rev-parse", "refs/heads/portable"), cleanTip);

		// A clean old core tag without local-only.txt stays allowed.
		await git("read-tree", "portable-core");
		await git("update-index", "--force-remove", "scripts/editions/local-only.txt");
		const oldCore = await git("commit-tree", "-m", "Edition: core", await git("write-tree"));
		await git("read-tree", "HEAD");
		await git("tag", "-a", "-m", "Portable release 0.9.0", "core-v0.9.0", oldCore);
		const oldPush = await push("shared-core", "core-v0.9.0");
		assert.equal(oldPush.status, 0, oldPush.out);
	});

	test("the scan of the tree needs no reader that waits for its writer, and stops when tar fails", async (t) => {
		const { root, run } = await repository(t);
		// This tar ends its archive with 1 MB of zeros, more than a pipe holds, and unpacks without a read of them.
		const standIn = `#!/bin/sh
PATH=\${PATH#*:}
here=\${0%/*}
case "$TAR_FAILS: $* " in
write:*" -cf "*) echo part; echo "tar: Write error" >&2; exit 1 ;;
read:*" -xf "*) echo "tar: Read error" >&2; exit 1 ;;
*" -cf "*) tar "$@" >"$here/archive" && cat "$here/archive" && head -c 1048576 /dev/zero ;;
*)
	dd bs=512 count=1 2>/dev/null >"$here/part" &&
	head -c $(($(wc -c <"$here/archive") - 512)) >>"$here/part" && tar "$@" <"$here/part" ;;
esac
`;
		await mkdir(join(root, "bin"));
		await writeFile(join(root, "bin/tar"), standIn, { mode: 0o755 });
		const scan = (fails) =>
			run("sh", ["scripts/scan.sh", "tree"], { PATH: `${join(root, "bin")}:${process.env.PATH}`, TAR_FAILS: fails });
		const early = await scan("");
		assert.equal(early.status, 0, early.out);
		for (const fails of ["write", "read"]) {
			const { status, out } = await scan(fails);
			assert.equal(status, 2, out);
			assert.match(out, /^scan: error: tar cannot /m);
		}
	});

	test("promote refuses the remote and the tags of the other edition", async (t) => {
		const { git, promote, promoteEnds, remoteRefs, root } = await repository(t);
		await git("remote", "add", "alias", `file://${root}/core.git`);
		for (const args of [
			["--edition", "core", "--version", "1.0.0", "--push", "shared"],
			["--version", "1.0.0", "--push", "shared-core"],
			// The same repository under another name.
			["--version", "1.0.0", "--push", "alias"],
		]) {
			const { status, out } = await promote(...args);
			assert.equal(status, 1, out);
			assert.match(out, /does not take the edition/);
		}
		assert.equal(await git("tag"), "");
		await promoteEnds(0, "--version", "1.0.0");
		await promoteEnds(0, "--edition", "core", "--version", "1.0.0");
		await promoteEnds(2, "--edition", "core", "--tag", "portable-v1.0.0", "--push", "shared-core");
		await promoteEnds(2, "--tag", "core-v1.0.0", "--push", "shared");
		assert.deepEqual([...(await remoteRefs("core")), ...(await remoteRefs("full"))], []);
		const pushed = await promote("--edition", "core", "--tag", "core-v1.0.0", "--push", "shared-core");
		assert.equal(pushed.status, 0, pushed.out);
	});

	test("a plain push cannot bring one edition to the remote or the refs of the other", async (t) => {
		const { git, promoteEnds, push, remoteRefs, root } = await repository(t);
		await promoteEnds(0, "--version", "1.0.0");
		await promoteEnds(0, "--edition", "core", "--version", "1.0.0");
		await git("remote", "add", "origin", join(root, "full.git"));
		for (const args of [
			["shared-core", "portable"],
			["shared-core", "portable-v1.0.0"],
			["shared-core", "portable:portable-core"],
			["shared-core", "local-dev:portable-core"],
			["shared-core", "portable-v1.0.0:refs/tags/core-v1.0.0"],
			[join(root, "core.git"), "portable"],
			["shared", "portable-core"],
			["shared", "core-v1.0.0"],
			["shared", "portable-core:portable"],
			["origin", "portable:portable-core"],
		]) {
			const { status, out } = await push(...args);
			assert.notEqual(status, 0, `${args.join(" ")}: ${out}`);
			assert.match(out, /pre-push: (?:push )?refused/);
		}
		assert.deepEqual([...(await remoteRefs("core")), ...(await remoteRefs("full"))], []);
		for (const args of [
			["shared", "portable", "portable-v1.0.0"],
			["shared-core", "portable-core", "core-v1.0.0"],
		]) {
			const { status, out } = await push(...args);
			assert.equal(status, 0, out);
		}
	});

	test("a core repository under an unknown URL takes no full release", async (t) => {
		const { git, promote, promoteEnds, push, remoteRefs, root } = await repository(t);
		await promoteEnds(0, "--version", "1.0.0");
		await promoteEnds(0, "--edition", "core", "--version", "1.0.0", "--push", "shared-core");
		const released = await remoteRefs("core");
		// Without the setting, only the refs of the repository tell what it is.
		await git("remote", "remove", "shared-core");
		await git("remote", "add", "rel", "../core.git");
		const pushed = await push("../core.git", "portable");
		assert.notEqual(pushed.status, 0, pushed.out);
		assert.match(pushed.out, /refs of both editions/);
		const promoted = await promote("--tag", "portable-v1.0.0", "--push", "rel", "--development-remote");
		assert.equal(promoted.status, 1, promoted.out);
		assert.match(promoted.out, /a release of the edition core/);
		assert.deepEqual(await remoteRefs("core"), released);
		// With the setting, a local path is known in each form, also while the repository is empty.
		await git("init", "-q", "--bare", join(root, "empty.git"));
		await git("remote", "add", "shared-core", join(root, "empty.git"));
		for (const url of ["../empty.git", `file://localhost${root}/empty.git`, `${root}/./empty`]) {
			const { status, out } = await push(url, "portable");
			assert.notEqual(status, 0, `${url}: ${out}`);
		}
	});

	test("promote does not push a core tag with the history of local-dev", async (t) => {
		const { git, promote, promoteEnds, remoteRefs } = await repository(t);
		await promoteEnds(0, "--edition", "core", "--version", "1.0.0");
		const commit = await git("commit-tree", "-p", "local-dev", "-m", "Edition: core", "portable-core^{tree}");
		await git("update-ref", "refs/heads/portable-core", commit);
		await git("tag", "-a", "-m", "Portable release 1.0.1", "core-v1.0.1", commit);
		await git("config", "--unset", "core.hooksPath");
		for (const args of [["--tag", "core-v1.0.1"], ["--version", "1.0.2"]]) {
			const { status, out } = await promote("--edition", "core", ...args, "--push", "shared-core");
			assert.equal(status, 1, out);
			assert.match(out, /takes only commits of the edition core/);
		}
		assert.deepEqual(await remoteRefs("core"), []);
	});

	test("one repository is refused for both editions", async (t) => {
		const { run, root } = await repository(t);
		const { status, out } = await run("sh", ["scripts/setup-remotes.sh"], {
			SHARED_CORE_URL: `file://${root}/full.git`,
		});
		assert.equal(status, 1, out);
		assert.match(out, /each edition needs its own/);
	});

	test("a swap gives the core the core file under the name of the full one", async (t) => {
		const { commit, git, promote, promoteEnds } = await repository(t);
		const [full, core] = ["plugins-local/keep/own.ts", "plugins-local/keep/own.core.ts"];
		const list = `${full} <- ${core}\n${FULL_ONLY}\nplugins-local/home/\n`;
		await commit({ [core]: "export const a = 2;\n", "scripts/editions/core.txt": list });
		const made = await promote("--edition", "core", "--version", "1.0.0");
		assert.equal(made.status, 0, made.out);
		assert.equal(await git("show", `portable-core:${full}`), "export const a = 2;");
		assert.equal(await git("ls-tree", "--name-only", "portable-core", core), "");
		await promoteEnds(0, "--version", "1.0.0");
		assert.equal(await git("show", `portable:${full}`), "export const a = 1;");
		assert.equal(await git("show", `portable:${core}`), "export const a = 2;");
		for (const [files, finding] of [
			// Only the full edition has this content, so the check of the core tree alone does not see it.
			[{ [full]: 'export { a } from "./own.core.ts";\n' }, /js-import: .* the right side of a swap/],
			[{ [full]: "export const a = 1;\n", "scripts/editions/core.txt": `${list}${core}\n` }, /more than one line/],
			[{ "plugins-local/keep/copy.ts": "export const a = 1;\n" }, /copy\.ts has the content that .*own\.ts has/],
			[{ "scripts/editions/core.txt": `${list}plugins-local/keep/no.ts <- plugins-local/keep/no.core.ts\n` }, /list-no-match/],
		]) {
			await commit(files);
			const { status, out } = await promote("--edition", "core");
			assert.equal(status, 1, out);
			assert.match(out, finding);
		}
	});

	test("a plugin of core-off.txt is off in the core and unchanged in the full edition", async (t) => {
		const { commit, git, promote, promoteEnds } = await repository(t);
		const manifest = "plugins/quiet/plugin.json";
		await promoteEnds(0, "--edition", "core", "--version", "1.0.0");
		await promoteEnds(0, "--version", "1.0.0");
		const quiet = { name: "quiet", title: "Quiet" };
		assert.deepEqual(JSON.parse(await git("show", `portable-core:${manifest}`)), { default: "off", ...quiet });
		assert.deepEqual(JSON.parse(await git("show", `portable:${manifest}`)), quiet);
		await commit({ [manifest]: '{\n\t"name": "quiet",\n\t"default": "on"\n}\n' });
		const { status, out } = await promote("--edition", "core");
		assert.equal(status, 1, out);
		assert.match(out, /has a default already/);
	});

	test("the core is refused for text with the form of a secret, and not for the header of a key alone", async (t) => {
		const { commit, promote } = await repository(t);
		// In parts: the core reads this file for these forms too.
		const header = `-----BEGIN ${["PRIVATE", "KEY"].join(" ")}-----`;
		const body = "Ab1/".repeat(8);
		await commit({ "docs/header.md": `const text = \`${header}\\n\${lines.join("")}\`;\n${header}\n` });
		const alone = await promote("--edition", "core");
		assert.equal(alone.status, 0, alone.out);
		await commit({
			"docs/google.md": `one\n${["AI", "za"].join("")}${"x".repeat(35)}\n`,
			"docs/lines.md": `${header}\n${body}\n`,
			"docs/string.md": `one\ntwo\n"${header}\\n" +\n\t"${body}"\n`,
			"docs/encrypted.md": `${header}\nProc-Type: 4,ENCRYPTED\n\n${body}\n`,
			"docs/basic.md": `${["Authorization: Basic", body].join(" ")}\n`,
		});
		const { status, out } = await promote("--edition", "core");
		assert.equal(status, 1, out);
		assert.deepEqual(out.match(/(?<=^FAIL {2}).*/gm)?.sort(), [
			"secret-form: docs/basic.md:1 HTTP Basic value",
			"secret-form: docs/encrypted.md:1 private key with a body",
			"secret-form: docs/google.md:2 Google key",
			"secret-form: docs/lines.md:1 private key with a body",
			"secret-form: docs/string.md:3 private key with a body",
		]);
		assert.ok(!out.includes(body) && !out.includes("x".repeat(35)), "the text itself is not printed");
	});

	test("a harness name is allowed in its line, or in the whole file by its pattern", async (t) => {
		const { commit, promote } = await repository(t);
		const own = "plugins-local/keep/own.ts";
		const allow = (target) => ({ "scripts/editions/core-allow.txt": `${own} names-harness ${target} # a reason\n` });
		const reported = async (files) => {
			await commit(files);
			const { status, out } = await promote("--edition", "core");
			assert.equal(status, 0, out);
			return out.match(/(?<=^ {2})plugins-local\/keep\/.*/gm) ?? [];
		};
		const words = { "scripts/editions/core-words.txt": "\\bwombat\\b\nwombat-x\n" };
		const first = "// wombat-x";
		const code = createHash("sha256").update(first).digest("hex").slice(0, 16);
		assert.deepEqual(await reported({ ...words, [own]: `${first}\n` }), [
			`${own}:1 \\bwombat\\b ${code}`,
			`${own}:1 wombat-x ${code}`,
		]);
		assert.deepEqual(await reported(allow(code)), []);
		const more = await reported({ [own]: `${first}\nstart("wombat");\n` });
		assert.equal(more.length, 1);
		assert.match(more[0], /own\.ts:2 \\bwombat\\b [0-9a-f]{16}$/);
		assert.equal((await reported({ [own]: `${first} --all\n` })).length, 2, "a changed line has another code");
		assert.deepEqual(await reported({ ...allow("\\bwombat\\b"), [own]: "// wombat\n// a wombat\n" }), []);
	});

	for (const [name, files, finding] of [
		[
			"core-off.txt names no plugin",
			{ "scripts/editions/core-off.txt": "plugins/gone/\n" },
			/core-off\.txt: no plugin in plugins\/gone/,
		],
		[
			"a kept file imports a removed file",
			{ "plugins-local/keep/own.ts": 'import "../home/own.ts";\n' },
			/js-import/,
		],
		[
			"an entry of the list matches nothing",
			{ "scripts/editions/core.txt": `${FULL_ONLY}\nplugins-local/home/\nplugins-local/hom/\n` },
			/list-no-match/,
		],
		[
			"the list names a removed plugin above the line for the full edition",
			{ "scripts/editions/core.txt": `plugins-local/home/\n${FULL_ONLY}\n` },
			/removed-name: scripts\/editions\/core\.txt:1/,
		],
		[
			"a kept plugin requires a removed one",
			{ "plugins-local/keep/plugin.json": '{ "name": "tenant.keep", "requires": ["tenant.home"] }' },
			/plugin-requires/,
		],
		[
			"a string of a kept file names a removed folder",
			{ "plugins-local/keep/own.ts": 'const home = join(here, "../home");\n' },
			/js-import/,
		],
		[
			"a plugin has no row in the table",
			{ "plugins-local/new/plugin.json": '{ "name": "tenant.new" }' },
			/plugin-table: new /,
		],
		["the table keeps a removed plugin", { "docs/branches.md": TABLE.replace("full", "core") }, /plugin-table/],
		[
			"the README names a removed plugin without the mark",
			{ "plugins-local/README.md": README.replace("`home` †", "[home](home/README.md)") },
			/names home, .*without the mark/,
		],
		[
			"the README has the mark in another form",
			{ "plugins-local/README.md": README.replace("` † | yes", "`† | yes") },
			/a mark † that is not at the end/,
		],
		[
			"the README explains the mark in other words",
			{ "plugins-local/README.md": README.replace("are only in", "exist only in") },
			/not one sentence that explains/,
		],
		[
			"a kept file names a removed plugin",
			{ "docs/remotes.md": "The page of tenant.home shows it.\n" },
			/removed-name: docs\/remotes\.md:1/,
		],
		[
			"a comment of local-only.txt names a removed plugin, beside the entry that may",
			{ "scripts/editions/local-only.txt": "# tenant.home stays\napps/roam-android/\nplugins-local/home/\n" },
			/removed-name: scripts\/editions\/local-only\.txt:1\n(?![\s\S]*local-only\.txt:3)/,
		],
		[
			"upstream has a new workflow that nobody listed",
			{ ".github/workflows/release.yml": "on: push\n", ".github/workflows/core-checks.yml": "on: push\n" },
			/workflow: \.github\/workflows\/release\.yml is not one of the core/,
		],
		["the row of a kept plugin says full", { "docs/branches.md": TABLE.replace("core", "full") }, /plugin-table/],
	])
		test(`the core is refused when ${name}`, async (t) => {
			const { commit, git, promote } = await repository(t);
			await commit(files);
			const { status, out } = await promote("--edition", "core", "--version", "1.0.0");
			assert.equal(status, 1, out);
			assert.match(out, finding);
			assert.equal(await git("tag"), "");
			assert.equal(await git("branch", "--list", "portable-core"), "");
		});
});

test("only the core opens the window from Coding on Home", async () => {
	const core = existsSync(join(top, "scripts/editions/edition"));
	const first = join(top, "plugins-local/hc-window/first-look");
	assert.equal((await import(`${first}.ts`)).IS_FIRST_PAGE, core);
	if (!core) assert.equal((await import(`${first}.core.ts`)).IS_FIRST_PAGE, true);
});

// Only the full edition has the file.
const names = join(top, "scripts/editions/core-names.txt");
test("the core may name the fork of Herdr only in a link to its public repositories", {
	skip: !existsSync(names),
}, async () => {
	const patterns = (await readFile(names, "utf8"))
		.split("\n")
		.filter((line) => line.trim() !== "" && !line.startsWith("#"))
		.map((line) => new RegExp(line, "i"));
	const stops = (text) => patterns.some((pattern) => pattern.test(text));
	// In parts: the core reads this file for the name too.
	const fork = ["tenant", "herdr"].join("-");
	const home = `https://github.com/ryg40/${fork}`;
	for (const text of [`[${fork}](${home})`, `[${fork}-core](${home}-core)`, `[the source](${home}).`])
		assert.equal(stops(text), false, text);
	for (const text of [
		fork,
		`/srv/${fork}`,
		`${fork}-core`,
		`${fork}-private`,
		`${fork}-core-private`,
		`[${fork}]`,
		`[${fork} notes]`,
		`[${fork}-private]`,
		`${home}-private`,
		`[x](${home}-secret)`,
		`[x](${home}-core-private)`,
		`[${fork}](https://git.example/repo)`,
		`[${fork}](http://git.example/x)`,
		`[${fork}](${home}/issues/1)`,
		`[${fork}](${home}) and ${fork}`,
	])
		assert.equal(stops(text), true, text);
});
