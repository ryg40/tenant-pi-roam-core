// The checks of scripts/fork-doctor.sh, which sends this file to a Node on the computer that it checks. So it is one
// file with no import but Node's own, and an older Node can run it.
//
// Each check gives one line. A fault has its repair. Nothing here writes, and nothing here starts or stops a program
// that stays: `pi-roam status`, `paths`, `config` and `plugin list` only read, and the core of hc is asked at its
// socket, because `hc server status` starts a core that does not run. The text of another program is never printed,
// only a version, a state, a count or the name of a plugin in it.
// What a check cannot read is a fault, or a note when another line has the fault. It is never "ok" and never silent.

import { execFile } from "node:child_process";
import { accessSync, constants, existsSync, readdirSync, readFileSync, readlinkSync, statSync } from "node:fs";
import { createConnection } from "node:net";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";

const env = process.env;
const home = homedir();
/** How long a program or a socket may take. */
const WAIT_MS = 20_000;
/** The Node that Pi Roam needs. */
const NODE = [26, 15, 1];
/** The generation of the protocol of hc that the plugins speak (`GENERATION` in their `core-link.ts`). */
const HC_GENERATION = 1;

/** The files of tenant-pi that `kit` reads, below its `source` (`plugins-local/kit/README.md`). */
const KIT_FILES = [
	"packages/tenantext/shared/command-rules.mjs",
	"packages/tenantext/src/rules.ts",
	"packages/tenantext/skills/coordinator-skills/dummies/REPORT.md",
	"packages/tenantext/skills",
	"packages/openviking-pi/client.ts",
	"packages/openviking-pi/config.ts",
];

/** The programs of a kit that the core does without: the plugins that need them then have no entry for their pages. */
const CHOICES = ["servr", "artifactr"];

const KIT_SOURCE = '{ "source": "/path/to/tenant-pi" }';

/** The programs that the plugins call, and how a missing one gets there. */
const PROGRAMS = [
	["git", ["worktrees", "hc-files"], "install Git"],
	["python3", ["hc-chat", "artifacts", "configuratr", "servr"], "install Python 3"],
	["ssh", ["hc-machines"], "install the OpenSSH client"],
	["servr", ["configuratr", "servr"], "run install.sh of tenant-pi with --with servr"],
	["artifactr", ["artifacts"], "run install.sh of tenant-pi with --with servr"],
	["herdr-role-set", ["hc-roles"], "link it from tenant-pi into ~/.local/bin (docs/herdr-setup.md there)"],
];

/**
 * The `pi-roam` of the app Pi Roam Core, which each start of its Pi writes for the build that runs
 * (`apps/roam/src/family-command.ts`). With the family core it is the Pi Roam to check. The app has its plugins in
 * itself, and nothing of it is in ~/.local/share/tenant-pi-roam, where another edition can be installed.
 */
const APP_COMMAND = join(home, "Library/Application Support/Pi Roam Core/bin/pi-roam");
const app = env.PI_ROAM_FAMILY === "core" && existsSync(APP_COMMAND);

/** The command in a repair. A plain `pi-roam` can be the one of another edition, so the app has the whole path. */
const COMMAND = app ? `'${APP_COMMAND}'` : "pi-roam";
/** The repair of a build that is missing or not whole. */
const INSTALL = app
	? "sh scripts/desktop-install.sh mac --edition core on this Mac"
	: "sh scripts/fork-install.sh <this computer>";
/** The repair of a server that does not run. */
const START = app ? "open Pi Roam Core.app and switch its Pi on" : "pi-roam";
/** The repair of a plugin that fails. */
const REASON = "open the Plugins page: it has the reason";

// The expression of apps/roam/src/terminal-text.ts, which this file cannot import. `shown` gives text without its matches.
const CONTROL =
	// biome-ignore lint/suspicious/noControlCharactersInRegex: the controls are what is stripped.
	/\x1b\[[0-?]*[ -/]*[@-~]|\x1b[\]PX^_][^\x00-\x1f\x7f-\x9f]*(?:\x07|\x1b\\)|\x1b[ -/]*[0-~]|[\x00-\x08\x0b-\x1f\x7f-\x9f]/g;
