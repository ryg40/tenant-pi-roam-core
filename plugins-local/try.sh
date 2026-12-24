#!/bin/sh
# Runs the plugins of this folder together in a test Pi of its own, never in the live one:
#   sh plugins-local/try.sh start [<plugin folder>...]   start it with these plugins, or with every one that has a plugin.json
#                                                        (one of an earlier start stays: pi plugin remove "<its path>")
#   sh plugins-local/try.sh link                         print a new sign-in link
#   sh plugins-local/try.sh stop                         stop it; its folder stays for the next start
#   sh plugins-local/try.sh pi <arguments>               one pi-roam command for the test Pi: status, apply, plugin list
#
# Sign in: open the link that `start` or `link` prints. It makes the browser the owner of the test Pi and is good for one
# browser: run `link` again for a phone. The Pi listens on 127.0.0.1 only. From another computer, first run
# `ssh -L 8840:127.0.0.1:8840 <this computer>` there, then open the link there.
#
# Warning: the plugins show the real data of this computer. What you type into a terminal there goes to the real one.
#
# Settings, as variables:
#   TRY_PORT     the port (8840)
#   TRY_DIR      the folder with the data of the test Pi (~/.cache/tenant-pi-roam/try). Only the key of its secrets is
#                beside it, in `.<name of the folder>.secrets-key-<hash>`: delete the two together.
#   TRY_RELEASE  a local release of this repository (~/.cache/tenant-pi-roam/plugin-dev/release; docs/branches.md)
#   TRY_NODE     a folder with a `node` of 26.15.1 or newer (~/.cache/tenant-pi-roam/plugin-dev/node26 when it is there,
#                else the folder of the `node` in PATH)
#
# The script refuses the folders of a live Pi: the default ones, and those that the XDG_* variables of this shell name.
# It cannot see a variable that is set only in the service file of a live Pi. Do not point TRY_DIR at such a folder.
set -eu

here=$(cd "$(dirname "$0")" && pwd)
cache=$HOME/.cache/tenant-pi-roam
port=${TRY_PORT:-8840}
dir=$(realpath -m -- "${TRY_DIR:-$cache/try}")
release=${TRY_RELEASE:-$cache/plugin-dev/release}
node=${TRY_NODE:-$cache/plugin-dev/node26}
[ -n "${TRY_NODE:-}" ] || [ -x "$node/node" ] || node=$(dirname "$(command -v node || echo "$node/node")")
# The one line of `.try`, by which the script knows a folder that it made.
mark="test Pi of plugins-local/try.sh, version 1"

die() {
	echo "try.sh: $*" >&2
	exit 1
}

# The Pi gets no other variable of this shell: a key there would give it a model, and HC_* another core.
roam() {
	env -i HOME="$HOME" USER="${USER:-$(id -un)}" LANG="${LANG:-C.UTF-8}" PATH="$node:$PATH" \
		XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}" "$release/pi-roam" "$@"
}

# Standard input without terminal controls: pi-roam removes them only from what it prints to a terminal, not to a file.
# shellcheck disable=SC2016
shown() {
	"$node/node" -e '
		const { pathToFileURL } = require("node:url");
		const text = require("node:fs").readFileSync(0, "utf8");
		import(pathToFileURL(process.argv[1])).then(({ shown }) => process.stdout.write(shown(text)));
	' "$here/../apps/roam/src/terminal-text.ts"
}

# One value of JSON on standard input, by its key; nothing when it is not there.
value() {
	"$node/node" -e 'const v = JSON.parse(require("node:fs").readFileSync(0, "utf8"))[process.argv[1]]; if (v != null) console.log(v)' "$1"
}

listens() {
	"$node/node" -e 'require("node:net").connect(+process.argv[1], "127.0.0.1").on("connect", () => process.exit(0)).on("error", () => process.exit(1))' "$1"
}

# Every other Pi is "live" here. Its folders are those that pi-roam names for the default Pi, and the family folders above.
refuse_live() {
	case $port in
	'' | *[!0-9]*) die "TRY_PORT is no port: $port" ;;
	esac
	[ "$port" -ge 1024 ] && [ "$port" -le 65535 ] || die "TRY_PORT is not from 1024 to 65535: $port"
	[ "$port" -ne 8799 ] || die "8799 is the port of the live Pi"
	refuse_folders "$(roam paths --json)"
	# An empty variable counts as none.
	refuse_folders "$(env -i HOME="$HOME" PATH="$node:$PATH" \
		XDG_CONFIG_HOME="${XDG_CONFIG_HOME:-}" XDG_DATA_HOME="${XDG_DATA_HOME:-}" \
		XDG_STATE_HOME="${XDG_STATE_HOME:-}" XDG_CACHE_HOME="${XDG_CACHE_HOME:-}" "$release/pi-roam" paths --json)"
	for file in pi.json .try; do
		[ ! -L "$dir/$file" ] || die "$dir/$file is a link, maybe into another Pi: put a file of its own there"
	done
	# A folder with anything else in it is not ours: `start` marks the one that it makes.
	if [ -f "$dir/.try" ] && [ ! -s "$dir/.try" ]; then
		die "$dir has the empty .try of an older try.sh: stop its Pi (pi-roam stop --dir \"$dir\") and delete the folder, or choose another TRY_DIR"
	fi
	[ ! -e "$dir" ] || marked || [ -z "$(ls -A "$dir")" ] || die "$dir is not a folder of try.sh: choose another TRY_DIR"
}

