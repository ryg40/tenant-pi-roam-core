#!/bin/sh
# Checks and tests one plugin of this folder against a local release of this repository:
#   sh plugins-local/check.sh <plugin folder name> <release folder>
# It works on a copy in a temporary folder. Two things are in the copy only: the release's file paths in package.json,
# and biome.json, because the linter at the root of this repository refuses a second root configuration below it.
#
# Its tests may use 6 GB of memory, without swap: a failed test can otherwise take all memory of the computer.
# Node runs the test files side by side, so more cores need more: hc-window took 4.2 GB with 16 cores, 1.9 GB with 4.
# PLUGIN_TEST_MEMORY=8G gives them another limit. It needs systemd; elsewhere the tests run without a limit, and it says so.
# When this script already runs with a limit, its tests stay in it; only a smaller PLUGIN_TEST_MEMORY gives them their own.
set -eu

here=$(cd "$(dirname "$0")" && pwd)
plugin=${1:?usage: check.sh <plugin folder name> <release folder>}
release=${2:?usage: check.sh <plugin folder name> <release folder>}
memory=${PLUGIN_TEST_MEMORY:-6G}
printf '%s\n' "$memory" | grep -Eqx '[1-9][0-9]*[MGT]' || { echo "PLUGIN_TEST_MEMORY: a number with M, G or T, not $memory" >&2; exit 1; }
[ -f "$here/$plugin/plugin.json" ] || { echo "no plugin: $here/$plugin" >&2; exit 1; }
tarballs=$(cd "$release/tarballs" && pwd) || { echo "no local release (npm run release:roam:local): $release" >&2; exit 1; }

root=$(mktemp -d)
trap 'rm -rf "$root"' EXIT
trap 'exit 1' INT TERM
# One level deeper: directly in a folder of /tmp, Node 26.15.1 ended about 1 of 6 test runs with SIGSEGV, here none of 68.
work=$root/work
mkdir "$work"
cp -R "$here/$plugin/." "$work"
rm -rf "$work/node_modules"

cd "$work"
node - "$tarballs" <<'JS'
const { readdirSync, readFileSync, writeFileSync } = require("node:fs");
const tarballs = process.argv[2];
const manifest = JSON.parse(readFileSync("package.json", "utf8"));
const specs = {};
for (const file of readdirSync(tarballs)) {
	const [, name] = /^earendil-works-(.+)-\d+\.\d+\.\d+.*\.tgz$/.exec(file) ?? [];
	if (name !== undefined) specs[`@earendil-works/${name}`] = `file:${tarballs}/${file}`;
}
const { "@earendil-works/pi-roam": roam, ...overrides } = specs;
if (roam === undefined) throw new Error(`no pi-roam tarball in ${tarballs}`);
manifest.devDependencies = { ...manifest.devDependencies, "@earendil-works/pi-roam": roam };
// A plugin may have overrides of its own; the release's packages win. A direct dependency of the plugin on one of these
// packages ends here with EOVERRIDE: host packages do not belong into "dependencies" (writing-plugins.md, section 8).
manifest.overrides = { ...manifest.overrides, ...overrides };
writeFileSync("package.json", `${JSON.stringify(manifest, null, "\t")}\n`);
JS

echo '{ "root": true, "extends": ["@earendil-works/pi-roam/biome.plugin.json"] }' >biome.json
npm install --ignore-scripts --no-audit --no-fund
npm run check

# Runs a command with the limit: as root in the system's systemd, else in that of the user.
limited() {
	if [ "$(id -u)" = 0 ]; then of=--system; else of=--user; fi
	systemd-run "$of" --scope --quiet --no-ask-password -p "MemoryMax=$memory" -p MemorySwapMax=0 "$@"
}
# The smallest limit of this script's cgroup and its parents, in MB; nothing without one. In a new scope the tests leave it.
caller_limit() {
	dir=/sys/fs/cgroup$(sed -n 's/^0:://p' /proc/self/cgroup 2>/dev/null) || return 0
	least=
	while :; do
		max=max
		[ ! -r "$dir/memory.max" ] || read -r max <"$dir/memory.max"
		if [ "$max" != max ]; then
			max=$((max / 1048576))
			[ -n "$least" ] && [ "$least" -le "$max" ] || least=$max
		fi
		[ "$dir" != /sys/fs/cgroup ] || break
		dir=${dir%/*}
	done
	echo "$least"
}
# Whether PLUGIN_TEST_MEMORY is set and smaller than the caller's limit.
asks_less() {
	[ -n "${PLUGIN_TEST_MEMORY:-}" ] || return 1
	case $memory in
	*M) factor=1 ;;
	*G) factor=1024 ;;
	*T) factor=1048576 ;;
	esac
	[ $((${memory%?} * factor)) -lt "$caller" ]
}
caller=$(caller_limit)
if [ -n "$caller" ] && ! asks_less; then
	echo "tests: memory limit of the caller (${caller}M)"
	npm test
# systemd-run can be there and give no limit (a container, a user without the memory controller): ask the kernel.
elif limited sh -c 'read -r max <"/sys/fs/cgroup$(sed -n "s/^0:://p" /proc/self/cgroup)/memory.max" && [ "$max" != max ]' >/dev/null 2>&1; then
	echo "tests: memory limit $memory (systemd-run)"
	limited npm test
elif [ -n "$caller" ]; then
	echo "tests: memory limit of the caller (${caller}M; systemd-run gives none here, or not with $memory)"
	npm test
else
	echo "tests: no memory limit (systemd-run gives none here, or not with $memory)"
	npm test
fi