const shown = (text) => text.replace(CONTROL, "");

let faults = 0;
const line = (kind, name, text) => console.log(shown(`${kind.padEnd(5)}  ${name}: ${text}`));
const ok = (name, text) => line("ok", name, text);
const note = (name, text) => line("note", name, text);
const fault = (name, text, repair) => {
	faults++;
	line("FAULT", name, `${text}. Repair: ${repair}`);
};

/** The path of a program on PATH; the shell script put the usual folders at its end. */
function find(program) {
	return (env.PATH ?? "")
		.split(":")
		.filter(Boolean)
		.map((folder) => join(folder, program))
		.find((path) => {
			try {
				accessSync(path, constants.X_OK);
				return statSync(path).isFile();
			} catch {
				return false;
			}
		});
}

/** What `program` prints, also when it ends with an error; `undefined` when it does not end in time. */
function output(program, args) {
	return new Promise((resolve) => {
		const limits = { timeout: WAIT_MS, killSignal: "SIGKILL", maxBuffer: 2 ** 26 };
		execFile(program, args, limits, (error, stdout) => resolve(error?.killed ? undefined : stdout)).stdin.end();
	});
}

const parsed = (text) => {
	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
};
const versionIn = (text) => /\d+\.\d+\.\d+/.exec(text ?? "")?.[0];
const textOf = (path) => {
	try {
		return readFileSync(path, "utf8").trim();
	} catch {
		return undefined;
	}
};
const linkOf = (path) => {
	try {
		return readlinkSync(path);
	} catch {
		return undefined;
	}
};

/** The place of the socket of the core, as the plugins find it (`corePath` in their `core-link.ts`). */
function corePath() {
	if (env.HC_SOCKET) return env.HC_SOCKET;
	const session = env.HC_SESSION || "default";
	if (env.XDG_RUNTIME_DIR) return `${env.XDG_RUNTIME_DIR}/herdr-core/${session}.sock`;
	const state = `${env.XDG_STATE_HOME || `${home}/.local/state`}/herdr-core/${session}`;
	const own = `${state}/${session}.sock`;
	const runtime = `/run/user/${process.getuid()}`;
	const stayed = textOf(`${state}/core.lock`) === own;
	return stayed || !existsSync(runtime) ? own : `${runtime}/herdr-core/${session}.sock`;
}

/** The answers of the core to `hello` and `server.status`; `undefined` when none runs or it is silent. */
function core() {
	return new Promise((resolve) => {
		const socket = createConnection(corePath());
		let text = "";
		const end = (answers) => {
			socket.destroy();
			resolve(answers);
		};
		socket.setTimeout(WAIT_MS, () => end(undefined));
		socket.on("error", () => end(undefined));
		socket.on("close", () => end(undefined));
		socket.on("connect", () => {
			for (const [id, method] of [[1, "hello"], [2, "server.status"]])
				socket.write(`${JSON.stringify({ id, method, params: {} })}\n`);
		});
		socket.on("data", (bytes) => {
			text += bytes;
			const said = text.split("\n").slice(0, -1).map(parsed);
			const [hello, status] = [1, 2].map((id) => said.find((one) => one?.id === id));
			if (hello && status) end({ generation: hello.result?.generation, version: versionIn(status.result?.version) });
		});
	});
}

function checkNode() {
	const own = process.versions.node.split(".").map(Number);
	const at = NODE.findIndex((part, index) => own[index] !== part);
	if (at === -1 || own[at] > NODE[at]) return ok("Node", process.versions.node);
	fault("Node", `${process.versions.node} is older than ${NODE.join(".")}`, "install Pi Roam, which brings its own Node, or a newer Node");
}

