#!/bin/sh
# Checks and tests one plugin of this folder against a local release of this repository:
#   sh plugins-local/check.sh <plugin folder name> <release folder>
# It works on a copy in a temporary folder. Two things are in the copy only: the release's file paths in package.json,
# and biome.json, because the linter at the root of this repository refuses a second root configuration below it.
set -eu

here=$(cd "$(dirname "$0")" && pwd)
plugin=${1:?usage: check.sh <plugin folder name> <release folder>}
release=${2:?usage: check.sh <plugin folder name> <release folder>}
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
npm test
