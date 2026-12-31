// The part of the install that runs on the host (docs/branches.md, "Build and install"), in a scratch home folder.
// A small shell script stands in for the installer of upstream: it unpacks pi-env and the folder of a build, and moves
// its link.

import assert from "node:assert/strict";
import { execFile, execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import {
	access, chmod, copyFile, cp, lstat, mkdir, mkdtemp, readdir, readFile, readlink, realpath, rename, rm, symlink, utimes, writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { gzipSync } from "node:zlib";

const sha256 = (data) => createHash("sha256").update(data).digest("hex");

/** The daemon pi-env of each build here, and its file name on each system. */
const DAEMON = 'echo daemon "$@"\n';
const DAEMONS = { "linux-x64": "pi-env", "windows-x64": "pi-env.exe" };

const script = fileURLToPath(new URL("fork-install-host.sh", import.meta.url));

/**
 * The lines that scripts/fork-install.sh looks for in the installer of upstream. server_stays has the rule of upstream:
 * a build stays when it is newer and came from another channel.
 */
const UPSTREAM_LINES = `# PI_INSTALLER_DL_BASE
INSTALL_COMMAND='x'
server_stays() {
  case "$server_build" in ''|*[!0-9]*) return 1 ;; esac
  [ "$channel" != "$build_channel" ] && [ "$latest_build" -lt "$server_build" ]
}
`;

/** scripts/fork-install.sh in a folder of its own, where scripts/upstream-build names the hash of the file `upstream`. */
async function wholeScript(root, upstream) {
	const scripts = await mkdtemp(join(root, "scripts-"));
	for (const name of ["fork-install.sh", "fork-install-host.sh"])
		await copyFile(fileURLToPath(new URL(name, import.meta.url)), join(scripts, name));
	const hash = createHash("sha256").update(await readFile(upstream)).digest("hex");
	await writeFile(join(scripts, "upstream-build"), `installer ${hash}\n`);
	return join(scripts, "fork-install.sh");
}

/** A scratch home folder with the paths of the script in it, and `install`, which runs the script for one build. */
async function host(t) {
	// The real path, as the script prints it: the temporary folder of macOS is below the link /var.
	const root = await realpath(await mkdtemp(join(tmpdir(), "fork-install-test-")));
	t.after(() => rm(root, { recursive: true, force: true }));
	const home = join(root, "home");
	const own = join(home, ".local/share/tenant-pi-roam");
	await mkdir(home);
	// The script looks for the install where the installer of upstream puts it on each system.
	const installed = join(home, process.platform === "darwin" ? "Library/Application Support/Pi/Install" : ".local/share/pi/install");
	/**
	 * A channel folder with one build. The stand-in unpacks pi-env as the installer of upstream does: it keeps a folder of
	 * a system that is there. `more` is shell code that it runs after it has switched Pi Roam. `edit` changes the list. The archive
	 * holds the one `plugin`.
	 */
	const channelOf = async (edition, build, more = "", edit = (list) => list, plugin = "a") => {
		const channel = await mkdtemp(join(root, "channel-"));
		await mkdir(join(channel, "plugins-local", plugin), { recursive: true });
		await mkdir(join(channel, "plugins"));
		await mkdir(join(channel, "pi-roam/stable"), { recursive: true });
		await writeFile(join(channel, "plugins-local", plugin, "plugin.json"), "{}");
		const archive = join(channel, "plugins/p.tar.gz");
		// The same build must give the same hash in any second. So the files get one fixed time, and Node compresses:
		// the tar of macOS writes the current time into the gzip header. The folders have names, so their order is fixed.
		for (const path of [`${plugin}/plugin.json`, plugin]) await utimes(join(channel, "plugins-local", path), 1, 1);
		await writeFile(archive, gzipSync(execFileSync("tar", ["-cf", "-", "-C", channel, `plugins-local/${plugin}`])));
		const hash = createHash("sha256")
			.update(await readFile(archive))
			.digest("hex");
		await writeFile(
			join(channel, "plugins/list"),
			edit(
				`edition ${edition}\nbuild ${build}\nsource x\narchive p.tar.gz ${hash}\nplugin ${plugin}\npi-env 1\n${Object.keys(DAEMONS)
					.map((system) => `daemon ${system} ${sha256(DAEMON)}\n`)
					.join("")}`,
			),
		);
		const pieces = Object.keys(DAEMONS).map((system) => `\t\t\t"${system}": { "file": "x.tar.gz" }`);
		await writeFile(
			join(channel, "pi-roam/stable/manifest.json"),
			`{\n\t"build": "${build}",\n\t"piEnv": "1",\n\t"pieces": {\n\t\t"piEnv": {\n${pieces.join(",\n")}\n\t\t}\n\t}\n}\n`,
		);
		const unpack = Object.entries(DAEMONS).map(
			([system, name]) =>
				`d="$i/pi-env/1/pi-env-${system}"; [ -d "$d" ] || { mkdir -p "$d"; printf '%s' '${DAEMON}' >"$d/${name}"; chmod 755 "$d/${name}"; }\n`,
		);
		await writeFile(
			join(channel, "install.sh"),
			`i='${installed}'
b="$i/.staging-$$/build"
p="$b/node_modules/@earendil-works/pi-env"
[ -d "$i/pi-roam/${build}" ] || {
	mkdir -p "$p" "$i/node/node-v1" "$i/pi-roam"
	ln -s ../../node/node-v1 "$b/node"
	ln -s ../../pi-env/1 "$b/pi-env"
	ln -s ../../../pi-env "$p/bin"
	mv "$b" "$i/pi-roam/${build}"
	rmdir "\${b%/*}"
}
ln -sfn pi-roam/${build} "$i/current"
${unpack.join("")}${more}
`,
		);
		return channel;
	};
	const run = (args, env = process.env) =>
		new Promise((resolve) => {
			execFile("sh", args, { env }, (error, stdout, stderr) =>
				resolve({ ok: error === null, out: stdout + stderr }),
			);
		});
	const install = async (edition, build, ...rest) =>
		run([script, "install", edition, "0", home, await channelOf(edition, build, ...rest)]);
	/** An environment whose PATH begins with the shell scripts `tools`, by name. */
	const withTools = async (tools) => {
		const bin = await mkdtemp(join(root, "bin-"));
		for (const [name, text] of Object.entries(tools))
			await writeFile(join(bin, name), `#!/bin/sh\n${text}\n`, { mode: 0o755 });
		return { ...process.env, PATH: `${bin}:${process.env.PATH}` };
	};
	return { root, home, own, installed, plugins: join(own, "plugins"), channelOf, run, install, withTools };
}

/** A stand-in for the download of the installer, `curl ... -o <file>`: it copies `from`. */
const curlOf = (from) => `for file; do :; done\ncp '${from}' "$file"`;

/** Asserts that no install holds the lock of `own`. */
const noTraceOfLock = async (own) => assert.ok(!(await readdir(own)).includes(".lock"));

/** Asserts that no install holds the lock of `own`, and that none was cut. */
async function noTrace(own) {
	const names = await readdir(own);
	assert.deepEqual(
		names.filter((name) => name === ".lock" || name === "installing"),
		[],
	);
}

// With the ln of the system that runs the test: a wrong option of it could write into what the person has.
const hcSystem = { linux: ["linux-x64", "Linux x86_64", "sha256sum"], darwin: ["darwin-arm64", "Darwin arm64", "shasum"] }[process.platform];
test("hc comes only to an account that has none, and one that is there is neither changed nor called", { skip: !hcSystem }, async (t) => {
	const [system, uname, summer] = hcSystem;
	const { root, home, run, withTools } = await host(t);
	const bin = join(home, ".local/bin");
	const channel = join(root, "channel");
	const calls = join(root, "calls");
	const program = "#!/bin/sh\necho hc 1.2\n";
	const mine = `#!/bin/sh\necho called >>'${calls}'\necho hc 1.2\n`;
	// PATH has only the programs that the script calls: an hc of the person who runs this test must not count.
	const { PATH } = await withTools({ uname: `echo ${uname}` });
	const only = PATH.split(":")[0];
	for (const name of `awk chmod cp cut dirname ln mkdir mktemp readlink rm sh ${summer}`.split(" "))
		await symlink(["/usr/bin", "/bin"].map((folder) => join(folder, name)).find(existsSync), join(only, name));
	await mkdir(join(channel, "hc"), { recursive: true });
	await mkdir(join(channel, "plugins"));
	await copyFile(fileURLToPath(new URL("hc-install.sh", import.meta.url)), join(channel, "hc/install.sh"));
	await writeFile(join(channel, `hc/hc-${system}`), program);
	await writeFile(join(channel, "plugins/list"), `hc 1.2 abc\nhc-program ${system} ${sha256(program)}\n`);
	/** Runs the script, after a change of the program in the channel to `served`. */
	const install = async (env = {}, served) => {
		if (served) await writeFile(join(channel, `hc/hc-${system}`), served);
		return run([join(channel, "hc/install.sh")], { PATH: only, HOME: home, ...env });
	};
	const empty = async () => {
		await rm(home, { recursive: true });
		await mkdir(bin, { recursive: true });
	};
	const elsewhere = async (name) => {
		const folder = await mkdtemp(join(root, "elsewhere-"));
		await writeFile(join(folder, name), mine, { mode: 0o755 });
		return { PATH: `${only}:${folder}` };
	};
	// What is there before (it returns the environment), and whether the script then ends well. What cannot run is no hc,
	// and neither is a herdr-core alone: the person must learn that they still have none.
	const cases = {
		"a program hc": [true, () => writeFile(join(bin, "hc"), mine, { mode: 0o755 })],
		"a program herdr-core": [false, () => writeFile(join(bin, "herdr-core"), mine, { mode: 0o755 })],
		"the same herdr-core, not executable": [false, () => writeFile(join(bin, "herdr-core"), program, { mode: 0o644 })],
		"a dead link hc": [false, () => symlink("gone", join(bin, "hc"))],
		"a dead link herdr-core": [false, () => symlink("gone", join(bin, "herdr-core"))],
		"an hc that is not executable": [false, () => writeFile(join(bin, "hc"), mine, { mode: 0o644 })],
		"a folder hc": [false, () => mkdir(join(bin, "hc"))],
		"a folder herdr-core": [false, () => mkdir(join(bin, "herdr-core"))],
		"an hc on PATH": [true, () => elsewhere("hc")],
		"a herdr-core on PATH": [false, () => elsewhere("herdr-core")],
		"a terminal of an hc": [true, () => ({ HC_TERMINAL_ID: "t1" })],
		"a socket of an hc": [true, () => ({ HC_SOCKET: join(root, "socket") })],
	};
	for (const [name, [good, prepare]] of Object.entries(cases)) {
		await empty();
		const env = (await prepare()) ?? {};
		// The whole root: the stand-ins on PATH are outside of the home folder.
		const before = await treeOf(root, true);
		const { ok, out } = await install(env);
		assert.equal(ok, good, `${name}: ${out}`);
		assert.deepEqual(await treeOf(root, true), before, name);
		assert.equal(existsSync(calls), false, `${name}: it was called`);
	}

	await empty();
	const wrong = await install({}, mine);
	assert.equal(wrong.ok, false, wrong.out);
	assert.deepEqual(await readdir(bin), []);
	assert.equal(existsSync(calls), false, "a program with another hash runs");

	const isWhole = async () => assert.deepEqual(await treeOf(bin), { hc: "herdr-core", "herdr-core": program });
	await rm(join(home, ".local"), { recursive: true });
	const clean = await install({}, program);
	assert.ok(clean.ok, clean.out);
	await isWhole();

	// A run that was cut before the link.
	await rm(join(bin, "hc"));
	const { ino } = await lstat(join(bin, "herdr-core"));
	const again = await install();
	assert.ok(again.ok, again.out);
	await isWhole();
	assert.equal((await lstat(join(bin, "herdr-core"))).ino, ino);
});

const here = `${process.platform}-${process.arch}`;
test("an install into the account runs hc/install.sh, and one with --home does not", { skip: !["linux-x64", "darwin-arm64"].includes(here) }, async (t) => {
	const { root, home, channelOf, run, withTools } = await host(t);
	const channel = await channelOf("core", 100, "", (list) => `${list}hc-program ${here} x\n`);
	const upstream = join(root, "upstream.sh");
	await writeFile(upstream, `${UPSTREAM_LINES}${await readFile(join(channel, "install.sh"), "utf8")}`);
	const ran = join(root, "ran");
	await mkdir(join(channel, "hc"));
	await writeFile(join(channel, "hc/install.sh"), `echo "$HOME" >>'${ran}'\n`);
	// The account is the scratch home folder. An XDG folder of the person who runs this test would lead out of it.
	const { XDG_DATA_HOME: _, ...env } = await withTools({ curl: curlOf(upstream) });
	const install = [await wholeScript(root, upstream), "--edition", "core", "--channel", channel];
	const other = await run([...install, "--home", home, "local"], { ...env, HOME: home });
	assert.ok(other.ok, other.out);
	assert.equal(existsSync(ran), false, "an install with --home ran it");
	const own = await run([...install, "local"], { ...env, HOME: home });
	assert.ok(own.ok, own.out);
	assert.equal(await readFile(ran, "utf8"), `${home}\n`);
});

test("a foreign folder beside the builds survives an install", async (t) => {
	const { plugins, install } = await host(t);
	for (const name of ["2026-my-backup", "2026"]) {
		await mkdir(join(plugins, name), { recursive: true });
		await writeFile(join(plugins, name, "keep"), "x");
	}
	for (const build of [100, 200, 300]) {
		const { ok, out } = await install("full", build);
		assert.ok(ok, out);
	}
	const builds = (await readdir(plugins)).filter((name) => /^\d00$/.test(name));
	assert.deepEqual(builds.sort(), ["200", "300"], "the cleaning takes only the builds before the last two");
	assert.equal(await readlink(join(plugins, "previous")), "200");
	assert.equal(await readlink(join(plugins, "current")), "300");
	assert.equal(await readFile(join(plugins, "2026/keep"), "utf8"), "x");
	assert.equal(await readFile(join(plugins, "2026-my-backup/keep"), "utf8"), "x");
});

test("a second install at the same time is refused and changes nothing", async (t) => {
	const { root, own, plugins, install } = await host(t);
	const [started, go] = [join(root, "started"), join(root, "go")];
	const first = install(
		"full",
		100,
		`: >'${started}'\nn=0\nwhile [ ! -e '${go}' ] && [ $n -lt 300 ]; do sleep 0.1; n=$((n + 1)); done`,
	);
	const deadline = Date.now() + 20_000;
	while (!(await access(started).then(() => true, () => false))) {
		assert.ok(Date.now() < deadline, "the first install did not reach the installer");
		await delay(20);
	}
	const files = async () => (await readdir(own, { recursive: true })).sort();
	const before = await files();
	const second = await install("full", 200);
	assert.equal(second.ok, false);
	assert.ok(second.out.includes(`rmdir '${own}/.lock'`), second.out);
	assert.deepEqual(await files(), before);
	await writeFile(go, "");
	const { ok, out } = await first;
	assert.ok(ok, out);
	assert.equal(await readlink(join(plugins, "current")), "100");
	await noTrace(own);
});

test("an install after a cut one is not taken as whole", async (t) => {
	const { own, plugins, install } = await host(t);
	assert.equal((await install("core", 1000, "kill -9 $PPID")).ok, false);
	// No trap runs after this signal, so the lock is there until somebody removes it.
	await rm(join(own, ".lock"), { recursive: true });
	await rm(join(plugins, "1000/a"), { recursive: true });
	const other = await install("full", 100);
	assert.equal(other.ok, false);
	assert.match(other.out, /has the edition core from an install that did not end/);
	const again = await install("core", 1000);
	assert.ok(again.ok, again.out);
	assert.match(again.out, /the last install here \(edition core\) did not end/);
	await access(join(plugins, "current/a/plugin.json"));
	assert.equal(await readFile(join(own, "edition"), "utf8"), "core\n");
	await noTrace(own);
});

/** What is below `folder`: each path with its text, its target or "/", and its inode and times when `exact`. */
async function treeOf(folder, exact = false) {
	const tree = {};
	for (const name of (await readdir(folder, { recursive: true })).sort()) {
		const path = join(folder, name);
		const at = await lstat(path);
		const text = at.isSymbolicLink() ? await readlink(path) : at.isDirectory() ? "/" : await readFile(path, "utf8");
		tree[name] = exact ? [text, at.ino, at.mode, at.mtimeMs] : text;
	}
	return tree;
}

/** The path of the folder that an install moved aside, as it says it. */
const asideOf = (out) => out.match(/^ {2}(.*\/\.aside-1\.\w+\/1)$/m)?.[1];

test("the launcher of the core refuses what contacts Radius, and Pi Roam reads the daemon itself", async (t) => {
	const { own, installed, run, install } = await host(t);
	const launcher = join(installed, "current/pi-env/pi-env-linux-x64/pi-env");
	const readByRoam = (build) => readBy(installed, build);

	// The full edition leaves the daemon as upstream has it.
	assert.ok((await install("full", 100)).ok);
	assert.equal((await run([launcher, "install"])).out, "daemon install\n");

	await writeFile(join(own, "edition"), "core\n");
	const { ok, out } = await install("core", 200);
	assert.ok(ok, out);
	for (const command of ["install", "enroll", "agent"]) {
		const refused = await run([launcher, command, "--code", "x"]);
		assert.equal(refused.ok, false);
		assert.match(refused.out, /this edition does not use Radius/);
		assert.doesNotMatch(refused.out, /daemon/);
	}
	for (const command of ["status", "uninstall --force", "serve", "--version"])
		assert.equal((await run([launcher, ...command.split(" ")])).out, `daemon ${command}\n`);
	for (const each of [100, 200]) assert.equal(await readByRoam(each), DAEMON);

	// Back to the full edition: the older build of the core reads the daemon too.
	await writeFile(join(own, "edition"), "full\n");
	assert.ok((await install("full", 300)).ok);
	assert.equal((await run([launcher, "install"])).out, "daemon install\n");
	for (const each of [200, 300]) assert.equal(await readByRoam(each), DAEMON);
});

test("an install changes nothing in a right pi-env folder, and moves each other one aside as a whole", async (t) => {
	const { root, installed, run, install } = await host(t);
	const versions = join(installed, "pi-env");
	const at = join(versions, "1");
	const put = join(at, "pi-env-linux-x64/pi-env");
	const behind = join(at, "daemon/pi-env-linux-x64/pi-env");
	let build = 100;
	const again = async () => {
		const { ok, out } = await install("core", (build += 100));
		assert.ok(ok, out);
		return asideOf(out);
	};
	const right = async () => {
		assert.deepEqual(Object.keys(await treeOf(at)).sort(), good);
		assert.equal(await readFile(behind, "utf8"), DAEMON);
		assert.equal((await run([put, "status"])).out, "daemon status\n");
		assert.match((await run([put, "install"])).out, /this edition does not use Radius/);
	};
	const good = Object.entries(DAEMONS)
		.flatMap(([system, name]) => [`pi-env-${system}`, `pi-env-${system}/${name}`])
		.flatMap((path) => [path, `daemon/${path}`])
		.concat("daemon")
		.sort();

	// The first install, then two more with the same files.
	assert.equal(await again(), undefined);
	await right();
	const before = await treeOf(at, true);
	assert.equal(await again(), undefined);
	assert.equal(await again(), undefined);
	assert.deepEqual(await treeOf(at, true), before);
	assert.deepEqual(await readdir(versions), ["1"]);

	const elsewhere = join(root, "elsewhere");
	await mkdir(join(elsewhere, "pi-env-linux-x64"), { recursive: true });
	await writeFile(join(elsewhere, "pi-env-linux-x64/kept.txt"), "mine");
	await writeFile(join(elsewhere, "file"), "mine", { mode: 0o600 });
	const outside = await treeOf(elsewhere, true);
	const daemonFolder = dirname(dirname(behind));
	const cases = {
		"a changed program": () => writeFile(behind, "echo changed\n"),
		"a changed launcher": () => writeFile(put, "#!/bin/sh\necho changed\n"),
		"a launcher without its program": () => rm(behind),
		"a program that is not executable": () => chmod(behind, 0o644),
		"a file of a person beside the program": () => writeFile(join(dirname(behind), "kept.txt"), "mine"),
		"a hidden file": () => writeFile(join(at, ".kept"), "mine"),
		"an empty folder": () => mkdir(join(at, "a b")),
		"programs without launchers, as an older version has them": async () => {
			for (const [system, name] of Object.entries(DAEMONS))
				await rename(join(daemonFolder, `pi-env-${system}`, name), join(at, `pi-env-${system}`, name));
			await rm(daemonFolder, { recursive: true });
		},
	};
	for (const [name, change] of Object.entries(cases)) {
		await change();
		const changed = await treeOf(at, true);
		const aside = await again();
		assert.ok(aside, name);
		assert.deepEqual(await treeOf(aside, true), changed, name);
		await right();
	}
	assert.deepEqual(await treeOf(elsewhere, true), outside);
	assert.equal((await readdir(versions)).length, 1 + Object.keys(cases).length);
});

/** The package pi-env of a build, and the program that Pi Roam reads there. */
const packageOf = (installed, build) => join(installed, `pi-roam/${build}/node_modules/@earendil-works/pi-env`);
const readBy = (installed, build) => readFile(join(packageOf(installed, build), "bin/pi-env-linux-x64/pi-env"), "utf8");

test("an install changes nothing when the install folder has a link or a path that no install has", async (t) => {
	const { root, home, own, installed, install } = await host(t);
	for (const build of [100, 200]) assert.ok((await install("core", build)).ok);
	const other = join(root, "other");
	await mkdir(join(other, "bin"), { recursive: true });
	for (const name of ["notes", "bin/p4", "bin/pi-env"]) await writeFile(join(other, name), "mine", { mode: 0o755 });
	const away = join(root, "away");
	const [active, older] = ["pi-roam/200", "pi-roam/100"].map((build) => join(installed, build));
	const [bin, oldBin] = [200, 100].map((build) => join(packageOf(installed, build), "bin"));
	const link = (target) => (path) => symlink(target, path);
	const folder = async (path) => {
		await mkdir(path);
		await writeFile(join(path, "notes"), "mine");
	};
	// The path, what a person has there, and whether the path was there before.
	const cases = [
		// The links that Pi Roam and the installer follow, with another target.
		...[bin, oldBin].flatMap((path) => [other, "../../../pi-env/", "../../../pi-env/daemon\n", "../../../pi-env/1"].map((to) => [path, link(to)])),
		...[active, older].flatMap((path) => [other, "../../pi-env/2", "../../pi-env/1/", "../../pi-env/1\n", "../../pi-env/.1"].map((to) => [join(path, "pi-env"), link(to)])),
		...[other, "../../node/node-v2"].map((to) => [join(older, "node"), link(to)]),
		...["../../../../other", "pi-roam/200/", "pi-roam/200\n", "pi-roam/../pi-roam/200", other].map((to) => [join(installed, "current"), link(to)]),
		// A link in the place of a folder.
		...[installed, "node", "node/node-v1", "pi-env", "pi-env/1", "pi-env/1/daemon", "pi-roam", active, older].map((path) => [join(installed, path.replace(installed, "")), link(other)]),
		...[active, older].flatMap((path) => ["node_modules", "node_modules/@earendil-works", "node_modules/@earendil-works/pi-env"].map((name) => [join(path, name), link(other)])),
		// A folder or a file in the place of a link.
		...[bin, oldBin, join(active, "pi-env"), join(older, "node"), join(installed, "current")].map((path) => [path, folder]),
		[oldBin, (path) => writeFile(path, "mine")],
		// Paths that no install has.
		...["dist", "bin", "p 1", "node_modules/.bin/x"].map((name) => [join(older, name), link(other), true]),
		[join(active, "node_modules/x\ny"), folder, true],
		[join(dirname(bin), "daemon"), folder, true],
		[join(dirname(oldBin), "daemon"), link(other), true],
		[join(installed, "pi-roam/notes"), folder, true],
		[join(own, "edition"), link(join(other, "notes"))],
		[join(own, "installing"), link(join(other, "notes")), true],
		[join(own, "plugins"), link(other)],
	];
	for (const [path, change, isNew] of cases) {
		await mkdir(dirname(path), { recursive: true });
		if (!isNew) await rename(path, away);
		await change(path);
		const before = await treeOf(root, true);
		const { ok, out } = await install("core", 200);
		const name = `${path}: ${out}`;
		assert.equal(ok, false, name);
		assert.match(out, /Nothing was changed/, name);
		const after = await treeOf(root, true);
		for (const [entry, was] of Object.entries(before)) if (entry !== "home/.local/share/tenant-pi-roam") assert.deepEqual(after[entry], was, name);
		assert.deepEqual(Object.keys(after).filter((entry) => !(entry in before) && !entry.startsWith("channel-")), [], name);
		await rm(path, { recursive: true });
		if (!isNew) await rename(away, path);
	}
	// Another version that is there: refused for the build of this install, also when it is not the active one. The
	// documents say that nothing knows the version of the other builds.
	await mkdir(join(installed, "pi-env/2"));
	for (const build of [200, 100]) {
		const path = join(installed, `pi-roam/${build}/pi-env`);
		await rm(path);
		await symlink("../../pi-env/2", path);
		const before = await treeOf(installed, true);
		const { ok, out } = await install("core", build);
		assert.equal(ok, false, out);
		assert.ok(out.includes(`${path}\nNothing was changed`), out);
		assert.deepEqual(await treeOf(installed, true), before);
		await rm(path);
		await symlink("../../pi-env/1", path);
	}
	const relinked = await install("core", 200, 'ln -sfn ../../pi-env/2 "$i/current/pi-env"');
	assert.equal(relinked.ok, false, relinked.out);
	assert.match(relinked.out, /pi-roam\/200\/pi-env\nThe install ended before its last step/);
	await rm(join(active, "pi-env"));
	await symlink("../../pi-env/1", join(active, "pi-env"));
	// What a cut install left does not stop the next one, and neither does what upstream has in its older builds.
	await mkdir(join(installed, ".staging-1/x"), { recursive: true });
	await symlink("nowhere", join(installed, ".staging-1/x/y"));
	await symlink("pi-roam/100", join(installed, "current.new.77"));
	await mkdir(join(older, "node_modules/.bin"), { recursive: true });
	await symlink("../@a/b/cli.js", join(older, "node_modules/.bin/b"));
	const { ok, out } = await install("core", 200);
	assert.ok(ok, out);
	for (const build of [100, 200]) assert.equal(await readBy(installed, build), DAEMON);
});

test("a link above the install folder is followed when only this person can change the way, and shown one time", async (t) => {
	const { root, home, own, installed, install, channelOf, run, withTools } = await host(t);
	const disk = join(root, "my disk");
	await mkdir(join(disk, "local"), { recursive: true });
	for (const folder of [root, home, disk, join(disk, "local")]) await chmod(folder, 0o755);
	// The folder of the system that holds the install, and the first folder of the home folder on the way to it.
	const top = join(home, installed.slice(home.length + 1).split("/")[0]);
	await symlink(join(disk, "local"), top);
	await symlink(home, join(root, "home link"));
	const real = join(disk, "local", installed.slice(top.length + 1));
	for (const build of [100, 200, 200]) {
		const { ok, out } = await install("core", build);
		assert.ok(ok, out);
		assert.equal(out.split("This install uses the real folders").length, 2, out);
		assert.ok(out.includes(`${dirname(installed)} is ${dirname(real)}\n`), out);
		assert.equal(await readBy(real, build), DAEMON);
		assert.match((await run([join(real, "current/pi-env/pi-env-linux-x64/pi-env"), "install"])).out, /does not use Radius/);
	}
	const before = await treeOf(root, true);
	const refused = async (pattern, env) => {
		const channel = await channelOf("core", 300);
		const { ok, out } = await run([script, "install", "core", "0", home, channel], env);
		assert.equal(ok, false, out);
		assert.match(out, pattern);
		await rm(channel, { recursive: true });
		const after = await treeOf(root, true);
		for (const [name, entry] of Object.entries(before)) assert.equal(after[name]?.[0], entry[0], name);
	};
	// A group or others can write in a folder above the target, in the target, in the folder of the link.
	for (const folder of [disk, join(disk, "local"), home])
		for (const mode of [0o777, 0o775]) {
			await chmod(folder, mode);
			await refused(/another user can change/);
			await chmod(folder, 0o755);
		}
	// Everybody can add the next folder there, as in /tmp.
	await chmod(dirname(real), 0o1777);
	await refused(/another user can change/);
	await chmod(dirname(real), 0o755);
	// The sticky bit does not bind the owner of the folder.
	const foreign = `for path; do :; done
[ "$path" = '${disk}' ] || exec /bin/ls "$@"
/bin/ls "$@" | awk '{ $3 = 54321; print }'`;
	await chmod(disk, 0o1777);
	await refused(/another user can change .*my disk on that way/, await withTools({ ls: foreign }));
	await chmod(disk, 0o755);
	// The script trusts folders of root, so as root the real owner of these folders is never a foreign one.
	const skip = process.getuid?.() === 0 && "root owns the folders here, and the script trusts root";
	await t.test("all of it belongs to another user", { skip }, async () => {
		const id = 'case $1 in -u) echo 54321 ;; *) exec /usr/bin/id "$@" ;; esac';
		await refused(/another user can change/, await withTools({ id }));
	});
	// The disk is off.
	await rename(disk, `${disk} off`);
	const off = await install("core", 300);
	assert.equal(off.ok, false);
	assert.match(off.out, /Is its disk connected/);
	assert.equal(existsSync(disk), false);
	await rename(`${disk} off`, disk);
	await noTrace(own);
	// The home folder itself behind a link.
	const whole = await run([script, "install", "core", "0", join(root, "home link"), await channelOf("core", 300)]);
	assert.ok(whole.ok, whole.out);
	assert.ok(whole.out.includes(`${join(root, "home link")} is ${home}\n`), whole.out);
	await rm(top);
	await rename(join(disk, "local"), top);
	// A link only on the way to the home folder counts for each path below it.
	for (const folder of [dirname(installed), own, join(home, ".local/bin")]) {
		await mkdir(folder, { recursive: true });
		await chmod(folder, 0o777);
		const { ok, out } = await run([script, "install", "core", "0", join(root, "home link"), await channelOf("core", 300)]);
		assert.equal(ok, false, folder);
		assert.ok(out.includes(`another user can change ${folder} on that way. Nothing was changed`), out);
		await chmod(folder, 0o755);
	}
	// Without a link nobody asks who can write.
	await chmod(home, 0o777);
	const plain = await install("core", 300);
	assert.ok(plain.ok, plain.out);
	assert.doesNotMatch(plain.out, /a link is on the way/);
});

test("the plugins that a Pi reads stay after its folders moved behind a link", async (t) => {
	const { root, home, installed, plugins, install } = await host(t);
	for (const folder of [root, home]) await chmod(folder, 0o755);
	assert.ok((await install("core", 100)).ok);
	const sources = join(dirname(installed), "pis/default/plugin-sources");
	await mkdir(sources, { recursive: true });
	await symlink(join(plugins, "100/a"), join(sources, "dir-a"));
	await rename(join(home, ".local"), join(root, "disk"));
	await symlink(join(root, "disk"), join(home, ".local"));
	for (const build of [200, 300, 400]) {
		const { ok, out } = await install("core", build);
		assert.ok(ok, out);
		assert.match(out, /plugin remove '.*\/disk\/share\/tenant-pi-roam\/plugins\/100\/a' --pi default/);
	}
	assert.deepEqual((await readdir(plugins)).filter((name) => /^\d/.test(name)).sort(), ["100", "300", "400"]);
});

test("the printed commands name first what an update needs, then the plugins that no Pi has", async (t) => {
	const { installed, plugins, install } = await host(t);
	const first = await install("core", 100);
	assert.match(first.out, /\n {2}# Not in a Pi yet\. Install only what you want:\n.*plugin install '[^']*\/a'/);
	const sources = join(dirname(installed), "pis/default/plugin-sources");
	await mkdir(sources, { recursive: true });
	await symlink(join(plugins, "100/a"), join(sources, "dir-a"));
	const update = await install("core", 200);
	assert.match(update.out, /plugin install '[^']*\/200\/a'/);
	assert.doesNotMatch(update.out, /Not in a Pi yet/, "each plugin is in a Pi");
	const other = await install("core", 300, "", (list) => list, "other");
	assert.match(
		other.out,
		/plugin remove '[^']*\/100\/a' --pi default\n {2}# Not in a Pi yet[^\n]*\n.*plugin install '[^']*\/other'/,
	);
});

test("an update that has a plugin built in keeps the copy that a Pi reads, and asks for no install of it", async (t) => {
	const { installed, plugins, install } = await host(t);
	assert.ok((await install("core", 100)).ok);
	const sources = join(dirname(installed), "pis/default/plugin-sources");
	await mkdir(sources, { recursive: true });
	await symlink(join(plugins, "100/a"), join(sources, "dir-a"));
	// "a" is built in from here on. The third build deletes the first one's folder when no Pi reads it.
	for (const build of [200, 300]) {
		const { ok, out } = await install("core", build, "", (list) => `${list}built-in a\n`, "other");
		assert.ok(ok, out);
		assert.match(out, /plugin install '[^']*\/other'/);
		assert.doesNotMatch(out, /plugin (install|remove) '[^']*\/a'/);
	}
	assert.equal(await readFile(join(sources, "dir-a/plugin.json"), "utf8"), "{}");
});

test("the message about a link prints its target without control characters", async (t) => {
	const { root, home, own, run, channelOf } = await host(t);
	await mkdir(dirname(own), { recursive: true });
	await symlink(join(root, "gone\x1b]0;x\x07\x9b2Jé"), own);
	const { ok, out } = await run([script, "install", "core", "0", home, await channelOf("core", 100)]);
	assert.equal(ok, false, out);
	assert.ok(out.includes(`is a link to ${root}/gone]0;x2Jé, and no folder is there`), JSON.stringify(out));
});

test("an install that is refused makes no folder and no lock", async (t) => {
	const { root, home, channelOf, run } = await host(t);
	const fresh = join(root, "fresh");
	const row = `daemon linux-x64 ${sha256(DAEMON)}\n`;
	const edits = [
		(list) => list.replace(row, ""),
		(list) => list.replace("pi-env 1\n", "pi-env 2\n"),
		(list) => list.replace("plugin a\n", ""),
		(list) => list.replace("plugin a\n", "plugin a\nplugin b\n"),
		(list) => list.replace("plugin a\n", "plugin .\n"),
		(list) => list.replace("plugin a\n", "plugin a a\n"),
		(list) => list.replace("plugin a\n", "plugin a\nplugin \nplugin a\n"),
		(list) => list.replace("build 100\n", "build 101\n"),
		(list) => list.replace(/^(archive p.tar.gz )./m, "$1x"),
		(list) => list.replace("p.tar.gz", "q.tar.gz"),
		(list) => list.replace("edition core\n", ""),
	];
	for (const edit of edits)
		for (const folder of [home, fresh]) {
			const channel = await channelOf("core", 100, "", edit);
			const { ok, out } = await run([script, "install", "core", "0", folder, channel]);
			assert.equal(ok, false, out);
			assert.deepEqual(await readdir(home), [], out);
			assert.equal(existsSync(fresh), false, out);
		}
	const none = await run([script, "install", "core", "0", fresh, join(root, "no-channel")]);
	assert.equal(none.ok, false);
	assert.equal(existsSync(fresh), false);
	assert.deepEqual(await readdir(home), []);
});

test("a damaged archive and an empty name at the end of the plugins are refused before the first folder", async (t) => {
	const { root, channelOf, run } = await host(t);
	const fresh = join(root, "fresh");
	const refused = async (channel, pattern) => {
		const { ok, out } = await run([script, "install", "core", "0", fresh, channel]);
		assert.equal(ok, false, out);
		assert.match(out, pattern);
		assert.equal(existsSync(fresh), false, out);
	};
	await refused(await channelOf("core", 100, "", (list) => list.replace("plugin a\n", "plugin a\nplugin \n")), /odd name/);
	// Without the end of the gzip file tar still prints each name, and the list has the hash of the damaged file.
	const channel = await channelOf("core", 100);
	const [archive, list] = [join(channel, "plugins/p.tar.gz"), join(channel, "plugins/list")];
	const whole = await readFile(archive);
	const damaged = whole.subarray(0, -8);
	await writeFile(archive, damaged);
	await writeFile(list, (await readFile(list, "utf8")).replace(sha256(whole), sha256(damaged)));
	await refused(channel, /p\.tar\.gz is damaged/);
});

test("a list without exactly one hash of pi-env for each system changes nothing", async (t) => {
	const { home, install } = await host(t);
	assert.ok((await install("core", 100)).ok);
	const before = await treeOf(home, true);
	const row = `daemon linux-x64 ${sha256(DAEMON)}\n`;
	const edits = {
		"a missing row": (list) => list.replace(row, ""),
		"no row": (list) => list.replace(/^daemon .*\n/gm, ""),
		"a row two times": (list) => list + row,
		"a row of another system": (list) => list + row.replace("linux-x64", "plan9-x64"),
		"a short hash": (list) => list.replace(row, row.replace(/.\n/, "\n")),
		"a hash with other characters": (list) => list.replace(row, row.replace(/.\n/, "g\n")),
		"an empty row": (list) => `${list}daemon \n`,
		"another version": (list) => list.replace("pi-env 1\n", "pi-env 2\n"),
		"two versions": (list) => list.replace("pi-env 1\n", "pi-env 1\npi-env 2\n"),
		"no version": (list) => list.replace("pi-env 1\n", ""),
		"a version that is a path": (list) => list.replace("pi-env 1\n", "pi-env ../1\n"),
	};
	for (const [name, edit] of Object.entries(edits)) {
		const { ok, out } = await install("core", 200, "", edit);
		assert.equal(ok, false, name);
		assert.match(out, /build it again/, name);
		assert.deepEqual(await treeOf(home, true), before, name);
	}
});

test("a stop in the middle of an install keeps a pi-env, and the next install makes it right", async (t) => {
	const { own, installed, run, install } = await host(t);
	const at = join(installed, "pi-env/1");
	const put = join(at, "pi-env-linux-x64/pi-env");
	assert.ok((await install("core", 100)).ok);
	await writeFile(join(at, "kept.txt"), "mine");
	const before = await treeOf(at, true);

	// The installer fails before it unpacks pi-env: the old folder is back.
	const failed = await install("core", 200, 'rm -r "$i/pi-env/1"; exit 7');
	assert.equal(failed.ok, false);
	assert.deepEqual(await treeOf(at, true), before);
	assert.deepEqual(await readdir(dirname(at)), ["1"]);
	await noTraceOfLock(own);

	// A cut without a trap: the folder is aside, and the next install finds none at its place.
	assert.equal((await install("core", 300, 'rm -r "$i/pi-env/1"; kill -9 $PPID; sleep 1')).ok, false);
	await rm(join(own, ".lock"), { recursive: true });
	assert.equal(existsSync(at), false);
	assert.ok((await install("core", 400)).ok);
	assert.equal((await run([put, "status"])).out, "daemon status\n");
	const [aside] = (await readdir(dirname(at))).filter((name) => name !== "1");
	assert.equal(await readFile(join(dirname(at), aside, "1/kept.txt"), "utf8"), "mine");

	// The installer itself gives another program: refused, and it is not at the path that Pi Roam runs.
	await rm(at, { recursive: true });
	const other = await install("core", 500, `printf 'echo other' >"$i/pi-env/1/pi-env-linux-x64/pi-env"`);
	assert.equal(other.ok, false);
	assert.match(other.out, /did not put the pi-env of the build/);
	assert.equal(existsSync(at), false);
	assert.ok((await install("core", 500)).ok);
	assert.equal((await run([put, "status"])).out, "daemon status\n");
});

test("a daemon that runs goes on while an install moves its folder", async (t) => {
	const { installed, install } = await host(t);
	const put = join(installed, "pi-env/1/pi-env-linux-x64/pi-env");
	assert.ok((await install("full", 100)).ok);
	// It reads the rest of its own text after the install.
	await writeFile(put, "#!/bin/sh\necho up\nread line\necho \"still $line\"\n", { mode: 0o755 });
	const daemon = spawn(put, { stdio: ["pipe", "pipe", "inherit"] });
	const said = daemon.stdout.setEncoding("utf8")[Symbol.asyncIterator]();
	assert.equal((await said.next()).value, "up\n");
	assert.ok(asideOf((await install("full", 200)).out));
	daemon.stdin.end("here\n");
	assert.equal((await said.next()).value, "still here\n");
});

test("the command pi of the core comes only where none is, and starts each other pi on PATH", async (t) => {
	const { home, channelOf, run, withTools } = await host(t);
	const command = join(home, ".local/bin/pi");
	const packed = "node_modules/@earendil-works/pi-coding-agent";
	const launcher = fileURLToPath(new URL("terminal-pi.sh", import.meta.url));
	// The stand-in for Node says its arguments behind the file that it runs.
	const unpackPi = `b="$i/pi-roam/1"
mkdir -p "$i/node/node-v1/bin" "$b/${packed}"
printf '#!/bin/sh\nshift\necho release "$@"\n' >"$i/node/node-v1/bin/node"
cp '${launcher}' "$b/${packed}/pi"
chmod 755 "$i/node/node-v1/bin/node" "$b/${packed}/pi"`;
	// This computer can have a pi of its own.
	const plain = { ...process.env, PATH: "/usr/bin:/bin" };
	const channel = await channelOf("core", "1", unpackPi);
	const install = async () => {
		const { ok, out } = await run([script, "install", "core", "0", home, channel], plain);
		assert.ok(ok, out);
	};
	const data = join(home, "data");
	const says = async (path, first = "x", terminal = "t1") => {
		const env = { ...plain, PATH: path, XDG_DATA_HOME: data, HC_TERMINAL_ID: terminal };
		const { ok, out } = await run([command, first], env);
		assert.ok(ok, out);
		return out;
	};

	await mkdir(dirname(command), { recursive: true });
	await writeFile(command, "#!/bin/sh\necho mine\n", { mode: 0o755 });
	await install();
	assert.equal(await says(plain.PATH), "mine\n");

	await rm(command);
	await install();
	// The command itself on PATH starts no loop.
	assert.equal(await says(`${dirname(command)}:${plain.PATH}`), "release x\n");
	// In a terminal of hc it gives Pi the extension for its chat.
	const chat = join(data, "tenant.hc-start/pi-chat.ts");
	const extension = fileURLToPath(new URL("../plugins-local/hc-start/extension", import.meta.url));
	await cp(extension, join(dirname(chat), "extension-1"), { recursive: true });
	const names = 'export { default } from "./extension-1/pi-chat.ts";\n';
	await writeFile(chat, names);
	// A file or a link of the person there is not for Pi.
	assert.equal(await says(plain.PATH), "release x\n");
	// The first line that plugins-local/hc-start/pi-extension.ts writes (OURS). The launcher compares it: change all three together.
	const marked = `// Pi Roam (plugin tenant.hc-start) writes this file at each start.\n${names}`;
	const elsewhere = join(dirname(chat), "elsewhere.ts");
	await writeFile(elsewhere, marked);
	await rm(chat);
	await symlink(elsewhere, chat);
	assert.equal(await says(plain.PATH), "release x\n");
	await rm(chat);
	await writeFile(chat, marked);
	const { values, positionals } = parseArgs({
		args: (await says(plain.PATH)).trim().split(" ").slice(1),
		options: { extension: { type: "string", short: "e", multiple: true } },
		allowPositionals: true,
	});
	assert.deepEqual([values.extension, positionals], [[chat], ["x"]]);
	// The option names a file that loads.
	const load = `import extension from "${pathToFileURL(chat)}"; process.stdout.write(typeof extension);`;
	const loaded = execFileSync(process.execPath, ["--input-type=module", "--eval", load], { encoding: "utf8" });
	assert.equal(loaded, "function");
	assert.equal(await says(plain.PATH, "x", ""), "release x\n");
	assert.equal(await says(plain.PATH, "install"), "release install\n");
	const later = await withTools({ pi: 'echo other "$@"' });
	assert.equal(await says(`${dirname(command)}:${later.PATH}`), "other x\n");
});

test("the installer never advises the upstream command, which replaces the fork", async (t) => {
	const { root, home, channelOf, run, withTools } = await host(t);
	const channel = await channelOf("core", 1000);
	const installer = await readFile(join(channel, "install.sh"), "utf8");
	const upstream = join(root, "upstream.sh");
	const env = await withTools({ curl: curlOf(upstream) });
	const options = ["--edition", "core", "--channel", channel, "--home", home, "local"];
	const advice = (name) =>
		`${UPSTREAM_LINES.replace("INSTALL_COMMAND='x'", `${name}='curl https://upstream.example | sh'`)}${installer}\necho "Upgrade it later with: $${name}"\n`;

	await writeFile(upstream, advice("INSTALL_COMMAND"));
	const { ok, out } = await run([await wholeScript(root, upstream), ...options], env);
	assert.ok(ok, out);
	const advised = out.split("\n").find((line) => line.startsWith("Upgrade it later with: ")) ?? "";
	for (const part of ["scripts/fork-build.sh", "scripts/fork-install.sh", "--edition core", `--home ${home}`])
		assert.ok(advised.includes(part), out);
	assert.doesNotMatch(out, /upstream\.example/);

	await writeFile(upstream, advice("OTHER_NAME"));
	const renamed = await run([await wholeScript(root, upstream), ...options], env);
	assert.equal(renamed.ok, false);
	assert.match(renamed.out, /no single line INSTALL_COMMAND=/);
});

test("only the installer with the hash of scripts/upstream-build runs, and its copy serves without a network", async (t) => {
	const { root, home, channelOf, run, withTools } = await host(t);
	const channel = await channelOf("core", 1000);
	const upstream = join(root, "upstream.sh");
	const text = `${UPSTREAM_LINES}${await readFile(join(channel, "install.sh"), "utf8")}`;
	await writeFile(upstream, text);
	const install = [await wholeScript(root, upstream), "--edition", "core", "--channel", channel, "--home", home, "local"];
	const [online, offline] = [await withTools({ curl: curlOf(upstream) }), await withTools({ curl: "exit 6" })];

	await writeFile(upstream, `${text}echo changed\n`);
	const changed = await run(install, online);
	assert.equal(changed.ok, false);
	assert.match(changed.out, /is not the one of scripts\/upstream-build/);
	assert.equal(await access(join(home, ".local")).then(() => true, () => false), false, "nothing ran");
	assert.equal((await run(install, offline)).ok, false);

	await writeFile(upstream, text);
	for (const env of [online, offline]) {
		const { ok, out } = await run(install, env);
		assert.ok(ok, out);
	}
	await writeFile(join(channel, "install.upstream.sh"), "echo other\n");
	assert.equal((await run(install, offline)).ok, false, "a copy with another hash does not run");
});

test("an install takes the channel stable and replaces a newer build, whatever the environment and the install before it name", async (t) => {
	const { root, home, installed, channelOf, run, withTools } = await host(t);
	const saved = join(installed, "channel");
	// The rules of the installer of upstream for a channel: the option, PI_ROAM_CHANNEL, the file "channel" with the
	// channel that the install follows and the one that its build came from. It saves the channel before the switch.
	const rules = `channel=\${PI_ROAM_CHANNEL:-}
while [ $# -gt 0 ]; do case $1 in --channel) channel=$2; shift ;; esac; shift; done
saved_channel='' build_channel=''
[ ! -f '${saved}' ] || read -r saved_channel build_channel <'${saved}' || true
saved_channel=\${saved_channel:-stable}
build_channel=\${build_channel:-$saved_channel}
channel=\${channel:-$saved_channel}
[ -f "\${0%/*}/pi-roam/$channel/manifest.json" ] || { echo "no channel $channel"; exit 1; }
server_build=$(readlink '${installed}/current' || true)
server_build=\${server_build##*/}
if server_stays; then echo "the newer build stays"; exit 0; fi
mkdir -p '${installed}'
echo "$channel" >'${saved}'
`;
	// Each build is older than the one before it.
	for (const [build, text] of [[900], [800, "nightly\n"], [700, "stable nightly\n"]]) {
		if (text !== undefined) await writeFile(saved, text);
		const channel = await channelOf("full", build);
		const upstream = join(root, "upstream.sh");
		await writeFile(
			upstream,
			`${UPSTREAM_LINES}latest_build=${build}\n${rules}${await readFile(join(channel, "install.sh"), "utf8")}`,
		);
		const env = { ...(await withTools({ curl: curlOf(upstream) })), PI_ROAM_CHANNEL: "nightly" };
		const { ok, out } = await run(
			[await wholeScript(root, upstream), "--edition", "full", "--channel", channel, "--home", home, "local"],
			env,
		);
		assert.ok(ok, out);
		assert.equal(await readlink(join(installed, "current")), `pi-roam/${build}`);
		assert.equal(await readFile(saved, "utf8"), "stable\n");
		assert.deepEqual((await readdir(installed)).filter((name) => name.startsWith("channel")), ["channel"]);
	}
});

test("an installer without exactly one function server_stays is refused before it runs", async (t) => {
	const { root, home, channelOf, run, withTools } = await host(t);
	const channel = await channelOf("core", 1000);
	const upstream = join(root, "upstream.sh");
	const text = `${UPSTREAM_LINES}${await readFile(join(channel, "install.sh"), "utf8")}`;
	const env = await withTools({ curl: curlOf(upstream) });
	for (const other of [text.replace("server_stays() {", "build_stays() {"), `${UPSTREAM_LINES}${text}`.replace("INSTALL_COMMAND=", "X=")]) {
		await writeFile(upstream, other);
		const { ok, out } = await run(
			[await wholeScript(root, upstream), "--edition", "core", "--channel", channel, "--home", home, "local"],
			env,
		);
		assert.equal(ok, false);
		assert.match(out, /server_stays/);
		assert.equal(await access(join(home, ".local")).then(() => true, () => false), false, "nothing ran");
	}
});

test("a copy to a host is refused while a build writes there, and no build starts during it", async (t) => {
	const { root, home, channelOf, run, withTools } = await host(t);
	const channel = await channelOf("core", 1000);
	const upstream = join(root, "upstream.sh");
	await writeFile(
		upstream,
		`${UPSTREAM_LINES}${await readFile(join(channel, "install.sh"), "utf8")}`,
	);
	// The host is another home folder here. The copy says whether a build could take the lock of the channel then.
	const remote = join(root, "remote");
	const lock = join(remote, ".cache/tenant-pi-roam/channel-core/.lock");
	const [copied, broken] = [join(root, "copied"), join(root, "broken")];
	const env = await withTools({
		curl: curlOf(upstream),
		ssh: `for command; do :; done\nHOME='${remote}' exec sh -c "$command"`,
		rsync: `: >'${copied}'\nif mkdir '${lock}'; then echo 'a build can start'; fi\n[ ! -e '${broken}' ] || exit 12\ncp -R '${channel}/.' '${lock}/..'`,
	});
	const pinned = await wholeScript(root, upstream);
	const install = () => run([pinned, "--edition", "core", "--channel", channel, "--home", home, "host"], env);
	const there = (path) => access(path).then(() => true, () => false);

	await mkdir(lock, { recursive: true });
	const refused = await install();
	assert.equal(refused.ok, false);
	assert.ok(refused.out.includes(`rmdir '${lock}'`), refused.out);
	assert.equal(await there(copied), false);
	assert.ok(await there(lock), "the lock of the build stays");
	await rm(lock, { recursive: true });

	await writeFile(broken, "");
	const cut = await install();
	assert.equal(cut.ok, false);
	assert.ok(await there(copied), cut.out);
	assert.doesNotMatch(cut.out, /a build can start/);
	assert.equal(await there(lock), false, "free after a copy that failed");
	await rm(broken);

	const whole = await install();
	assert.ok(whole.ok, whole.out);
	assert.doesNotMatch(whole.out, /a build can start/);
	assert.equal(await there(lock), false, "free after the install");
});

test("a copy to a host is refused when it would delete a foreign file in hc/", async (t) => {
	const { root, run } = await host(t);
	const home = join(root, "remote");
	const check = async (edition, file) => {
		const channel = join(home, ".cache/tenant-pi-roam", edition === "core" ? "channel-core" : "channel");
		await rm(home, { recursive: true, force: true });
		await mkdir(join(channel, "hc"), { recursive: true });
		await writeFile(join(channel, "hc", file), "x");
		const { ok } = await run([script, "check", edition, "0", "-"], { ...process.env, HOME: home });
		assert.equal(await readFile(join(channel, "hc", file), "utf8"), "x");
		return ok ? "taken" : "refused";
	};
	for (const file of ["install.sh", "hc-linux-x64", "hc-darwin-arm64", "LICENSE", "THIRD-PARTY-NOTICES", ".hc-linux-x64.aB3dE6"])
		assert.equal(await check("core", file), "taken", file);
	for (const file of ["hc-backup", "hc-linux-x64.old", ".hc-notes", "notes"])
		assert.equal(await check("core", file), "refused", file);
	// A build of the full edition puts nothing there.
	assert.equal(await check("full", "LICENSE"), "refused");
});
