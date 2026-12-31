# The core edition

This page lists what the core edition has built in, what is off in it, and which files in `scripts/editions/` decide that. [Editions](branches.md#editions) says how it differs from the full edition. If you start Pi Roam with `--pi` or `--dir`, use the same option on each `pi-roam` command of this page.

## Files that decide

| File in `scripts/editions/` | Holds |
| --- | --- |
| `local-only.txt` | The paths that leave both editions. A path that does not exist is no fault |
| `core.txt` | The paths that leave the core. A line `<path> <- <core path>` is a swap: in the core, the first file has the content of the second, and the second is gone |
| `core-in.txt` | The plugins of `plugins-local/` that are built into the core |
| `core-off.txt` | The built-in plugins that are off in the core |
| `core-allow.txt` | Reviewed findings, each with its reason |
| `core-words.txt` | Patterns for the names of the two programs that the core leaves out |
| `core-names.txt` | Patterns for other names that the core must not have. Only the full edition has this file |
| `edition` | The word `core`. `promote.sh` writes it into each core tree. By it the build and the install know a core release, and `promote.sh` refuses to reduce the tree again |

A path is a file, or a folder with `/` at its end.

`promote.sh` also changes these texts in the core:

- `core.txt` ends before the line `# Only in the list of the full edition.`
- The table [Local plugins](branches.md#local-plugins) loses each row with the edition `full`.
- `plugins-local/README.md` loses each row whose first cell ends with `†`, and the sentence that explains this mark.

## Pages about the project

`README.md`, `CONTRIBUTING.md`, and `SECURITY.md` of the core come from `README.core.md`, `CONTRIBUTING.core.md`, and `SECURITY.core.md`. The full edition keeps those of upstream. The pages in `docs/` that describe the core are in both editions. An install of the core has all pages of `docs/` of its release, beside the guides of Pi, so no page may have the name of one in `packages/coding-agent/docs/`. The links to `README.md` lead to the page of the core only in a release. Write no name and no address of a person into them.

## Built-in plugins

The plugins of `core-in.txt` are part of Pi Roam in the core. Each Pi has them at its first start, also in `Pi Roam Core.app`, and an update of Pi Roam updates them.

- **Source.** It stays in `plugins-local/`. During a build, `fork-build.sh` copies each plugin to `apps/roam/plugins/tenant-<name>/`, without its tests, its `package.json`, and its version. Git ignores these folders. A build stops when one is there already, because Pi Roam would ship it.
- **Version.** Pi Roam shows its own version for them.
- **Name.** It stays `tenant.<name>`, so the data, the configuration file, and the switch are the same for an installed copy and a built-in one.
- **An installed copy.** Pi Roam runs its built-in copy and shows yours as `shadowed` on the Plugins page. You can leave yours where it is. The install keeps its folder, because the build before needs it.
- **What it needs.** A page of `artifacts`, `configuratr`, `docsite`, `quota`, or `servr` has an entry only when [the plugin finds what it needs](plugins.md#pages-that-wait-for-tenant-pi).
- **The switch.** It stays as you set it. If you never set it, a plugin of `core-off.txt` stays on while your installed copy is there. Before you remove that copy, run `pi-roam plugin on tenant.<name>`. Otherwise the plugin goes off.

## Parts that are off

These parts are in the core and off. A person can switch each one on. Parts of upstream stay in the tree, so a sync has no conflict because of them.

| Part | What switches it off | How you switch it on |
| --- | --- | --- |
| Drawing canvas | `core-off.txt` | `pi-roam plugin on pi.canvas`, or the Plugins page |
| Port forwards | `core-off.txt` | `pi-roam plugin on pi.ports`. No forward opens, because without Radius no plugin of this fork carries one |
| Languages other than English | `core-off.txt` | `pi-roam plugin on pi.translations` |
| The two plugins for Jira | `core-off.txt` | `pi-roam plugin on tenant.jira-board tenant.issues-to-jira`, or the Plugins page. `issues-to-jira` needs `jira-board` |
| The tools with which an agent installs, makes, switches, and applies plugins, or restarts the server | The swap of `apps/roam/plugins/control/seeded-off.ts` | **Global Settings → Agent tools → Plugin tools**, with a switch for each tool |
| The question for a newer version of upstream, at each start of Pi in the terminal | The swap of `packages/coding-agent/src/utils/upstream-updates.ts` | `PI_SKIP_VERSION_CHECK=0` |
| The install of upstream by `pi update` in the terminal | The same swap | A command of your own in `PI_SELF_UPDATE_COMMAND` |
| The commands of `pi-env` that contact Radius | The install | [The program pi-env](radius.md#the-program-pi-env) says how to reach the program |

- For `core-off.txt`, `promote.sh` writes `"default": "off"` into the manifest of the plugin. The switch of a person and `plugins.on` in `pi.json` are stronger. If a manifest has a `default` already, `promote.sh` refuses, and you must decide again.
- The switches of the plugin tools count only for a new Pi. A Pi that has them, for example from the full edition, keeps what they say.
- When upstream adds a tool, `npm run check` fails until `seeded-off.core.ts` names it as off or on.
- Only the tools are off. An agent with a shell can still run `pi-roam plugin install`.
