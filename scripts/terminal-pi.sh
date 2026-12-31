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
# A Pi in a terminal of hc gets the extension for its chat, from sharedPath() in plugins-local/hc-start/pi-extension.ts.
case ${XDG_DATA_HOME-} in /*) chat=$XDG_DATA_HOME ;; *) chat=${HOME-}/.local/share ;; esac
chat=$chat/tenant.hc-start/pi-chat.ts
case ${1-} in # Pi takes a command only as its first argument, also behind --agent-dir.
	auth | config | install | list | mcp | remove | uninstall | update | --agent-dir) ;;
	*)
		# Only the file that the plugin wrote (OURS there): an extension that does not load would stop Pi.
		if [ -n "${HC_TERMINAL_ID-}" ] && [ ! -L "$chat" ] && [ -f "$chat" ] && [ -r "$chat" ] &&
			IFS= read -r first <"$chat" &&
			[ "$first" = '// Pi Roam (plugin tenant.hc-start) writes this file at each start.' ]; then
			set -- --extension "$chat" "$@"
		fi
		;;
esac
exec "$node" "$package/dist/bundle/cli.js" "$@"
