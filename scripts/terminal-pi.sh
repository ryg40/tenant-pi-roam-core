#!/bin/sh
# terminal-pi of tenant-pi-roam: the command `pi` of the core edition (docs/branches.md, "Pi for the terminal").
# scripts/fork-build.sh puts it as "pi" into the package of Pi, beside dist/. It starts Pi with the Node of Pi Roam.
# Another `pi` on PATH always wins, also one that the person installs later. The line above tells it from this one.
set -euf
IFS=:
for folder in $PATH; do
	other=$folder/pi
	[ -f "$other" ] && [ -x "$other" ] || continue
	head -c 200 "$other" | LC_ALL=C grep -q 'terminal-pi of tenant-pi-roam' || exec "$other" "$@"
done
unset IFS
self=$0
while [ -L "$self" ]; do
	target=$(readlink "$self")
	case $target in /*) self=$target ;; *) self=$(dirname "$self")/$target ;; esac
done
# The real folder of the build: a Pi that runs keeps its files when an update moves the link "current".
package=$(CDPATH='' cd -P "$(dirname "$self")" && pwd)
build=${package%/node_modules/*}
# The Mac app has Node beside the folder of Pi Roam, each other install has it inside.
node=$build/node/bin/node
[ -x "$node" ] || node=${build%/*}/node/bin/node
exec "$node" "$package/dist/bundle/cli.js" "$@"