async function checkHc() {
	const program = find("hc");
	if (program === undefined)
		fault("hc", "not installed", "put hc (herdr-core) into ~/.local/bin (plugins-local/README.md, What you need)");
	const version = program && versionIn(await output(program, ["--version"]));
	if (program !== undefined) {
		if (version) ok("hc", version);
		else fault("hc", "the program gives no version", "install hc (herdr-core) again");
	}
	const running = await core();
	if (running === undefined)
		fault("hc core", "none answers", program ? "hc server start" : "install hc first");
	else if (running.generation !== HC_GENERATION)
		fault("hc core", "it speaks another protocol than the plugins", "install the hc that fits this Pi Roam");
	else if (running.version === undefined)
		fault("hc core", "it does not say its version", "install hc (herdr-core) again");
	else if (version && running.version !== version)
		note("hc core", `runs ${running.version}. The installed ${version} counts from the next start of the core`);
	else ok("hc core", `runs ${running.version}`);
}

/** Pi Roam itself. Gives its folders and what it says of its plugins and files; without a running server less. */
async function checkRoam() {
	const program = app ? APP_COMMAND : find("pi-roam");
	if (program === undefined) {
		fault("Pi Roam", "not installed", "sh scripts/fork-build.sh, then sh scripts/fork-install.sh <this computer>");
		return undefined;
	}
	const [version, paths, status, list, files] = await Promise.all(
		[["--version"], ["paths", "--json"], ["status"], ["plugin", "list", "--json"], ["config", "--json"]].map((args) =>
			output(program, args),
		),
	);
	const own = join(home, ".local/share/tenant-pi-roam");
	const edition = app ? "core" : textOf(join(own, "edition"));
	const build = app ? undefined : linkOf(join(own, "plugins/current"));
	// Until its restart, a server runs the build with which it started.
	const runs = /^ +build +(\d+)/m.exec(status ?? "")?.[1];
	if (!versionIn(version)) fault("Pi Roam", "the program does not run", app ? START : INSTALL);
	else if (app) ok("Pi Roam", `${versionIn(version)}, edition core, the app${runs ? `, build ${runs}` : ""}`);
	else if (existsSync(join(own, "installing"))) fault("Pi Roam", "the last install did not end", INSTALL);
	else if (!edition || !build)
		fault("Pi Roam", `${versionIn(version)} is not an install of this fork, so its plugins are not here`, INSTALL);
	else ok("Pi Roam", `${versionIn(version)}, edition ${edition}, build ${build}`);

	const running = status?.startsWith("running") === true;
	// The number of a core build has a 0 more than its Pi Roam says (scripts/fork-build.sh).
	const runsBuild = runs && (edition === "core" ? `${runs}0` : runs);
	const port = /^ +port +(\d+)/m.exec(status ?? "")?.[1];
	const failing = /^ +failing +(\S.*)/m.exec(status ?? "")?.[1];
	if (running && build && runsBuild && runsBuild !== build)
		fault("Pi Roam server", `runs the build ${runsBuild}, and ${build} is installed`, "pi-roam restart");
	else if (running && failing !== undefined) {
		// The names of the plugins, then the place of the log in brackets.
		const names = failing.replace(/ \(.*/, "").split(", ").filter((name) => /^[\w.-]+$/.test(name));
		fault("Pi Roam server", `runs, but plugins fail in it: ${names.join(", ") || "one without a name"}`, REASON);
	} else if (running && port !== undefined) ok("Pi Roam server", `runs on port ${port}`);
	else if (running) fault("Pi Roam server", "runs, but does not say its port", INSTALL);
	else if (status?.startsWith("not running")) fault("Pi Roam server", "does not run", START);
	else fault("Pi Roam server", "gives no state that this check knows", `${COMMAND} status says more`);

	const places = parsed(paths);
	if (typeof places?.config !== "string" || typeof places.sources !== "string")
		fault("Pi Roam", "it does not say where its files are", `${COMMAND} paths says why, else install it again`);
	return {
		folder: build && join(own, "plugins", build),
		build,
		edition,
		running,
		paths: places ?? {},
		plugins: running ? listIn(list, "plugins") : undefined,
		files: listIn(files, "files"),
	};
}

/** The list `key` of a JSON answer; `undefined` when the answer has none. */
function listIn(text, key) {
	const list = parsed(text)?.[key];
	return Array.isArray(list) ? list : undefined;
}

/**
 * The plugins of the edition, and what fails among the others. Gives the short names of those of the edition that are
 * on; when the Pi does not list them, of all.
 */
function checkPlugins(roam) {
	const { folder, build, paths, plugins, running } = roam;
	let edition = [];
	try {
		edition = readdirSync(folder).filter((name) => existsSync(join(folder, name, "plugin.json")));
		if (edition.length === 0) fault("plugins", `the folder of the build ${build} has no plugin`, INSTALL);
	} catch {
		// Without a build, the line of Pi Roam says that they are missing.
		if (build)
			fault("plugins", `the folder of the build ${build} cannot be read`, INSTALL);
	}
	if (plugins === undefined) {
		if (running) fault("plugins", "not checked: the running server gives no list of them", `${COMMAND} plugin list says why`);
		else note("plugins", "not checked: only a running server knows them");
		return edition;
	}
	// Those that this build has in Pi Roam itself: no install brings them. The app has no folder of a build here.
	const builtIn = ((folder && textOf(join(folder, ".built-in"))) ?? "").split("\n").filter(Boolean);
	// A shadowed plugin is a second copy of a name, and the Pi runs the first one.
	const known = new Map(plugins.filter(({ state }) => state !== "shadowed").map((plugin) => [plugin.name, plugin]));
	// Also a plugin that the Pi has from another place, such as a checkout.
	const own = [...known.keys()].filter((name) => name.startsWith("tenant.")).map((name) => name.slice("tenant.".length));
	const names = [...new Set([...edition, ...builtIn, ...own])].sort();
	const command = (name) => `pi-roam plugin install '${join(folder, name)}' --yes`;
	const on = [];
	let good = 0;
	for (const name of names) {
		const plugin = known.get(`tenant.${name}`);
		if (builtIn.includes(name) && plugin === undefined) {
			fault(`plugin ${name}`, "is part of this build, but the Pi that runs does not have it", "pi-roam restart");
			continue;
		}
		if (plugin === undefined) {
			const how = `${lacksFile(roam, name) ? `first ${writeFile(roam, name)}. Then ` : ""}${command(name)}`;
			// A build with built-in plugins has those that a person needs. The others are a choice.
			if (builtIn.length > 0) note(`plugin ${name}`, `is not installed. If you want it: ${how}`);
			else fault(`plugin ${name}`, "needs an install", how);
			continue;
		}
		if (plugin.switch?.on === false) {
			note(`plugin ${name}`, "is off");
			continue;
		}
		on.push(name);
		if (checkState(name, plugin.state)) good++;
	}
	if (good > 0) ok("plugins", `${good} of ${names.length} are on and loaded`);
	// The plugins of Pi Roam itself and of others: only what is wrong.
	for (const [name, plugin] of known)
		if (!name.startsWith("tenant.") && plugin.switch?.on !== false) checkState(name, plugin.state);
	// A Pi reads the folder of a plugin in place, so an install of a new build alone changes none.
	// The number of a core build has one digit more, so two numbers say which build is another one, not which is older.
	const others = sourcesOf(paths.sources).filter((target) => {
		const from = basename(dirname(target));
		return build !== undefined && /^\d+$/.test(from) && from !== build && !builtIn.includes(basename(target));
	});
	if (others.length > 0)
		note("plugins", `of another build: ${others.map((target) => basename(target)).join(", ")}. sh scripts/fork-install.sh prints the commands for the new one`);
	return on;
}

/** Whether a plugin that is on is loaded; else a line says its state. */
function checkState(name, state) {
	switch (state) {
		case "loaded":
			return true;
		case "changed":
		case "on_pending":
			note(`plugin ${name}`, `waits for ${COMMAND} apply`);
			return false;
		case "needs_install":
			fault(`plugin ${name}`, "its packages need an install", `${COMMAND} plugin sources, then ${COMMAND} plugin retry <its source>`);
			return false;
		default:
			fault(`plugin ${name}`, `its state is ${/^[a-z_]+$/.exec(state)?.[0] ?? "unknown"}`, REASON);
			return false;
	}
}

/** The folders of this fork's builds that the Pi has plugins from. */
function sourcesOf(folder) {
	try {
		return readdirSync(folder)
			.map((name) => linkOf(join(folder, name)) ?? "")
			.filter((target) => target.includes("/tenant-pi-roam/plugins/"));
	} catch (error) {
		// A Pi with no plugin of its own has no such folder, and a missing answer has its line already.
		if (folder !== undefined && error.code !== "ENOENT")
			fault("plugins", "the folder of their sources cannot be read", `make ${folder} readable for this user`);
		return [];
	}
}

/** The places of the file of a plugin, the stronger one first. */
const placesOf = ({ paths }, name) => ["/etc/pi", paths.config].filter(Boolean).map((folder) => join(folder, name));

/** What the file of a plugin sets at `key`: as Pi Roam shows it, else as the file has it. */
function setting(roam, plugin, key) {
	const name = `tenant.${plugin}.json`;
	const layers = roam.files?.find((file) => file.name === name)?.layers ?? [];
	const shown = layers.flatMap(({ leaves }) => leaves).find(({ at }) => at === `/${key}`)?.value;
	const written = placesOf(roam, name).map((path) => parsed(textOf(path) ?? "")?.[key]);
	return [shown, ...written].find((value) => typeof value === "string");
}

/**
 * An example of the configuration file without which `plugin` does nothing. A plugin with such a file ships the
 * example as needed-file.txt, in the folder that the Pi reads or in the build.
 */
function neededFile({ paths, folder }, plugin) {
	let folders = [];
	try {
		folders = readdirSync(paths.sources)
			.map((name) => linkOf(join(paths.sources, name)) ?? "")
			.filter((target) => basename(target) === plugin);
	} catch {
		// checkPlugins says it when the folder is there and cannot be read.
	}
	if (folder) folders.push(join(folder, plugin));
	return folders.map((place) => textOf(join(place, "needed-file.txt"))).find((text) => text !== undefined);
}

/** Whether `plugin` does nothing without a file that is not there. Without the config folder nobody can say so. */
function lacksFile(roam, plugin) {
	const name = `tenant.${plugin}.json`;
	return (
		neededFile(roam, plugin) !== undefined &&
		roam.paths.config !== undefined &&
		!placesOf(roam, name).some((path) => existsSync(path)) &&
		!roam.files?.some((file) => file.name === name && file.layers.some(({ state }) => state !== "absent"))
	);
}

const writeFile = (roam, plugin) =>
	`write tenant.${plugin}.json into ${roam.paths.config}, for example ${neededFile(roam, plugin)}`;

function checkFiles(roam, on) {
	for (const plugin of on)
		if (lacksFile(roam, plugin))
			fault("configuration", `tenant.${plugin}.json is missing`, writeFile(roam, plugin));
	// kit is in each edition, on or off, and ships an example. A build without it can have no example of any plugin.
	if (roam.folder && textOf(join(roam.folder, "kit/needed-file.txt")) === undefined)
		fault("configuration", `a missing file is not checked: the build ${roam.build} has no kit/needed-file.txt`, INSTALL);
	if (roam.files === undefined)
		return fault("configuration", "not checked: Pi Roam gives no report of its files", `${COMMAND} config says why`);
	const says = `${COMMAND} config check names it`;
	let good = true;
	for (const { name, layers, problems, entries, pending } of roam.files) {
		const refused = entries.filter(({ status }) => status === "not-applied" || status === "held").length;
		const mistake = problems.length > 0 || layers.some(({ state }) => state === "unreadable");
		if (mistake) fault("configuration", `${name} has a mistake`, says);
		if (refused > 0) fault("configuration", `${name}: ${refused} of its entries do not apply`, says);
		if (pending.length > 0) note("configuration", `${name}: not every plugin has said yet whether it applies`);
		if (mistake || refused > 0 || pending.length > 0) good = false;
	}
	if (!roam.running) {
		// Without a server Pi Roam reads only its own files.
		for (const plugin of on)
			for (const path of placesOf(roam, `tenant.${plugin}.json`))
				if (existsSync(path) && parsed(textOf(path) ?? "") === undefined)
					note("configuration", `tenant.${plugin}.json: this check cannot read it, a running server can`);
		note("configuration", "not checked in full: only a running server knows the files of the plugins");
	} else if (good) ok("configuration", "no file has a mistake");
}

function checkTenantPi(roam, on) {
	const source = roam && setting(roam, "kit", "source");
	if (source === undefined) {
		if (on.includes("kit")) {
			// The line of a missing file says it already.
			if (!lacksFile(roam, "kit"))
				fault("tenant-pi", "no \"source\" found in tenant.kit.json. Without it no agent of this Pi can run a command", `add it: ${KIT_SOURCE}`);
			return;
		}
		if (find("tenant-pi") === undefined) {
			const how = "clone it and run its install.sh, then name the clone in tenant.kit.json";
			// The core needs it only for some of the plugins that a person chooses.
			if (roam?.edition === "core") note("tenant-pi", `is not installed. If you want it: ${how}`);
			else fault("tenant-pi", "not installed", how);
		} else note("tenant-pi", "the command is there. Its files are not checked: tenant.kit.json names no folder");
		return;
	}
	const missing = KIT_FILES.filter((file) => !existsSync(join(source, file)));
	if (missing.length === 0) ok("tenant-pi", `${source} has the files that kit needs`);
	else
		fault("tenant-pi", `${source} has no ${missing.join(", ")}`, "set \"source\" in tenant.kit.json to the clone of tenant-pi, or run git pull there");
}

function checkPrograms(roam, on) {
	for (const [program, plugins, repair] of PROGRAMS) {
		const users = plugins.filter((plugin) => on.includes(plugin));
		if (users.length === 0) continue;
		// A plugin can name another place in its file: artifactr itself, and the folder of servr.
		const set = users.map((plugin) => setting(roam, plugin, program)).find((path) => path !== undefined);
		if (set !== undefined ? existsSync(set) : find(program) !== undefined) ok(program, `for ${users.join(", ")}`);
		else if (set === undefined && roam.edition === "core" && CHOICES.includes(program))
			note(program, `not found. The pages of ${users.join(", ")} show only with tenant-pi. If you want them: ${repair}`);
		else fault(program, `${set === undefined ? "not found" : "not at the place that its file names"}, for ${users.join(", ")}`, repair);
	}
	if (!on.includes("memory")) return;
	const file = setting(roam, "memory", "connection") ?? env.OPENVIKING_CLI_CONFIG_FILE ?? join(home, ".openviking/ovcli.conf");
	if (existsSync(file) || env.OPENVIKING_URL || env.OPENVIKING_BASE_URL) ok("OpenViking", "a connection is set, for memory");
	else fault("OpenViking", "no connection is set, for memory", "write ~/.openviking/ovcli.conf, or name the file in tenant.memory.json");
}

// Exit 1 means a fault of the computer, not one of this file.
process.on("uncaughtException", (error) => {
	console.error(shown(String(error?.stack ?? error)));
	process.exit(3);
});
checkNode();
await checkHc();
const roam = await checkRoam();
const on = roam === undefined ? [] : checkPlugins(roam);
if (roam !== undefined) checkFiles(roam, on);
checkTenantPi(roam, on);
if (roam !== undefined) checkPrograms(roam, on);
console.log(faults === 0 ? "no fault" : `${faults} fault(s)`);
process.exitCode = faults === 0 ? 0 : 1;