# Refuses when the test Pi's folder is in, or holds, a folder of the Pi whose `pi-roam paths --json` is given.
refuse_folders() {
	for key in config data state cache; do
		live=$(printf %s "$1" | value "$key")
		[ -n "$live" ] || die "pi-roam does not name the $key folder of the live Pi"
		family=$(realpath -m -- "$live/../..")
		case $dir/ in
		"$(realpath -m -- "$live")"/* | "$family"/*) die "$dir belongs to the live Pi ($key)" ;;
		esac
		case $family/ in
		"$dir"/*) die "$dir holds the $key folder of the live Pi" ;;
		esac
	done
}

marked() {
	[ -f "$dir/.try" ] && [ "$(cat "$dir/.try")" = "$mark" ]
}

# The port goes into the test Pi's own pi.json: `--port` counts for one start only, and a restart would take another one.
# It is written beside the old one and renamed: an interrupt leaves a whole file. Pi Roam also takes comments in this file;
# this script does not, because it would lose them.
# shellcheck disable=SC2016
declare_port() {
	"$node/node" -e '
		const { existsSync, readFileSync, renameSync, writeFileSync } = require("node:fs");
		const [file, port] = process.argv.slice(1);
		let config = {};
		try {
			if (existsSync(file)) config = JSON.parse(readFileSync(file, "utf8"));
			if (config === null || typeof config !== "object" || Array.isArray(config)) throw new Error("no object");
		} catch {
			console.error(`try.sh: ${file} is not a plain JSON object (empty, cut off or with comments): correct it, or delete it`);
			process.exit(1);
		}
		const next = `${file}.${process.pid}`;
		writeFileSync(next, `${JSON.stringify({ ...config, port: Number(port) }, null, "\t")}\n`, { mode: 0o600, flag: "wx" });
		renameSync(next, file);
	' "$dir/pi.json" "$port"
}

running() {
	marked && roam status --dir "$dir" >/dev/null 2>&1
}

start() {
	[ $# -gt 0 ] || for manifest in "$here"/*/plugin.json; do
		set -- "$@" "$(basename "$(dirname "$manifest")")"
	done
	for plugin; do
		[ -f "$here/$plugin/plugin.json" ] || die "no plugin: $here/$plugin"
	done
	running && die "it runs already: stop it first, or use link"
	if listens "$port"; then
		# After an interrupted start our own Pi can listen there before it is ready. Only "not running" means another program.
		case $(roam status --dir "$dir" 2>/dev/null || true) in
		"not running"*) die "port $port is in use by another program: choose another TRY_PORT" ;;
		*) die "port $port is in use, and the test Pi in $dir runs but is not ready: run stop first" ;;
		esac
	fi
	mkdir -p "$dir"
	chmod 700 "$dir"
	marked || echo "$mark" >"$dir/.try"
	declare_port
	rm -f "$dir/start.out"
	roam start --dir "$dir" >"$dir/start.out" 2>&1 || {
		shown <"$dir/start.out" >&2
		die "the test Pi did not start; its log is in $dir/logs"
	}
	rm -f "$dir/start.out"
	failed=
	for plugin; do
		roam plugin install "$here/$plugin" --yes --dir "$dir" || failed="$failed $plugin"
	done
	link
	[ -z "$failed" ] || die "not installed:$failed (the test Pi runs)"
}

link() {
	running || die "it does not run: use start"
	roam start --dir "$dir"
}

command=${1:-}
[ $# -eq 0 ] || shift
case $command in
start | link | stop | pi) ;;
*)
	sed -n '2,7p' "$0" | cut -c3- >&2
	exit 1
	;;
esac
[ -x "$release/pi-roam" ] || die "no local release (docs/branches.md says how to make one): $release"
[ -x "$node/node" ] || die "no node in $node: put Node 26.15.1 or newer into PATH, or name its folder in TRY_NODE"
"$node/node" -e 'const [a, b, c] = process.versions.node.split(".").map(Number); process.exit(a > 26 || (a === 26 && (b > 15 || (b === 15 && c >= 1))) ? 0 : 1)' ||
	die "Node 26.15.1 or newer is required, and $node/node is $("$node/node" --version): name the folder of a newer one in TRY_NODE"
refuse_live
case $command in
start) start "$@" ;;
link) link ;;
stop)
	marked || die "no test Pi in $dir"
	roam stop --dir "$dir"
	;;
pi)
	marked || die "no test Pi in $dir"
	for word; do
		case $word in --dir* | --pi* | --port*) die "$word: this command is for the test Pi only" ;; esac
	done
	roam "$@" --dir "$dir"
	;;
esac
