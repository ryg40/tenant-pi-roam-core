# Branches, upstream sync, build and install

This repository is a fork of Pi (`https://github.com/earendil-works/pi`), made to change Pi and Pi Roam (`apps/roam`) and still take upstream releases.

There are two kinds of checkout. The **development repository** has the branch `local-dev` with the whole history. A **release** has one branch of snapshots, `portable` or `portable-core`, and no `local-dev`. With a release you need only [Local plugins](#local-plugins) and [Build and install](#build-and-install). The other sections say how the fork is developed and how a release is made.

[remotes.md](remotes.md) describes the remotes. [secret-handling.md](secret-handling.md) describes the scan that guards each commit and push.

## Model

| Name | Kind | Holds | Rule |
| --- | --- | --- | --- |
| `upstream` | remote | Upstream Pi. | Fetch only, one release tag at a time with `scripts/fetch-upstream.sh`. The push URL is `DISABLED`. |
| `origin` | remote | The repository from which you cloned. For development, the private one with `local-dev` as its default branch. | Development pushes there. |
| `local-dev` | branch | Upstream history plus every local change. | Integration, builds and installs. Host values stay in the ignored folder `.local/`. |
| `topic/<name>` | branch | One bounded change. | Short-lived; merge into `local-dev` with `--no-ff`, then delete. |
| `sync/<tag>` | branch | The merge of one upstream tag. | Short-lived; merge into `local-dev` with `--no-ff`, then delete. |
| `portable`, `portable-vX.Y.Z` | branch, tag | The full edition: snapshots of `local-dev` without its history and without the paths of `scripts/editions/local-only.txt`. | Only `scripts/promote.sh` makes them, started by a person. |
| `portable-core`, `core-vX.Y.Z` | branch, tag | The core edition: the same snapshots without the paths of `scripts/editions/core.txt`. | Only `scripts/promote.sh --edition core` makes them, started by a person. Nobody works on this branch. |
| `shared`, `shared-core` | remotes | The release repository of each edition. | Optional. `shared` takes only the full edition, `shared-core` only the core. |

Upstream tags live under `refs/upstream/tags/<tag>`, never under `refs/tags/`. `scripts/upstream-base` names the upstream tag that `local-dev` last merged.

A new clone for development needs two commands: `sh scripts/setup-remotes.sh` and `sh scripts/install-hooks.sh`. The hooks use `core.hooksPath`, so the upstream hooks in `.husky/` do not run in this fork. Run `npm run check` before a commit that changes code, as `AGENTS.md` says.

Put a worktree beside this folder (`../pi-roam-wt-<name>` or similar), not into `.local/`: the linter refuses a second root configuration inside the repository.

`npm run check` has no known failure at v1.12.0. `npm run hydrate:model-data` and `npm run build` take the live model catalog, and a test can name a model that this catalog no longer has: at v1.11.0 `packages/ai/test/providers.test.ts` failed so (TS2345). Then run `sh scripts/core-ci.sh model-data`, also after a build: it takes the catalog that `nix/model-catalog.json` names by its hash.

## Editions

One source branch, `local-dev`, gives two editions. Each has its own chain of snapshots, its own tags and its own remote.

| Edition | Holds | Refs | Remote |
| --- | --- | --- | --- |
| `full` | `local-dev` without the paths of `scripts/editions/local-only.txt`: Pi Roam and each other local plugin. | `portable`, `portable-vX.Y.Z` | `shared` |
| `core` | The same without the paths of `scripts/editions/core.txt`, for a reader outside: Pi Roam with the plugins of `core-in.txt` built in, the other plugins of the core as an archive, Pi for the terminal and hc. | `portable-core`, `core-vX.Y.Z` | `shared-core` |

The core must have no part that starts, lists or configures Claude Code or Antigravity CLI (`agy`), and none for their accounts, hooks and quotas. Pi keeps all its model providers, also Anthropic and Google.
In a plugin of `plugins-local/`, only `harnesses.ts` names these two. The core has the content of `harnesses.core.ts` in its place, and none of the files that only `harnesses.ts` imports. `HARNESSES.md` beside it says what the full edition has more. `core-allow.txt` names each place in the core that still holds one of the names, with the reason.

| File in `scripts/editions/` | Holds |
| --- | --- |
| `local-only.txt` | The paths that stay on `local-dev` and leave every snapshot (full and core): a file, or a folder with `/` at its end. A listed path may be absent from `local-dev`. |
| `core.txt` | The paths that leave the core: a file, or a folder with `/` at its end. A line `<path> <- <core path>` is a swap. |
| `core-off.txt` | The built-in plugins that are in the core and off there ([Off in the core](#off-in-the-core)). |
| `core-in.txt` | The plugins of `plugins-local/` that are built-in plugins of the core ([Plugins that the core has built in](#plugins-that-the-core-has-built-in)). |
| `core-allow.txt` | Reviewed findings, each with its reason. |
| `core-words.txt` | The names of the two harnesses, as patterns. |
| `core-names.txt` | Names that the core must not have, as patterns. Only the full edition has this file. |
| `edition` | The word `core`. Only a core tree has it, and `promote.sh` writes it. By it the build and the install know a checkout of a core release. |

### Promotion

Run it on a clean checkout of a branch other than the two snapshot branches. Without `--version` it is a dry run that writes nothing.

The checkout needs its own `.local/host-values.deny` ([secret-handling.md](secret-handling.md#deny-lists)), also for a dry run. Git ignores the file, so a new worktree does not have it: copy it from the main checkout.

```sh
sh scripts/promote.sh                                 # full: check only
sh scripts/promote.sh --edition core                  # core: check only
sh scripts/promote.sh --version X.Y.Z                 # full: write portable and portable-vX.Y.Z
sh scripts/promote.sh --edition core --version X.Y.Z  # core: write portable-core and core-vX.Y.Z
```

Both editions make the snapshot tree in a scratch repository, without the paths of `scripts/editions/local-only.txt`, and refuse a snapshot or pushed release history that still holds a listed path or `apps/roam-android/`. A core run also removes the paths of `scripts/editions/core.txt` and runs `scripts/edition-check.mjs` (which needs Node), before `scripts/scan.sh --level fail tree` scans the snapshot tree. Only after all checks pass does `promote.sh` write the branch and the tag. In `docs/branches.md` of the core it leaves out each row of the table "Local plugins" that says `full`.

In `plugins-local/README.md` of the core it leaves out each row whose first cell ends with `†`, and the sentence that explains the mark. It refuses when that sentence has other words, when a `†` is at another place, when a marked row is of a plugin that stays, and when another line has the folder name of a removed plugin. It knows only these names, so describe such a plugin only in its marked rows.

Before each core release, write its version into two pages. No script changes them:

- `README.core.md`: the clone command in "Install" and the section "New in core-vX.Y.Z".
- `docs/update.md`: the sentence that names the newest version and the one before it, and the warnings that name a version.

Each core commit has the line `Edition: core` in its message. The hook `pre-push` accepts only such commits for the core refs, and none of them for the full ones. To push a release, see [remotes.md](remotes.md#push-a-release).

`sh scripts/promote.sh --edition core --tree <new folder>` only makes and checks the core tree of `HEAD`, as a repository of one commit. In the development repository, `fork-build.sh` builds the core from it, so a build and a release have the same rules. A core tree is never reduced again: `promote.sh` refuses it as a source.

The check refuses a core snapshot when:

- it has no file `scripts/editions/edition` with the word `core`;
- an entry of the list matches no file;
- a swap has a side in a second line, sides in two folders, or a core file that some file names;
- a file of the core, under any name, has the content of the full file of a swap;
- a string in a kept code file starts with `./`, `../` or `plugins-local/` and names a removed file or folder: an import, or a path for `join`, `new URL` or `pluginFile`;
- a kept plugin names a removed plugin in `requires`;
- a plugin in the core has no row in the table "Local plugins", or a row with another edition than `core`; a removed plugin still has a row there;
- a file of the core, also one of upstream, names a removed plugin: its folder `plugins-local/<name>`, its name `tenant.<name>`, its configuration file, its title of two or more words, or a pattern of `core-names.txt`. In `local-only.txt` a line passes that is exactly a path entry of the same list in the source commit, without a blank: the push guard needs it in each snapshot. A comment and each other line there are read;
- a file of the core, also one of upstream, has text with the form of a secret (`secret-form`): a Google key, a private key with a body, or an HTTP Basic value. Push protection of GitHub refuses such text, also a made-up value of a test. The finding names the file, the line and the form, never the text. `core-allow.txt` has no exception for it: put the value together at run time;
- the manifest of a plugin of `core-off.txt` does not say `"default": "off"`;
- an entry of `core-allow.txt` matches no finding, for each kind but `names-harness`;
- a workflow is not one of the core ([CI of the core](#ci-of-the-core));
- a line of this fork has something that a reader outside must not get.

| Finding | Finds |
| --- | --- |
| `tracker-reference` | An entry of a private tracker: the word for an issue, a ticket or a pull request and a number, a word such as "fixes" with `#` and a number, a planning map with a number, or a decision with a letter code |
| `machine-path` | The home folder of the administrator or of a person, or the folder of the stacks of one host. Sample names such as `/home/me` and `/home/ada` are good |
| `host-record` | A record of work on one host: a word such as "observed", "checked" or "measured" with a date in one line, or a date with a phrase for one host |

These three read each file that this fork added, and in a file of upstream only the lines that upstream does not have. Write the lasting fact in place of the line. For an issue of upstream write `earendil-works/pi#<number>`, which is good. When the line is right as it is, add it to `core-allow.txt`: the finding ends with a code of the line, and that is the target of the entry. A changed line has another code and needs a new review.

A clone without the upstream base reads only `plugins-local/`. `sh scripts/core-ci.sh tree` fetches the base first and fails without it. The CI uses it.

The rules find a form, not a meaning. Read each new file for these, which no rule finds:

- a key of a tracker with a number and no word before it, for example `ABC-12`: many names of standards look the same;
- a name of a person, an account, a domain or a host. Put such a value into `.local/host-values.deny`;
- a date with a month as a word, or in another line than its word;
- a path of a computer outside of the folders above, and a file with a NUL byte.

So a new plugin that nobody listed stops the core, and does not go into it in silence. The check does not find a path that a program puts together from parts.

For a harness name, the target of an entry is the code of the line too. In a file that is about these names as a whole, it can be the pattern of `core-words.txt`: then no later use of the name in that file is reported.

It reports, without refusing, an entry of `core-allow.txt` for `names-harness` that matches no finding, a kept file that names a removed file of its own plugin without `./`, and each harness name in `plugins-local/` and in the files that this fork added. It never reads an upstream file for this. Run it alone for a tree that you made: `node scripts/edition-check.mjs <tree> --source local-dev`.

### Pages about the project

`README.md`, `CONTRIBUTING.md` and `SECURITY.md` of the core are its own: a swap takes them from `README.core.md`, `CONTRIBUTING.core.md` and `SECURITY.core.md`. The full edition keeps the pages of upstream. The pages `first-start.md`, `project-chats.md`, `plugins.md`, `update.md`, `remove.md`, `licenses.md` and `enterprise.md` in `docs/` describe the core, and both editions have them. Their links to `README.md` lead to the page of the core only in a release. Write no name and no address of a person into them.

### Off in the core

The core has these parts switched off. They stay in the tree, and a person can switch each one on. For the parts of upstream, a merge of a new version so has no conflict because of them.

| Part | How it is off | Switch it on |
| --- | --- | --- |
| Drawing canvas (`pi.canvas`) | `core-off.txt` | `pi-roam plugin on pi.canvas`, or the Plugins page |
| Port forwards (`pi.ports`) | `core-off.txt` | `pi-roam plugin on pi.ports`. Without Radius no plugin of this fork carries a forward, so none opens |
| The languages other than English (`pi.translations`) | `core-off.txt` | `pi-roam plugin on pi.translations` |
| The two plugins for Jira (`tenant.jira-board`, `tenant.issues-to-jira`): they show nothing of use before a person has set up Jira | `core-off.txt` | `pi-roam plugin on tenant.jira-board tenant.issues-to-jira`, or the Plugins page. `issues-to-jira` needs `jira-board` |
| The tools with which an agent installs, makes, switches and applies plugins, or restarts the server | The swap of `apps/roam/plugins/control/seeded-off.ts` | **Global Settings → Agent tools → Plugin tools**: a switch for each tool |
| The question of Pi in the terminal for a newer version of upstream, at each start | The swap of `packages/coding-agent/src/utils/upstream-updates.ts` | `PI_SKIP_VERSION_CHECK=0` |
| The install of upstream by `pi update` in the terminal. It refuses and asks no server | The same swap | A command of your own in `PI_SELF_UPDATE_COMMAND` |
| The commands of `pi-env` that contact Radius | `scripts/fork-install-host.sh` | See [The program pi-env](#the-program-pi-env) |

- For `core-off.txt`, `promote.sh` writes `"default": "off"` into the manifest of the plugin. The choice of a person and `plugins.on` in `pi.json` are stronger. The full edition has these plugins on.
- `promote.sh` refuses a folder of the list without a manifest, and a manifest that has a `default` of its own. Then upstream changed the plugin: look at the line again.
- The switches of the plugin tools count for a new Pi only. A Pi that has its "Plugin tools" already, for example one that ran the full edition, keeps what they say.
- `seeded-off.core.ts` names each switch as off or on. After a merge, `npm run check` fails when upstream has a new tool that is in neither list: decide there.
- Only the tools are off. An agent with a shell on this device can still run `pi-roam plugin install`, as each program of that user can.

### Plugins that the core has built in

In the core, the plugins of `scripts/editions/core-in.txt` are built-in plugins of Pi Roam: the window of hc and what it shows, the image editor (`mark-up`), Useful prompts, the Video Maker (`tutorial-maker`) and the two plugins for Jira. So each Pi has them at its first start, on Linux and in `Pi Roam Core.app`, and an update of Pi Roam updates them. In the full edition they are installed as each other plugin.

- **Where they are:** the source stays in `plugins-local/`. `fork-build.sh` copies each one to `apps/roam/plugins/tenant-<name>/` while it builds, without its tests, its `package.json` and its version, and removes the copy at its end. Git ignores these folders, so a build of each edition first refuses any `tenant-*` folder that is there: Pi Roam would ship it. The version that Pi Roam shows for them is its own.
- **Name:** it stays `tenant.<name>`. The data, the configuration file and the switch of a plugin belong to that name, so they are the same for an installed copy and a built-in one.
- **An installed copy of an older build:** Pi Roam runs its own copy and shows the other one as `shadowed` on the Plugins page. Nobody has to remove it. `fork-install.sh` keeps its folder, because the build before needs it.
- **On or off after such an update:** a switch that a person set stays. Without one, a plugin of `core-off.txt` stays on where a person had installed it, because the installed copy was on. It is off again when they remove that copy: before the removal, set the switch with `pi-roam plugin on tenant.<name>`.
- **A change to try:** `pi-roam plugin install` of such a folder is refused in an installed core, because Pi Roam has the plugin. Use `plugins-local/try.sh`: its local release has none of them built in.
- **One more:** add its folder to `core-in.txt`. It must work without a configuration file and import no package but those of Pi Roam.

### Add a plugin only for the full edition

A plugin that is of use to you only, or that must stay private, goes only into the full edition. The core does not name it.

1. Put the whole plugin into its own folder `plugins-local/<name>/`. No other plugin may import from it or name it in `requires`. Then it can leave with no change of another file.
2. Add the line `plugins-local/<name>/` to `scripts/editions/core.txt`, below the line `# Only in the list of the full edition.`
3. Add its row to the table "Local plugins" with the edition `full`. Mark its rows in `plugins-local/README.md` with `†` after the name.
4. Add its other names, for example the one of the program behind it, to `scripts/editions/core-names.txt`. A common word gives false alarms: leave it out, and look at the text yourself.
5. Commit, merge into `local-dev`, and run `sh scripts/promote.sh --edition core`.

After `promote.sh` did what the list says, it leaves the line `# Only in the list of the full edition.` and all below it out of the `core.txt` of the core. So a document about the full edition stands there too. A removed plugin above that line stops the core. The check reads the whole list from the source commit.

### Keep a plugin on local-dev

A plugin that must leave both editions stays on `local-dev` and in the builds from it.

1. Put it into its own folder, as in step 1 above.
2. Add the line `plugins-local/<name>/` to `scripts/editions/local-only.txt`, and none to `core.txt`.
3. Give it no row in the table "Local plugins" and none in `plugins-local/README.md`: a snapshot has these files too. The README in its folder describes it.

### Take a part of a plugin out of the core

A plugin has no conditional import: the build refuses `import()`. Use a swap for the code of Claude Code or Antigravity CLI:

1. Move that code into one file, for example `plugins-local/quota/harnesses.ts`. The other files import only this file.
2. Write `harnesses.core.ts` beside it with the same exports and none of the harness parts, for example an empty list. No file imports it, and it does not import `harnesses.ts`: put shared types into a third file.
3. Add the line `plugins-local/quota/harnesses.ts <- plugins-local/quota/harnesses.core.ts` to `core.txt`. In the core, the first file has the content of the second, and the second is gone. The full edition has both, so its type check and lint read both.
4. Add each file that only the harness parts need, such as their tests and their document `HARNESSES.md`, as a line of its own. Leave at least one test for the core.

A part that is a whole plugin, or a data file that the server reads only when it is there (`pluginFile`, `apps/roam/docs/plugins.md`), needs only its line in `core.txt`.

## CI of the core

The core has its own workflows, and none of upstream. `core.txt` removes each workflow of upstream, with the scripts that only they use. Each workflow of the core has a name `core-*.yml`, and the check refuses each other file in `.github/workflows/`. So a new workflow of upstream stops the core until `core.txt` has a line for it.

| Workflow | Job | What it does | Expected minutes |
| --- | --- | --- | --- |
| `core-checks.yml` | `checks`, Linux | The check of the core tree, the script tests of this fork, `npm run check`, a build, a start of the server with the plugins, and the check of each plugin | 10 to 15 |
| | `security`, Linux | The scan of the tree and of the whole chain with `scripts/scan.sh`, `zizmor` for the workflows, the signatures and the known vulnerabilities of the packages | 3 to 4 |
| | `macos` | The script tests of this fork with the shell programs of macOS. Not for a pull request | 1 to 2, which cost as 10 to 20 |
| `core-codeql.yml` | `analyze`, Linux | CodeQL, only while the repository is public. Else the job is skipped and costs nothing | 0 |

Expected, and not measured at GitHub: a release costs 23 to 39 minutes of the account, a pull request 13 to 19. GitHub rounds each job up to a whole minute.

- They run for a push to `portable-core`, which is the only branch that the push guard lets through, and for a pull request to it. The push of the tag has the same commit and starts no second run. In the repository of the full edition they do nothing.
- They use no secret, have read rights only, and leave no credential in the checkout. Actions are pinned to a commit, and the scanners to a checksum in `scripts/core-ci.sh`.
- GitHub has no code scanning for a private repository of a personal account, and the license of CodeQL excludes private code. When you make the repository public, the first scan starts by itself.
- `kit` is checked and tested, but not started with the server: it needs tenant-pi.
- The job `security` cannot know the values of your host, because `.local/host-values.deny` is not in the repository. `promote.sh` scans with them before the push.

Run a step by hand in a clean clone of the release, or in a tree of `promote.sh --tree`, with Node 26.15.1 or newer:

```sh
sh scripts/core-ci.sh tree
npm ci --ignore-scripts
sh scripts/core-ci.sh model-data
CI=1 npm run check
sh scripts/core-ci.sh release /tmp/core-release
sh scripts/core-ci.sh plugins /tmp/core-release
sh scripts/core-ci.sh server /tmp/core-release   # refuses while hc is on PATH
```

### Updates of the packages

`.github/dependabot.yml` asks for one grouped pull request a week for the actions, for npm and for Cargo. Do not merge one in the core repository: `portable-core` holds only snapshots, and the next one would undo the merge. Such a pull request is a notice, and its checks say whether the update works.

- An action, a scanner or a package of a plugin: change it on a topic branch of `local-dev`.
- A package of `packages/` or `apps/`: it comes with the next release of upstream ([Sync](#sync-an-upstream-release)). Do not wait for it when the update closes a vulnerability that this fork is open to: then change it on a topic branch, and add a row to the table below.

After the next release Dependabot closes the pull request, when the update is in it. Close the others by hand.

### First push to a new repository

Everything up to step 4 stays on this computer or in the settings of GitHub. `<account>/<repo>-core` is the new repository.

1. Make the core release from a clean checkout. `local-dev` must hold the change that you want to release.

   ```sh
   sh scripts/promote.sh --edition core                   # dry run, writes nothing
   sh scripts/promote.sh --edition core --version X.Y.Z   # writes portable-core and core-vX.Y.Z here
   ```

2. Let `gh` sign in for Git, with the right to push workflows. Without the scope `workflow`, GitHub refuses the push.

   ```sh
   gh auth refresh --hostname github.com --scopes workflow
   gh auth setup-git
   ```

3. Make the repository, private and **empty**: without a README, a license or a `.gitignore`. Then set it up before the first push, because the push starts the workflows.

   ```sh
   repo=<account>/<repo>-core
   gh repo create "$repo" --private --disable-wiki
   gh repo edit "$repo" --enable-projects=false --enable-auto-merge=false
   gh api -X PUT "repos/$repo/actions/permissions" -F enabled=true -f allowed_actions=selected -F sha_pinning_required=true
   gh api -X PUT "repos/$repo/actions/permissions/selected-actions" -F github_owned_allowed=true -F verified_allowed=false
   gh api -X PUT "repos/$repo/actions/permissions/workflow" -f default_workflow_permissions=read -F can_approve_pull_request_reviews=false
   gh api -X PUT "repos/$repo/vulnerability-alerts"
   ```

   The last line switches on the Dependabot alerts. Leave its security updates off: they make pull requests that nobody can merge there.

4. Make the remote, look at the plan, then push. The URL must be the HTTPS one: `promote.sh` refuses a URL with an `@`.

   ```sh
   SHARED_CORE_URL="https://github.com/$repo.git" sh scripts/setup-remotes.sh
   sh scripts/setup-remotes.sh --check
   sh scripts/promote.sh --edition core --tag core-vX.Y.Z --push shared-core --dry-run
   sh scripts/promote.sh --edition core --tag core-vX.Y.Z --push shared-core
   ```

5. Check the result. The first call must say `PRIVATE`, `portable-core` and `false`, the second `read`. The third call prints nothing when the alerts are on. Then wait for the green run. GitHub needs some seconds to make the run: when `gh run list` prints nothing, repeat it before the last call.

   ```sh
   gh repo view "$repo" --json visibility,defaultBranchRef,hasWikiEnabled --jq '.visibility, .defaultBranchRef.name, .hasWikiEnabled'
   gh api "repos/$repo/actions/permissions/workflow" --jq .default_workflow_permissions
   gh api "repos/$repo/vulnerability-alerts"
   run=$(gh run list --repo "$repo" --workflow core-checks.yml --limit 1 --json databaseId --jq '.[0].databaseId'); echo "$run"
   gh run watch --repo "$repo" --exit-status "$run"
   ```

For each later release, only steps 1 and 4 without `setup-remotes.sh` are needed. Dependabot has branches of its own in the repository then. `promote.sh` counts them and does not refuse them. It refuses another foreign branch after the push, and deletes nothing.

## Local changes to upstream files

| Path | Local change |
| --- | --- |
| `README.md` | The block at the top about this fork, and the section about the Google AI Ultra plan. |
| `CONTRIBUTING.md`, `README.md`, `SECURITY.md` | Only in the core: its own pages ([Pages about the project](#pages-about-the-project)). |
| `AGENTS.md` | The section "Documents", which sends each writer to [writing.md](writing.md). |
| `.gitignore` | The rules for `.local/` and for `apps/roam/plugins/tenant-*/` at the end. |
| `apps/roam/src/plugin-selection.ts`, `apps/roam/src/required-plugins.ts`, their tests, `apps/roam/docs/plugins.md` | A plugin that comes with Pi Roam runs also when a person installed another copy of it, and stays on when that copy was on. Upstream refuses both ([Plugins that the core has built in](#plugins-that-the-core-has-built-in)). A copy that the device policy brings is still refused. |
| `packages/coding-agent/src/core/client-identity.ts` | No Google sign-in client of upstream ([Terms of upstream](#terms-of-upstream)). A sync must not bring it back. |
| `apps/roam/src/api/v1/shared/providers.ts`, `apps/roam/docs/target-api.md`, `apps/roam/plugins/providers/` (`kinds.ts`, `provider-logos.ts`, `README.md`, `test/kinds.test.ts`; `test/google-ai-ultra.test.ts` is gone) | The same for Pi Roam: no copy of that client, and no model provider kind `google-ai-ultra`, which needs it. |
| `packages/coding-agent/src/core/model-runtime.ts` | `ModelRuntime.create` does not add the provider `google-ai-ultra`, which needs that client. |
| `packages/coding-agent/src/core/model-resolver.ts` | `findInitialModel` warns when the saved or default model is of `google-ai-ultra`, `radius` or a Radius gateway, also when another model works. |
| `packages/coding-agent/test/model-resolver.test.ts` | Tests for the two changes above. |
| `packages/coding-agent/docs/subscriptions.md` | The plan is marked as not in this build. |
| `packages/ai/src/providers/all.ts` | `builtinProviders` has no `radius` ([Radius](#radius)). |
| `packages/ai/src/providers/radius.ts` | No models come with the unused provider. |
| `packages/ai/catalog/sources/index.ts` | The model catalog does not ask Radius. |
| `packages/ai/src/models.generated.ts`, `packages/ai/src/providers/radius.models.ts` | Generated again without `radius`. The second file is gone. |
| `packages/coding-agent/src/core/model-config.ts` | `models.json`: a provider `radius`, or one with `oauth: "radius"`, is left out. `radiusGateways` keeps the ids for the warning; `isRadiusGateway` in `model-runtime.ts` reads them. |
| `packages/coding-agent/src/core/settings-manager.ts`, `settings-schema.ts` | `/share` always makes a gist. |
| `packages/coding-agent/src/core/slash-commands.ts`, `packages/coding-agent/src/cli/args.ts` | The texts of `/share`, `/bug` and `--help` do not name Radius. |
| `packages/coding-agent/src/extensions/mcp/config.ts`, `cli.ts` | The MCP server of Radius in an `mcp.json` is left out. `pi mcp add` says so. |
| `packages/coding-agent/src/modes/interactive/` (`bug-report.ts`, `interactive-mode.ts`, `components/settings-selector.ts`) | `/bug` writes a zip archive only. `/settings` has no share destination. |
| `packages/coding-agent/schemas/`, `packages/coding-agent/docs/` | Generated descriptions, one line at the top of six pages, and `PI_RADIUS_GATEWAY` marked as not used. |
| `apps/roam/plugins/coding/` (`contract.web.ts`, `coding-app.tsx`, `test/coding-screen.component.test.tsx`), `apps/roam/docs/ui-extension-points.md` | A plugin can show its own screen beside the rail at an address Coding doesn't use (`CodingScreen`). Without one Coding shows the start composer. |
| `apps/roam/plugins/package.json` | The discovery of built-in plugins leaves out the folder `radius`. |
| `apps/roam/plugins/home/` (`start-app.tsx` with its test (new), `contract.ts`, `contract.web.ts`, `home-app.tsx`, `home-parts.tsx`, `offer.ts` and `offer.core.ts` (new), `server.ts`, `web.tsx`, `README.md`, `test/server.test.ts`), `apps/roam/plugins/host-bridge/test/route.test.ts`, `apps/roam/test/things/default-app-object.test.ts`, `offerDefaultApp` in `apps/roam/src/things/` (`contract.server.ts`, `store.ts`, `tables.ts`), `apps/roam/docs/` (`apps.md`, `target-api.md`, `ui-extension-points.md`) | In the core, `/` opens the start app `pi.home.start`. It leads an owner past the first run to the window of hc, and each other person to Home. A Pi with Home as its default gets it one time, also when an owner chose Home. The full edition opens Home, as upstream (the swap of `offer.ts`). |
| `apps/roam/plugins/chrome/start-app.tsx`, `messages.ts`, `test/start-app.component.test.tsx`, `apps/roam/plugins/translations/catalogs/*/chrome.ts` | "Start app" in Preferences names the window of hc where the plugin gives it a title (the core), and says who lands there. |
| `apps/roam/plugins/providers/kinds.ts`, `provider-marks.tsx`, `web.tsx`, `apps/roam/plugins/things/test/add-thing.test.ts` | No model provider kind `radius`. `web.tsx` skips a preferred provider without a kind: `PREFERRED_PROVIDER_IDS` of upstream names `radius` first, and without the skip the plugin does not load in the page. |
| `apps/roam/plugins/providers/models-keeper.ts`, `messages.ts` | `models.json`: an entry `radius`, or one with `oauth: "radius"`, is refused with its reason, as in `model-config.ts`. |
| `apps/roam/plugins/backup/backup-settings.tsx`, `messages.ts` | No Radius row without a Radius account. A Pi whose target is still Radius reads that it has no backup. |
| `apps/roam/plugins/mcp/` (`own.ts`, `connection.ts`, `file-server.ts`, `sign-in-flow.ts`, `messages.ts`, `server-settings.tsx`) | `atRadius` in `own.ts` is the one check for a server at Radius: no connection and no sign-in, and its row says why. A server that signed in through a plugin that is gone is not contacted. |
| `apps/roam/plugins/translations/catalogs/*/` (`mcp.ts`, `backup.ts`, `providers.ts`) | The three new texts, `radiusLeftOut`, in each language. |
| `apps/roam/plugins/host-bridge/plugin.json` | The description does not name Radius. |
| `apps/roam/src/bin.ts`, `apps/roam/README.md`, `apps/roam/test/command.test.ts` | `pi-roam restore` has no Radius account and no `--radius`. `pi-roam login` gives the owner link only, and there is no `pi-roam logout`: both are about Radius in upstream. |
| `apps/roam/docs/base.md`, `apps/roam/docs/radius-sharing.md`, `apps/roam/plugins/backup/README.md`, `packages/ai/README.md` | The same in the docs. |
| Tests in `packages/ai/test/`, `packages/coding-agent/test/`, `apps/roam/test/` and `apps/roam/plugins/*/test/` | Cases that need the offer of Radius are gone, use another provider, or load the plugin by themselves. New cases have a `// Fork:` comment or name Radius. In a conflict, take the case of upstream and make this change again. |
| `apps/roam/plugins/control/contract.ts`, `seeded-off.ts`, `seeded-off.core.ts` | The plugin tools thing of a new Pi starts with the switches of `seeded-off.ts` off: none in the full edition ([Off in the core](#off-in-the-core)). |
| `apps/roam/plugins/control/test/agent-tools.test.ts`, `agent-e2e.test.ts` | The tests switch all plugin tools on for themselves, so they pass in a core tree too. |
| `apps/roam/src/excluded-names.ts` | The absence of `pi.radius` is no error, also for an object that waits for it (`parked_long`). |
| `apps/roam/src/api/v1/testing/` (`plugin-facet.ts`, `page-world.ts`) | The test tools can load the folder that is left out, for its own tests. |
| `packages/coding-agent/src/utils/version-check.ts`, `upstream-updates.ts`, `upstream-updates.core.ts`, `packages/coding-agent/src/package-manager-cli.ts`, `packages/coding-agent/test/version-check.test.ts`, `package-command-paths.test.ts`, `packages/coding-agent/docs/environment-variables.md`, `cli.md` | The core does not ask for a newer version of upstream at the start, and `pi update` does not install it ([Off in the core](#off-in-the-core)). |
| `packages/coding-agent/src/core/model-config.ts`, `apps/roam/plugins/providers/check-config.ts`, with their tests `model-resolver.test.ts` and `check-config.test.ts` | No provider with an address at Radius ([Radius](#radius)). |
| `packages/ai/src/utils/radius-address.ts` (new), `packages/ai/src/auth/resolve.ts`, `packages/ai/src/models.ts`, `packages/ai/src/auth/oauth/github-copilot.ts`, `packages/ai/src/api/azure-openai-config.ts`, `packages/ai/src/api/bedrock-converse-stream.ts` | No sign-in and no endpoint of a model provider with an address at Radius ([Radius](#radius)). |
| `packages/coding-agent/src/core/http-dispatcher.ts`, `apps/roam/src/api/v1/shared/providers.ts` | They put the check on each request that goes out in place, with `guardRadiusRequests`. |
| `scripts/check-entry-graphs.mjs` | The entry `./models` of `packages/ai` may reach 21 files, for `radius-address.ts`. |
| `packages/coding-agent/docs/providers.md`, the `README.md` of these plugins in `apps/roam/plugins/`: `auth`, `backup`, `chrome`, `coding`, `environments`, `home`, `host-bridge`, `mcp`, `ports`, `providers`, `public-address`, `search`, `secrets`, `sign-in`, `things` | The note that Radius is not in this build, and no section that tells how to use it. `auth` also does not name the Google AI Ultra plan. Pi Roam shows these pages in its help. |
| `packages/coding-agent/docs/extensions.md`, `packages/coding-agent/docs/tui.md`, `packages/coding-agent/examples/extensions/README.md` | The example `doom-overlay/` links to the repository of upstream, because the core leaves it out (`scripts/editions/core.txt`). |
| `packages/ai/test/google-vertex-api-key-resolution.test.ts` | The Google key of the tests is made at run time. This row and the next have one reason: push protection of GitHub refuses text with the form of a secret. `scripts/edition-check.mjs` finds it when a sync brings it back. |
| `packages/env/daemon/src/http/proxy.rs` | Only in the test module: the HTTP Basic value is in two parts. `scripts/fork-build.sh` undoes this one change and then compares the whole file. A second change in this file stops the build. |
| `packages/env/src/connection.ts` | The option `env` for a daemon that Node starts: a session does not get the variables with the keys of the plugins. The daemon of this computer leaves out, at its start, the key variables that running plugins have declared by then. A variable that is declared later stays in it until its next start. No message to the daemon is different. `scripts/fork-build.sh` accepts this one version by its hash, `connection_read`. Another change in this file stops the build: read it, and only when it changes no message to the daemon, put the new hash there. |
| `packages/ai/test/data/json-test-suite.json` | A blank after the eighth character of three base64 values. The decoder skips it, so the documents are the same. This row, the next one and the one of `archive.jsonl` have one reason: scanners with their standard rules refuse text with the form of a secret. `scripts/scan.sh` finds such text in the tree. |
| `packages/chord/test/node/http/upgrades.test.ts`, `apps/roam/test/server-listen-host.test.ts` | The sample WebSocket key of RFC 6455 is made at run time from its text. |
| `apps/roam/plugins/things/test/invite-host.test.ts` | The words "PRIVATE KEY" around the key of the test certificate are put in at run time. The reason is the one of the Google key above. |
| `packages/chord/test/schema/stored/archive.jsonl` | The three run ids end with zeros. They have the same form and order, and nothing compares them with those in `store.db`. `write-stored.ts` makes random ids: change them again after a new run of it. |
| `packages/tui`, `packages/coding-agent`, `packages/agent`, `packages/ai`, `packages/env`, `packages/evals`, `apps/roam/src`, `apps/roam/plugins/` (`html-widgets`, `prompt`, `ssh`, `terminals`, `transcript`, and `terminals.ts` in `translations/catalogs/*/`) | How text is read and shown, with its tests. In a sync, compare these folders with the release before and keep the version of this fork. |
| `packages/chord/src/node/plugins/` (`install.ts`, `stack.ts`), `packages/coding-agent/src/core/` (`package-manager.ts`, `prompt-templates.ts`), with their tests | How a stack line, a git address, an npm source and a prompt template are read. In a sync, compare these files with the release before and keep the version of this fork. |
| `packages/ai/src/auth/oauth/openai-chatgpt.ts`, `packages/ai/test/openai-chatgpt-oauth.test.ts` | An error ends the sign-in only when it has the `state` of that sign-in. |
| `apps/roam/src/own-unit.ts` (new), `apps/roam/src/supervisor.ts`, `apps/roam/src/bin.ts` (the row `unit` of the status), `apps/roam/plugins/runner/worker-process.ts`, `apps/roam/plugins/environments/local-mode.ts`, with the tests `own-unit.test.ts` (new), `worker-process.test.ts` (new), `supervisor.test.ts` and `local-mode.test.ts`, `apps/roam/docs/base.md` | The server can run in a systemd service of its own, and agents' commands get a higher kill priority than the server where the system allows it. |
| `packages/env/src/paths.ts`, `packages/env/src/index.ts`, `apps/roam/src/files.ts`, with their tests, `packages/env/docs/paths.md` | On macOS, `PI_ROAM_FAMILY=core` gives a Pi Roam its own folders and the default port 8861. `scripts/fork-build.sh` leaves the first two and their test out of its comparison with the daemons, which do not use them. |
| `apps/roam/src/family-command.ts`, `edition.ts`, `edition.core.ts` (new), `bin.ts`, `apps/roam/plugins/environments/` (`this-device.ts`, `kept-terminals.ts`), `apps/roam/plugins/shell-env/login-shell-env.ts` with its test, `apps/roam/test/family-command.test.ts` (new) | A Pi of the core app gives its agents, plugins and terminals its own `pi-roam` and `pi`, and reads the login shell with `PI_ROAM_FAMILY`. On macOS, the command of the full edition refuses to start or stop a Pi with `PI_ROAM_FAMILY=core`. |
| `apps/roam/scripts/install-pieces.ts` | The option `--add`: a package that the Pi Roam piece holds too ([Pi for the terminal](#pi-for-the-terminal)). |
| `apps/roam/src/family-command.ts` (`userProgramsLast`), `bin.ts` | The server has `~/.local/bin` at the end of its `PATH`, also when a service or an app starts it with a short one. So the plugins find `hc` and the programs of tenant-pi there. |
| `apps/roam/src/bin.ts` (`configuredCatalog`), `apps/roam/test/command.test.ts`, `apps/roam/docs/target-api.md`, `apps/roam/plugins/providers/README.md` | `PI_ROAM_MODEL_CATALOG=off` turns the live model lists off without an error in the log. In upstream only a bad value does that, with an error. |
| `apps/roam/src/bin.ts` (`serve`, `whichPi`), `apps/roam/test/command.test.ts`, `apps/roam/README.md`, `apps/roam/plugins/sign-in/README.md`, `apps/roam/docs/base.md` | `pi-roam server` prints an owner link only on a terminal. Otherwise, as in a service or a container without a terminal, it prints the login command. Upstream prints the link there too. |
| `apps/roam-mac/` (`Config/App.xcconfig`, `App/Info.plist`, `README.md`, `scripts/variant.sh`, `scripts/sign-app.sh`, `scripts/test/`, and in `PiKit/Sources/Pi/` the new `PiFamily.swift` with `Pi.swift`, `LoginEnvironment.swift`, `PiRoamCommand.swift` and `RuntimeCopies.swift`) | The variant `core` of the Mac app ([Pi Roam Core beside the full edition](#pi-roam-core-beside-the-full-edition)). |
| `apps/roam-mac/` (`App/Info.plist`, `App/PiApp.swift`, `README.md`; `PiKit/Sources/PiEnvAgent.swift` is gone) | The app does not run the Radius agent `pi-env agent`: no key `PiEnvAgent` and no start with `--pi-env-agent` ([The program pi-env](#the-program-pi-env)). A sync must not bring them back. |
| `apps/roam/src/plugin-kit/exports.ts`, `apps/roam/test/plugin-check.test.ts` | The plugin check reads a `$` in a file name as part of the name. |
| `apps/roam/plugins/terminals/` (`pointer-input.ts`, `keyboard-input.ts`, `screen.ts`, `row-drawing.ts`, `ghostty.ts`, `terminal-session.ts`, `terminal-view.tsx`, `terminals-pane.tsx`, `commands.ts`, `messages.ts` with its catalogs, `README.md`; `selection-hold.ts` is gone; plus the new files `selection-copy.ts`, `vt-selection.ts`, `selection-input.ts`, `browser-selection.ts`, `clipboard-write.ts`, `clipboard-read.ts`, `osc52.ts`, `copy-switch.ts`, `copy-strip.tsx`, `other-buttons.ts`, `terminal-menu.tsx`, `sent-files.tsx`, `platform.ts`, `links.ts`, `link-reading.ts`, `link-target.ts`, `link-strip.tsx`, `terminal-overlays.module.css`, `test/osc52.test.ts`, and `test/links-and-copy.page.tsx`, which `test/links-and-copy.test.ts` starts with the page test tool) | Copy and paste as in the Herdr app: the selection is libghostty's (over the history, on its text while output goes on), copied as it ends; its keys, a menu of the right button, the middle button on Linux, clipboard writes of programs (OSC 52), two switches, and pictures and files through `Files.attach` of `pi.files`. `vt-selection.ts`, `selection-input.ts` and `browser-selection.ts` are copies of those in `plugins-local/hc-terminal/engine/`: a repair goes into both. Also kept-pane hide/show cleanup of pointer, drag, touch and link state, and Ctrl, Shift or Cmd+click opening `http`/`https` web and OSC 8 links in a new tab after showing the real target, also for watchers (`access: "read"`). |
| `apps/roam/plugins/translations/catalogs/*/terminals.ts` | Translations of the new selection-copy and link-strip keys of `pi.terminals`. |
| `apps/roam/plugins/commands/contract.web.ts` | `/v1/web/commands` also exports the recording of a key and the comparison of two values of `pi.commands.keys`. The edit of the hotkeys in `hc-window` uses them. |
| `apps/roam/src/web/public/sw.js`, `apps/roam/test/service-worker.test.ts`, `apps/roam/test/mutations.ts` | The page, its files and its styles are answered first and stored after. A failed write changes no answer. |
| `packages/chord/src/surfaces/connection.ts`, `packages/chord/test/surfaces/connection.test.ts`, `packages/chord/test/surfaces/client.test.ts` | On a wake the page asks the server over the open link and replaces a link from which no frame came within 5 s. The first retry after a stable connection has no pause. "The connection loop" in `packages/chord/docs/design.md` and in `packages/chord/src/surfaces/README.md` still describes the rules before this change. |
| `packages/chord/src/link/channel.ts`, `packages/chord/test/link/channel.test.ts` | `pingLink`, the question that `connection.ts` asks. |
| `apps/roam/plugins/sessions/session-mention-web.ts`, `apps/roam/plugins/sessions/test/session-commands.test.tsx` | The palette waits 150 ms one time before it asks for the sessions, not after each key. |
| `apps/roam/src/api/v1/web/read-tracker.ts` | The read tracker is off in a normal page, and on in tests. `apps/roam/docs/page.md` ("Holds", "A member read and never used") still says that each page reports such a member; now only tests and a driven browser do. |
| `apps/roam/src/api/v1/testing-page.ts`, `apps/roam/src/api/v1/testing/page/`, `currentCase` in `apps/roam/src/api/v1/testing/waits.ts`, with their entry in `apps/roam/package.json`, `apps/roam/tsconfig.build.json`, `apps/roam/test/api-surface.test.ts`, the name `testing/page` in the lists of `apps/roam/src/install.ts`, `apps/roam/scripts/test-changes.ts` and `apps/roam/test/plugin-api-boundary.test.ts`, and the three packages `jsdom`, `@types/jsdom` and `@testing-library/user-event` | The page test tool `/v1/testing/page`, which upstream removed in 1.12.0. The page tests of `plugins-local/` need it. In a sync, keep these files and fit them to the API. Write new page tests with `/v1/testing/component` when they need no stand-in. |
| `apps/roam/src/server.ts`, `apps/roam/src/worker.ts`, `apps/roam/src/api/v1/testing/test-harness.ts` | The server and the session workers compress each JSON part above 16 KiB that gets smaller by it. The third file is the stand-in of the worker for tests. |
| `apps/roam/src/api/v1/web/text-editor.ts`, `text-editor-codemirror.ts` (new), `collab-text.ts`, `apps/roam/src/things/messages.ts`, `apps/roam/plugins/translations/catalogs/*/things.ts`, `apps/roam/docs/page.md`, `apps/roam/test/editor-graph.ts` (new), `apps/roam/test/build-release.test.ts`, `apps/roam/test/text-editor.test.ts` | `TextEditor` loads CodeMirror's editor view, commands and Markdown grammar in a lazy chunk on first use (warmed by `useCollabText` while the session opens, including in Markdown reading mode; `@codemirror/state` stays eager for `TextSession`/`TextClient`), showing read-only plain text while loading and a reload error line if loading fails. |
| `packages/chord/src/node/surfaces/published.ts`, `packages/chord/src/node/surfaces/README.md`, `packages/chord/test/node/surfaces/published.test.ts`, `page-scripts.ts` | The stylesheet of a plugin goes to the browser without its source map. The build still makes the map. |
| `packages/chord/src/node/surfaces/index.ts`, `apps/roam/src/server.ts` (`assetRoutes`), `apps/roam/test/assets.test.ts` | Chord exports `served`, and Pi Roam answers its fixed files with it: text files above 1 KiB of the types that Chord compresses, such as `/tokens.css` and the font stylesheets, go out with Brotli to a browser that accepts it. |
| `apps/roam/plugins/chrome/messages.ts`, `apps/roam/plugins/transcript/messages.ts` | The calls that make the texts are marked `/* @__PURE__ */`, so a plugin that imports something else from these plugins gets no copy of their texts. |
| `apps/roam/scripts/install-pieces.ts` (`DESIGN_FILE`), `apps/roam/docs/install.md` | The installer leaves out the 42 files `*.tokens.figma.json` of `@earendil-works/design-tokens` (1.9 MB). The package does not export them, and nothing reads them. |

Add a row for each new local change to an upstream file. A sync must keep it. A change that fits into a Pi Roam plugin causes no merge conflict: use a new folder in `apps/roam/plugins/`, or a plugin outside this repository.

## Sync an upstream release

1. List the releases, then fetch one.

   ```sh
   git ls-remote --tags --refs upstream 'v*' | sort -t/ -k3 -V | tail -5
   tag=v1.12.0
   sh scripts/fetch-upstream.sh "$tag"
   ```

2. Merge it on a sync branch.

   ```sh
   git switch -c "sync/$tag" local-dev
   git merge --no-ff --no-commit "refs/upstream/tags/$tag"
   ```

3. Resolve each conflict and keep the local changes of the table above.
4. Set the `tag` line of `scripts/upstream-base` to the new tag and commit. Compare the `archive` lines with the test databases of the new tree. Keep the `archive` and `hit` lines of files that upstream removed while the published history has these files: the history scan reads them. Then make the other `hit` lines again: the command leaves out the `hit` lines of removed files, so put those back.

   ```sh
   git rev-parse "refs/upstream/tags/$tag^{commit}"
   sh scripts/scan.sh baseline >.local/upstream-base.new
   mv .local/upstream-base.new scripts/upstream-base
   ```

5. Take the hashes of the installer and the pi-env daemons of upstream. Read what changed in the installer.

   ```sh
   sh scripts/pin-upstream-build.sh
   ```

6. Scan, commit, then check and test.

   ```sh
   sh scripts/scan.sh --level fail tree   # known findings: secret-handling.md
   git commit
   npm ci --ignore-scripts && npm run build && npm run check
   ```

7. Merge into `local-dev`, push, build and install.

   ```sh
   git switch local-dev
   git merge --no-ff "sync/$tag"
   git branch -d "sync/$tag"
   git push origin local-dev
   ```

## Local plugins

`plugins-local/` holds the Pi Roam plugins of this fork, one folder for each. Upstream has no such folder, so a merge of upstream does not touch it. `npm run check` does not check them. In the core, 18 of them are built into Pi Roam ([Plugins that the core has built in](#plugins-that-the-core-has-built-in)), and a build puts the remaining plugins into an archive of their own. A build of the full edition puts all plugins into that archive ([Build and install](#build-and-install)). Each plugin of the archive is installed on a Pi from its folder. The column "Edition" says where it goes: `core` is in both editions, `full` only in the full one ([Editions](#editions)).

| Plugin | Edition | What it does |
| --- | --- | --- |
| `hc-agents` | core | The hc agents of each machine by status, live, with links to the terminal and the chat of each. A look at a done agent marks it as seen. A sound and a notice when an agent needs you or is done |
| `quota` | core | What is left of each AI subscription, from the files of the quota rail, read only |
| `artifacts` | core | Artifactr: servr's own Artifactr page (list, gallery, previews, archive, restore, delete and download), Pi's isolated page viewer, and the Walkr sessions that wait. Its link shows how many pages the owner has not opened yet |
| `hc-chat` | core | Commandr: the chats of the hc agents, with a chat engine of its own: an inbox and each chat live, with text, a picture, answers and the stop of a turn; and the chat of a project in Coding |
| `hc-terminal` | core | A live hc terminal in a page, with keyboard, paste and size |
| `configuratr` | core | Configuratr: the setup of the agents of this machine: skills, extensions, roles, settings, accounts and more; what servr changes can be changed here |
| `owner-tasks` | core | The open tasks of each coordinator for the owner, with answers, from the full edition of tenant-pi; and notices for a new task, and a blocked or done agent |
| `kit` | core | The command rules, language rules, report form, skills and memory search of an installed tenant-pi in the sessions of Pi Roam; needs its configuration file before the install |
| `hc-start` | core | Starting an agent or a program in an hc terminal, and moving, renaming and closing terminals and tabs |
| `memory` | core | Memory: the memories of OpenViking by project and kind, with search and each memory, read only |
| `hc-files` | core | The folder of an hc terminal: its Git changes, files and prompts, read only |
| `bar` | core | The title bar in the look of servr: alarms first, the pages of servr in the groups "Live" and "Preview", and the rest behind one button Pages |
| `hc-roles` | core | The role models of a space, with favorites and the active account, a preview, and the start of a coordinator with them |
| `hc-window` | core | The spaces, tabs and splits of Herdr as one page, with live terminals and chats, in the layout that Herdr shares, and the pages of the header beside a coordinator; the team, a page with all agents of a space by role; and the projects in Coding, each with the chat of the agent that leads it |
| `todos` | core | The to-do list of each project, as a page and beside a session, with due dates, an import of a Herdr list, and a to-do as the draft of an agent's chat. |
| `notes` | core | One persistent Markdown note (`.local/NOTES.md`) for each project, shared across worktrees, with autosave and conflict checks. |
| `hc-machines` | core | The machines of hc: how each one is reached, its state, version and agents; connect one over SSH, rename it, forget it. |
| `phone-desk` | core | The routes for the phone app: the open questions of the agents, the agents, the answers pressed on the phone, and the chats of the coordinators, for owners only |
| `worktrees` | core | The Git worktrees of a project: their state, a new one, and remove for a clean one that nothing uses. |
| `issues-to-jira` | core | The open and the finished issues of your repositories with their Jira tickets: link one, or make a ticket by a press, with the text for its type from the settings of `jira-board`. Also an issue or a document from an open ticket |
| `jira-board` | core | A Jira board as a page: its real columns, moves by hand, new tickets, the details of a ticket and a session for it, a chat that proposes changes, and three prompts for a ticket: rewrite it, a first prompt for an agent, an architecture from several. With a demo that needs no Jira |
| `tutorial-maker` | core | Video Maker: the storyboard and the timeline of tutorial videos, for owners. Each video is a folder with its timeline, pictures and takes; a take that an agent writes there shows by itself |
| `servr` | core | Travelr (read only) and Walkr (see and answer) of servr, for owners only |
| `docsite` | core | Docsite-Internal: the documents of each repository on this computer as a tree with a search, Markdown and HTML, read only, for owners. One repository can hold the documents of operations for the others, for example those that `issues-to-jira` writes from tickets |
| `useful-prompts` | core | Prompts for an agent, to find by what the owner wants to happen, to rate with own stars, and to copy into a message, one or several together. The Prompt Builder makes one text of a request and the prompts that fit; a model of Pi names them after a press. It needs no other program |
| `mark-up` | core | Marks up a picture in the message box of `hc-chat` before it goes to an agent: cut, move, turn, mirror, box, arrow, words and crop |
| `torch-light` | core | The Torch colours and the typeface of servr for Pi Roam in light and dark mode, with a personal preference for each mode to switch back to Pi's own |
| `toasts` | core | Notifications from other plugins at the top right of every page, with auto-dismiss, pause on hover or focus, swipe to close and reduced motion |

Check, test and try a plugin with Node 26.15.1 or newer, with its `npm`, on `PATH`. The commands before the last one make a local release: a Pi Roam of this checkout, in the folder where `try.sh` looks for it. Make it again only after a change of `packages/` or `apps/roam`. The last command checks and tests one plugin. Its tests may use 6 GB of memory where systemd can set the limit; `PLUGIN_TEST_MEMORY=8G` gives them more. When the command itself already runs with a memory limit, the tests stay in that limit; a smaller `PLUGIN_TEST_MEMORY` still counts.

The release needs the pi-env daemons of all eight systems in `packages/env/bin/`, which Git ignores. `upstream-daemons.sh` puts them there new, each by its SHA-256 in `scripts/upstream-build`. They fit only while the daemon source here has no local change but the one in the test module of `packages/env/daemon/src/http/proxy.rs`.

Warning: the block writes over the release folder, which all checkouts of one user share. A test Pi that runs from it loses its program files. First stop each one with `sh plugins-local/try.sh stop`, with its `TRY_DIR` when it has one. Or give another folder in `release=` and the same one in `TRY_RELEASE` for `try.sh`.

```sh
npm ci --ignore-scripts
sh scripts/upstream-daemons.sh
release=~/.cache/tenant-pi-roam/plugin-dev/release
npm run hydrate:model-data && npm run build
npm run release:roam:local -- --out "$release" --force --skip-test
sh plugins-local/check.sh hc-agents "$release"
```

Install a plugin on the running Pi, load its changes, or take it off:

```sh
pi-roam plugin install "$PWD/plugins-local/jira-board"
pi-roam apply
pi-roam plugin remove "$PWD/plugins-local/jira-board"
```

- `sh plugins-local/try.sh start <plugin>...` starts a test Pi of its own with these plugins, apart from the running Pi. Without a name it takes all of them, also `kit`, which needs tenant-pi ([plugins-local/README.md](../plugins-local/README.md#try-it)).
- `sh plugins-local/try.sh link` prints a new sign-in link for one more browser.
- `sh plugins-local/try.sh stop` stops the test Pi and keeps its folder for the next start.

The Pi reads the folder in place. Keep the checkout on a branch that has the plugin. On a host without a checkout, use the folders that `fork-install.sh` unpacks.

## Terms of upstream

Upstream Pi has a Google sign-in client for the Google AI Ultra plan, and says that forks must register their own. This fork removed it, so neither the client ID nor the secret is in the tree, and neither Pi nor Pi Roam offers the plan. Upstream has the client in two files, one for Pi and one for Pi Roam. The other ways to use Google models stay.

- Pi warns a person whose saved or default model is of that plan, and takes another model. The stored sign-in stays until `/logout`.
- To offer the plan again, register your own client at Google. Then `ModelRuntime.create` adds `googleAiUltraProvider(<client>)` of `packages/ai` to its providers. Keep the secret out of the tree.

## Radius

Radius is a hosted service of the makers of Pi. This fork does not use it: Pi and Pi Roam do not offer, list or contact it, also not during a build. One program of upstream in the install has commands that contact it, and the core refuses them ([below](#the-program-pi-env)). The unused code stays in the tree, so an upstream sync merges with few conflicts. After a sync, look for new uses of `radius` and `DEFAULT_RADIUS_GATEWAY`.

- `RADIUS_API_KEY`, a stored sign-in, and a Radius gateway in `models.json` cause no request. The data stays in its files. For the gateway, `pi-roam config check` gives the reason while the Pi runs.
- A provider in `models.json` with an address at `radius.pi.dev`, or a model of it, is left out as a gateway is. The form of Pi Roam refuses this address.
- The same is true for an address that was stored before the update. Pi Roam sends no key and no request for such a provider, its page says why, and you can change the address there.
- Pi and Pi Roam refuse a sign-in that names an address at `radius.pi.dev`, before they renew it or send its key. This includes the company domain of GitHub Copilot and the address in its token.
- They also refuse such an endpoint for Azure (`AZURE_OPENAI_BASE_URL`) and Amazon Bedrock (`AWS_ENDPOINT_URL`), and Pi refuses it for `llama.cpp` (`LLAMA_BASE_URL`).
- Behind these checks, one check sees each request that Pi or Pi Roam sends with `fetch` or the built-in `WebSocket` through the global dispatcher of Node. This includes a redirect and a request of an extension. The code is in `packages/ai/src/utils/radius-address.ts`.
- The checks compare the host with `radius.pi.dev` and the names below it. The name in a path, in a list as `NO_PROXY` or in another text is no address, and is not refused.
- No MCP server at `radius.pi.dev` is contacted. Pi leaves it out of the list. Pi Roam keeps its row, with the reason, for a server in Settings and for one in an `mcp.json`. Pi Roam also does not contact a server whose sign-in came from the plugin `pi.radius`.
- Pi warns a person whose saved or default model is of Radius or of a Radius gateway, and takes another model. `pi auth logout radius` removes the sign-in.
- Pi Roam does not load the plugin `pi.radius`, and nobody can switch it on.
- A Pi that kept its backup at Radius has no backup now. Its Backup page says so. Choose a folder there. This build cannot restore an old backup at Radius.
- To use Radius again, undo the rows above that name it, then run `npm run generate:models`.

### What the Radius checks do not see

- A proxy. When `httpProxy`, `HTTPS_PROXY` or `HTTP_PROXY` names `radius.pi.dev`, Pi connects to it as the proxy for other addresses.
- A request with a dispatcher of its own, or after an extension replaced the global dispatcher.
- A script thread of code mode, and each other thread. It has its own global dispatcher.
- A package that does not use `fetch`: the sign-in requests of the AWS and Google libraries, and the HTTP client of an extension. The model requests to Amazon Bedrock have a check of their own.
- Other programs: `git`, `npm`, a shell command, SSH, a browser, an MCP server that runs as a program, or `pi-env`.
- Another name or an IP address that leads to the same server.

Each of these needs a setting, an extension or a command that names Radius. Block `radius.pi.dev` in your network when a contact must be impossible.

### The program pi-env

Pi Roam comes with the daemon `pi-env` of upstream, unchanged. Nothing in Pi or Pi Roam runs its commands `install`, `enroll` and `agent`, which contact `radius.pi.dev`.

- On macOS, `pi-env install` lets an app start the agent, with the permissions of that app, when the `Info.plist` of the app has the key `PiEnvAgent`. The apps of this fork do not have it. The app of upstream has it since 1.12.0.
- Did an app of upstream stand at the same path before, for example `/Applications/Pi Roam Dev.app`? Then an agent that was installed with it still starts that path, so our app opens again each time that it ends. Run `pi-env uninstall` ([Upgrade a computer that used Radius](#upgrade-a-computer-that-used-radius)).
- In the core, `fork-install.sh` puts a small launcher at the path of the daemon of the new build, `~/.local/share/pi/install/pi-env/<version>/pi-env-<system>/pi-env`. The launcher refuses these three commands and gives all others to the daemon. `status` and `uninstall` work, because an old enrollment needs them. `uninstall` contacts Radius one time when it finds an old enrollment.
- The daemon itself is in `daemon/` of the same version folder, and Pi Roam starts it there. A build finds it through two links: `pi-roam/<build>/pi-env`, and `bin` in its package `@earendil-works/pi-env`.
- `fork-install.sh` looks at the folder `pi-env/<version>` of the version that it installs, before and after the installer of upstream runs. The folder is right when each program has the SHA-256 in the build, each launcher is the one of the script, and nothing else is in it. A right folder stays as it is.
- It moves each other folder aside as a whole, to `pi-env/.aside-<version>.<letters>/<version>`, and prints this path. It deletes nothing there. Look at the folder, then delete it yourself. The removal of Pi Roam deletes it too, with the rest of the install folder.
- An update from an older core moves the folder aside one time, because that core had no launcher. A daemon that runs goes on.
- Before any change, it reads each link in the install folder. It stops at a link that no install has, at a file or a folder in the place of a link, at a name with a line break, and at a build without its Node or `pi-env`. In the folder of the build that it installs, the link `pi-env` must name the version of that build. It names the path and changes nothing. Move the path away, or the whole folder of that build, and run the install again.
- After the install it reads the links again. So the active build, and each other one whose link names this version of `pi-env`, reads the checked programs.
- The folder of another version is of an older build. It stays as it is, also without a launcher, and the installer of upstream deletes it when no build needs it. This build has no hash for its programs, so they are not checked. The install also keeps no record of the version that a previous or older build had. So it does not prove those builds: when their link `pi-env` names another version that is there, the install does not see it.
- These checks run during an install. A change after it stays until the next install.
- The launcher prevents a mistake. It does not stop a person or an agent that starts the file in `daemon/`, or the copy that Pi Roam puts on a computer over SSH. Block the name `radius.pi.dev` in your network when a contact must be impossible.
- The full edition has no launcher.

### Upgrade a computer that used Radius

Warning: a computer that was added to Radius stays connected after the upgrade. Its agent (`pi-env agent`) is a service of its own, and it gives sessions and port forwards of the computer to Radius. This build has no switch for it.

Before the upgrade, in the old Pi Roam:

1. Open **Global → Radius connection** and switch off **Add this device to Radius**. This removes the agent and takes the computer off the list at Radius.
2. On the same page, choose **Sign out of Radius**. After the upgrade, no page can delete the stored sign-in, and the old row cannot be removed.

After the upgrade, when the first step was not done, on each such computer. `fork-install.sh` prints these commands with their full paths when it finds the old enrollment (`agent.json`). It stops and removes nothing.

1. `pi-env status` shows whether the computer is enrolled and whether its service runs.
2. `pi-env uninstall` takes the computer off the list at Radius, then removes the service and its files. It contacts Radius one time for this.
3. `pi-env uninstall --force` is for the case that Radius does not answer. The computer then stays in the list at Radius.
4. `uninstall` prints `"uninstalled":true`, and the folder `env` is gone. `pi-env` was in that folder, so no later `pi-env status` can run.

`pi-env` is not on `PATH`: the installed agent is `~/.local/share/pi/env/bin/pi-env`, on macOS `~/Library/Application Support/Pi/env/bin/pi-env`, and `~/.pi/env/bin/pi-env` for an old enrollment.

## Build and install

```sh
sh scripts/setup-remotes.sh                 # one time in each clone: the build reads from the remote upstream
sh scripts/fork-build.sh                    # HEAD, for Linux and macOS
sh scripts/fork-install.sh local <host>...  # on this computer and on SSH hosts; leave out what you do not want
pi-roam                                     # start it, or on a host where a Pi runs: pi-roam restart
```

Warning: the first start of a build with 1.12 changes the search index, and an older build then deletes it. Before that start, copy the data folder of each Pi with the block in [Go back to the build before](#go-back-to-the-build-before).

In a checkout of a core release both scripts take the edition `core`, and there is no other one to build. In each other checkout they take `full`, and `--edition core` gives the core of the same commit:

```sh
sh scripts/fork-build.sh --edition core
sh scripts/fork-install.sh --edition core --home <folder> <host>
```

An upstream Pi Roam that is already on the host counts as the edition `full`. An install of `full` replaces it. An install of `core` over it is refused, until you give `--replace-edition` before the host. In a checkout of a core release: `sh scripts/fork-install.sh --replace-edition local`.

| Edition | Channel folder, here and on each host | Build number |
| --- | --- | --- |
| `full` | `~/.cache/tenant-pi-roam/channel` | the commit time of `HEAD` in UTC, to the minute |
| `core` | `~/.cache/tenant-pi-roam/channel-core` | the same with a `0` more at its end |

A channel folder holds the pieces of Pi Roam in `pi-roam/stable/` and the plugins of its edition in `plugins/`: one archive without tests, and `list` with the edition, the source commit, the SHA-256 of the archive and the names. In the core, `hc/` holds [the program hc](#the-program-hc) with its licenses and `install.sh`, and `list` has its SHA-256. A build replaces only these files there, and a build of the full edition does not touch `hc/`. The `sha` in the manifest of a core build is the commit of the reduced tree. The source commit is in `list`.

`fork-build.sh` needs Node 26.15.1 or newer with its `npm`, and `git`, `jq`, `curl`, `tar`, `unzip`, `ar` and `c++` on `PATH`, for the core on Linux x64 also `xz` and `cc`, a clean tree and the network. The first build in a clone of a release also fetches the history of upstream. It runs the upstream piece builder. The pi-env daemons come from the upstream build that `scripts/upstream-build` names, by their SHA-256 and new for each build, and only while `packages/env` here has the same source, without the files that `fork-build.sh` names as not in a daemon. After a local change of that daemon the script stops. One build at a time writes a channel folder: `.lock` in it refuses a second build, and an install from it.

An install on an SSH host takes the same `.lock` in the channel folder there, from before the copy to the end of the install. So it is refused while a build runs there, and no build starts there in that time. When the connection breaks, the lock can stay: the next install or build prints the command that removes it. Each call that takes or frees this lock ends after two minutes, also when `ssh` hangs, and the script then says that the lock can still be there; for this limit it needs `perl` on this computer. After Ctrl-C or a lost connection during the install, the install on the host can go on and still read the channel folder without this lock, so start no build there before the lock of the home folder (below) is gone. The channel folder on this computer gets no lock from an install: start no build here while a copy runs.

`fork-install.sh` runs the upstream installer with the local build as its download address. It takes the installer from `pi.dev` one time, and only with the SHA-256 in `scripts/upstream-build`. The copy `install.upstream.sh` in the channel folder serves each later install, also without a network, until `scripts/upstream-build` names another hash: then the next install downloads it again. Before the start it puts the two commands of this fork in the place of the line `INSTALL_COMMAND=` of that installer, which prints them as "Upgrade it later with". It also makes the function `server_stays` of that installer answer no. Without exactly one such line and one such function it refuses. So an install of the fork also replaces a newer nightly build of upstream, and an older build may not read what a newer one stored. The installer keeps the build before (`previous`), leaves the data of each Pi alone, and restarts nothing. A `pi-roam` file of another install stays as `~/.local/bin/pi-roam.before-fork`.

`sh scripts/pin-upstream-build.sh` writes `scripts/upstream-build` again, from what upstream offers now. Read the changes of the installer, then commit the file. When upstream changes or removes a file, an old release cannot be built or installed for the first time any more: take a newer release.

One home folder holds one edition, because the installer has one place. The file `~/.local/share/tenant-pi-roam/edition` names it, and an install without that file counts as `full`. The other edition is refused, unless you give `--replace-edition`. `--home <folder>` installs into another home folder of the host, for a test. It takes a full path, or a path below the home folder of the user.

Warning: put no files and no links of your own into the program folder, `~/.local/share/pi/install`, or `~/Library/Application Support/Pi/Install` on macOS. It belongs to the program. An update deletes old builds there with all that is in them, and keeps nothing of it. The installer of upstream does this. It keeps the build before the new one, and each build that runs.

The install checks the build, the edition and the paths before it makes the first folder. On an SSH host it first checks the edition and the folders above the install folder. Then it makes the channel folder and copies the build there, and checks the rest. A later stop, for example at a `~/.local/bin/pi-roam` that leads to another program, leaves the unpacked plugins. Repair the cause, then run the install again.

The home folder, `~/.local` or the data folder of Pi can be on another disk behind a link. The install follows a link above its install folder and prints the real folders one time. With such a link, each folder on the way must belong to you or root, and a group or others must not have the write right. In a folder as `/tmp`, with the sticky bit, they may have it. The install also stops when a link leads to no folder, for example because the disk is off. It reads owners and modes, no access lists. To repair a folder of yours, use `chmod go-w <folder>`.

Before you move a folder that is in use to another disk, run `plugin remove` for each plugin and stop Pi Roam. Install the plugins again after the move. A Pi keeps the old path of each plugin: after the move, `plugin remove` finds the plugin under neither path. An install after such a move keeps the plugins that a Pi still reads.

One install at a time runs in a home folder: `~/.local/share/tenant-pi-roam/.lock` refuses a second one. After a power loss or a `kill -9` the lock stays, and the refusal prints the command that removes it. The script never removes it by its age.

An install that was cut leaves the file `installing` with its edition beside `edition`. Run the same install again: it says so and repairs the home folder. The other edition needs `--replace-edition`, because Pi Roam can be of either.

On an SSH host the copy deletes what is not of the build in the channel folder. So a channel folder that is a link, or that holds other files, is refused. One folder is not checked so: the copy deletes each file of your own in `pi-roam/stable/files/` without a word. A channel whose Pi Roam and plugins are of two builds is refused too.

To put a core release from before hc on an SSH host again, first move the folder `hc` out of the channel folder of the host. The older script does not know that folder and refuses the copy:

```sh
ssh <host> 'mv ~/.cache/tenant-pi-roam/channel-core/hc ~/hc-of-the-channel'
```

Warning: a Pi in another home folder also takes port 8799 when nothing names a port, and `--port` is for one start only. Write its own port into its `pi.json` before the first start. The script prints the place.

### The program hc

hc (herdr-core) holds the terminals. Its source is in `programs/hc/`, a copy of herdr-core at the commit in `programs/hc.source`. herdr-core is the place where hc is developed and tested, so change nothing in `programs/hc/` by hand. For a newer hc, first run its tests there, then:

```sh
sh scripts/hc-sync.sh <checkout of herdr-core> <commit>
```

The script takes only what the build needs and changes five lines: two examples that start Claude Code, and three private addresses. It writes a notice into each of the four files, as the license of hc asks, and names them in `programs/hc.source`. It stops when a text is not in as many lines as expected. Ghostty, a part of hc, is not in the copy: the build gets it from GitHub by its commit.

`fork-build.sh` builds hc for the core edition only, with `scripts/hc-build.sh`, for the system of the computer that builds: Linux x64, or a Mac with Apple silicon. On each other computer, also a Mac with an Intel processor, the build says that it has none and goes on. On Linux the program is static. On a Mac it is signed ad hoc, with `programs/hc/scripts/mac-sign`, so nothing asks for a certificate or a keychain.

- The first build of a source of hc loads Rust, Zig and Ghostty and takes several minutes. `scripts/hc-tools` has the SHA-256 of Rust and Zig, and other content is refused. `CARGO_BUILD_JOBS=4` limits the jobs.
- A later build takes the finished program from `~/.cache/tenant-pi-roam/hc/`, while the source, `scripts/hc-tools` and `scripts/hc-build.sh` are the same.
- Not pinned: `cc` of the computer, which links the program. Another version of it makes a new build.
- The tools stay in `~/.cache/tenant-pi-roam/hc-tools/`. You can delete both folders when no build runs.

`fork-install.sh local` and `desktop-install.sh mac --edition core` put hc into the account when it has none. When that fails, the rest of the install stays, and they say so. When the build has no hc for the system, the install names the source of hc.

Over SSH the install puts no hc in place, also when it could find none. A shell over SSH often has a shorter `PATH` than the shell of the person, and a second hc in `~/.local/bin` could hide the one that they use. So it prints one command, which the person runs in a shell of their own on that computer:

```sh
sh ~/.cache/tenant-pi-roam/channel-core/hc/install.sh
```

The source of that file is `scripts/hc-install.sh`. It checks the SHA-256 of the program and its `--version`, and puts it into `~/.local/bin/herdr-core` with the link `hc`. When `~/.local/bin` is not on `PATH`, it says so. In these cases it changes nothing, and says what it found and which version the release has:

- `hc` is on `PATH` or in `~/.local/bin`;
- `HC_TERMINAL_ID` or `HC_SOCKET` is set: the shell belongs to an hc already.

An `hc` or `herdr-core` in `~/.local/bin` that cannot run, such as a folder or a link whose file is gone, is no hc: the script names it, changes nothing and ends with exit code 1. It does the same when there is a `herdr-core` but no `hc`, because Pi Roam looks for `hc`. Then it prints the command that makes the link `hc`.

When a run was cut before it made the link, the next run makes only the link. With `--home <folder>` the install puts no hc in place and prints no command for it, because hc belongs to the account and not to that home folder.

It never runs, starts, stops, updates or removes an hc that is there. To start hc by hand: `hc server start`. The removal of Pi Roam leaves hc in place, because terminals can run in it.

### Check a computer

```sh
sh scripts/fork-doctor.sh                 # this computer
sh scripts/fork-doctor.sh local <host>    # and one over SSH; it needs no checkout there
PI_ROAM_FAMILY=core sh scripts/fork-doctor.sh    # on a Mac: the app Pi Roam Core
```

It says what is wrong with the setup, one line for each check, and each `FAULT` has its repair. It checks Node, hc and its core, tenant-pi with the files that `kit` needs, Pi Roam with its version, edition and server, each plugin of the edition, their configuration files, and the programs that they call. Exit 0: no fault. Exit 1: a fault. Exit 2: wrong use, or a host that did not answer.

- It only reads. It starts and stops nothing, also not the core of hc: it asks at the socket, because `hc server status` starts a core.
- It prints no text of another program and no secret: only versions, states, counts, the names of files and plugins, and the folder of tenant-pi.
- What it cannot read is never `ok`: a running server that gives no list of its plugins or no report of its files is a fault. While no server runs, a `note` says what is not checked: the plugins, their files, and settings with comments.
- A plugin of Pi Roam itself that fails, and an entry of a configuration file that does not apply, are faults too.
- A plugin that does nothing without its configuration file has an example in `needed-file.txt` in its folder. The check reads it there. A build without `kit/needed-file.txt` is older than these examples. That is a fault, also with `kit` off, because then nobody knows whether a file is missing.
- It looks at the default Pi of the user. With `PI_ROAM_FAMILY=core` on a Mac that has run the app `Pi Roam Core`, it looks at the default Pi of that app. Then the build comes from the running server, and the plugins are those that this Pi has: nothing is compared with an install by `scripts/fork-install.sh`. This works for the Mac on which you run it, not over SSH from another computer, because the variable does not go along.
- A build folder with no plugin in it is a fault.
- A plugin of the edition that the Pi does not have is a fault. Install it, then switch it off when you do not want it: an off plugin is a `note`. In the core only a [built-in plugin](#plugins-that-the-core-has-built-in) counts, and its repair is `pi-roam restart`. Each other one is a `note`.
- A server that runs another build than the installed one is a fault, and its repair is `pi-roam restart`. The check does not see whether a service such as systemd runs the server: then restart the service instead.
- After an update, a `note` names the plugins that the Pi still reads from another build.
- In the core, a missing tenant-pi is a `note` while `kit` is not on.
- A program counts as found when it is on `PATH`, in `~/.local/bin`, `/opt/homebrew/bin` or `/usr/local/bin`. The server of the Pi can have another `PATH`.

### A window on the desktop

`scripts/desktop-install.sh` gives Pi Roam a window of its own, apart from the tabs of a browser. It works without `sudo`; on macOS your account needs write access to `/Applications`.

```sh
sh scripts/desktop-install.sh linux https://pi.example.com   # Linux: a menu entry for a server
sh scripts/desktop-install.sh mac                            # macOS: build the app and put it into /Applications
sh scripts/desktop-install.sh mac --edition core             # macOS: the same with the core edition, as an app of its own
```

| | Linux | macOS |
| --- | --- | --- |
| What it is | A menu entry that opens a browser of the Chromium family with `--app` | `Pi Roam Dev.app` of this checkout, or `Pi Roam Core.app` with `--edition core` ([apps/roam-mac](../apps/roam-mac/README.md#variants)) |
| What it shows | The server at the address, with the sign-in of the browser profile | The Pis of this Mac only. A running Pi of upstream can list others |
| Updates | Nothing to update | None by itself. Run the command again from a newer commit |

- **Linux:** give the browser and its options after the address when you always start it with options, for example `helium --remote-debugging-port=9222`. The window can be the first one of the browser, and then the whole browser runs with the options of the entry. The desktop knows the window by the class `chrome-<host>__-Default`, which is right for the browser profile `Default`.
- **Linux, over SSH:** the script needs no checkout there: `ssh <host> sh -s -- linux https://pi.example.com <scripts/desktop-install.sh`.
- **macOS:** the app stands beside `Pi Roam.app` of upstream, with its own name and bundle id. It is signed ad hoc and not notarized, so build it on the Mac that uses it.
- **macOS, the terminals:** with `--edition core` the script also installs hc when the account has none: [The program hc](#the-program-hc). The same for the command `pi`: [Pi for the terminal](#pi-for-the-terminal).
- **macOS, another folder:** `--to <folder>` puts the app there in place of `/Applications`. The folder must exist.
- **macOS, a server at an address:** the app cannot open one. In Safari, open the address and choose **File → Add to Dock**.

Warning: at its start the macOS app uses the default Pi of this Mac when it runs, else it starts it with the Pi Roam in the app, unless you switched that Pi off in the app. `Pi Roam Dev.app`, `Pi Roam.app` of upstream and the command `pi-roam` share the data of these Pis. `Pi Roam Core.app` does not: see below. The answer **Stop**, when you close the last window or quit, stops each Pi of this Mac that the app shows as on, also one that it did not start, but not one that it is starting at that moment.

#### Pi Roam Core beside the full edition

`Pi Roam Core.app` has Pis of its own. It shows, starts and stops only these, and the other apps and the command `pi-roam` do not list them. Both apps can run at the same time. An update or a removal of one leaves the other as it is.

**Before you use the core, update each `pi-roam` command of this Mac** to this build or a later one. An older command, also one of upstream, does not know the core: when an agent or a terminal of the core runs it, `pi-roam stop` stops the Pi of the full edition.

1. List the commands in your own terminal:

    ```sh
    type -a pi-roam
    ```

    When it finds none, there is nothing to update.
2. Ask each one, by its path, for its folders. This changes nothing:

    ```sh
    PI_ROAM_FAMILY=core "$HOME/.local/bin/pi-roam" paths
    ```

    The command is new enough when the line `data` has the folder `Pi Roam Core`. With `Application Support/Pi/`, or an error, it is too old.
3. Update a command that is too old. Keep the edition that it has now. In a checkout of this build, for the core edition:

    ```sh
    sh scripts/fork-build.sh --edition core
    sh scripts/fork-install.sh --edition core local
    ```

    For the full edition, leave out `--edition core` in both lines. More: [Build and install](#build-and-install).
4. Make step 2 again. Do the same after you go back to an older command.

Why this is enough: all that starts inside the core inherits `PI_ROAM_FAMILY=core`. With it, a `pi-roam` of the core edition acts on the Pis of the core, and one of the full edition refuses to start, restart or stop a Pi. So it does not matter which of them a shell finds.

A program that starts with a cleaned environment loses the variable, for example with `env -i`, with `sudo` or as a job of `launchd`. A plain `pi-roam` there means the usual Pis. Use the full path of the core's command there; it is below, under "The command of the core".

The two apps are separate by their folders. This is no protection: an agent of either app can change each file of your account, also those of the other app.

| What | Full edition (`Pi Roam Dev.app`) | Core edition (`Pi Roam Core.app`) |
| --- | --- | --- |
| Sessions, sign-ins, uploads, runtime copies | `~/Library/Application Support/Pi` | `~/Library/Application Support/Pi Roam Core` |
| Logs | `~/Library/Logs/Pi` | `~/Library/Logs/Pi Roam Core` |
| Cache | `~/Library/Caches/Pi` | `~/Library/Caches/Pi Roam Core` |
| Settings and plugins of the Pis | `server/` and `plugins/` in `~/.config/pi` | `server/` and `plugins/` in `~/.config/pi-roam-core` |
| Web data and choices of the app | in `~/Library`, under `com.earendil.pi-roam.dev` | in `~/Library`, under `com.earendil.pi-roam.core` |
| Port of the default Pi | 8799 | 8861 |

These parts stay shared:

- **What you write for the agents:** `AGENTS.md`, `mcp.json`, `skills/` and `prompts/` in `~/.config/pi`. The agents read them on each machine they work on, always at this place. So an MCP server in this `mcp.json` also starts in the core.
- **The rules of the administrator:** `/Library/Application Support/Pi`.
- **Uploads on another machine** that a session works on, and the program `pi-env` there.
- **The program `pi-env` as an installed service of this Mac.** Do not install it from the core: it has one folder and one service name for both.
- **The macOS Keychain,** only when you choose it as the vault for saved values. Each vault has an item of its own there, but all items have the service name `works.earendil.pi.vault`.

The core app asks `pi.dev` for no model lists: it starts its Pis with `PI_ROAM_MODEL_CATALOG=off`, so they use the lists of the build. To get newer lists, export `PI_ROAM_MODEL_CATALOG=https://pi.dev` in the start file of your shell, then stop and start the Pi in the app.

**Another port:** when a Pi of the full edition has the port 8861 in its settings, the core cannot start beside it. Give the core another one: write `{ "port": 8862 }` into `~/.config/pi-roam-core/server/default/pi.json`, then stop and start the Pi in the app.

**The command of the core:** each start of a Pi writes the command `pi-roam` of the core app into its data folder. A command that an agent of the core runs finds it first. A terminal of the core can find another `pi-roam`, because the start files of a shell can change the order. That is safe when each command is updated as above.

Outside the core, a plain `pi-roam` means the usual Pis: in your own terminal, over `ssh` and in a pane of Herdr, also when a page of the core opened that pane. There, use the full path of the core's command, on this Mac:

```sh
"$HOME/Library/Application Support/Pi Roam Core/bin/pi-roam" list
```

**Check that no Pi of the core runs.** You need this before you delete data or go back to an older core app:

1. Turn off the start at login: **System Settings → General → Login Items**. Remove `Pi Roam Core` from the list if it is there.
2. End the programs that run in terminals of the core app. They go on after a stop.
3. Wait until the app shows no Pi as **Starting**. **Stop** leaves out a Pi that is starting at that moment, and it can run later.
4. Quit the app and answer **Stop**. If it does not ask, stop each Pi in the app first.
5. Paste this into your own terminal (zsh or bash):

    ```sh
    roam="$HOME/Library/Application Support/Pi Roam Core/bin/pi-roam"
    pis=$("$roam" list --json) || pis=failed
    case ${pis//\"state\":\"stopped\"/} in
        *'"state":'*) echo "STOP: a Pi may still run" ;;
        '{"v":1,"pis":['*']}') echo "SAFE: no Pi runs" ;;
        *) echo "STOP: the command gave no complete list" ;;
    esac
    ```

Go on only when it prints `SAFE`. With each other answer or an error, stop here. The check does not see a Pi that you started with `--dir`.

When the command is missing or fails because its runtime copy is gone, start a Pi of the core, because only the start of a Pi writes the command again. To open the app is not enough: it leaves a Pi that is switched off as it is, and uses one that runs already.

1. Open the core app. When its Pi is off, switch it on in the app. When it runs already, stop it and switch it on again.
2. Wait until the Pi runs.
3. Make the whole check again.

**Go back to the app before:** first read [Go back to the build before](#go-back-to-the-build-before): from 1.12 to an older version, only a copy of the data keeps the whole search. The script keeps the old app beside the new one as `<name>.app.<time>`. For the core app, make the check above first. For `Pi Roam Dev.app`, make the same check with that app, and with `roam=pi-roam` as the first line of step 5. Then move the new app away, and give the old one its name again. An older build may not read what a newer one stored.

**Remove the core app:**

Warning: step 3 deletes the sessions and sign-ins of the core app.

1. Make the check above. Go on only when it prints `SAFE`.
2. Move `Pi Roam Core.app` to the Trash. This keeps the data, so you can stop at this point.
3. Make step 5 of the check again, directly before you delete. Only when it prints `SAFE`, delete the data. No other app uses these folders:

    ```sh
    rm -rf "$HOME/Library/Application Support/Pi Roam Core" "$HOME/Library/Logs/Pi Roam Core" \
        "$HOME/Library/Caches/Pi Roam Core" "$HOME/.config/pi-roam-core" \
        "$HOME/Library/WebKit/com.earendil.pi-roam.core" "$HOME/Library/Caches/com.earendil.pi-roam.core" \
        "$HOME/Library/HTTPStorages/com.earendil.pi-roam.core" \
        "$HOME/Library/Saved Application State/com.earendil.pi-roam.core.savedState"
    defaults delete com.earendil.pi-roam.core
    ```

4. Remove the command `pi`, when it is the link to this app:

    ```sh
    [ "$(readlink ~/.local/bin/pi)" = "$HOME/Library/Application Support/Pi Roam Core/bin/pi" ] && rm ~/.local/bin/pi
    ```

When you chose the Keychain as the vault, its item stays there. Do not delete items by their service name: those of the full edition have the same one.

### Pi for the terminal

The core edition brings `pi`, so that a person can start an agent in a terminal of hc. The full edition brings none.

`fork-build.sh` puts the npm package of `packages/coding-agent` into the Pi Roam piece, as `node_modules/@earendil-works/pi-coding-agent`: the bundle, its themes, documents and examples, the README of the core in place of the one of upstream, which names the installers of upstream, the pages of `docs/` with the steps for the core, and the three packages that are not in the bundle. So the installer checks, updates and removes it with Pi Roam, and the Mac app has it too. It runs with the Node of Pi Roam. A Pi that runs keeps the files of its build until the second update after its start.

- `scripts/terminal-pi.sh` is the command. `fork-install.sh` makes the link `~/.local/bin/pi` to it, only when no `pi` is there or on `PATH`. The command starts any other `pi` that it finds on `PATH`, also one that came later.
- `hc-start` takes the `pi` that the shell of the person finds. When there is none, it starts the one of the build, also when `~/.local/bin` is not on `PATH`.
- The Mac app writes the command into its own folder `bin`, beside its `pi-roam`, at each start of a Pi. `desktop-install.sh mac --edition core` makes the link `~/.local/bin/pi` to it by the same rule, so the link works from the first start of the app.
- The sign-in is the one of Pi: `~/.pi/agent/auth.json`. The model providers of Pi Roam are not in it. A new person types `/login` in Pi.
- The native helpers of `packages/tui` are not in it, because the piece is the same for each system. Without them, Pi on macOS cannot read an image from the clipboard, and on Linux it needs `wl-paste` or `xclip` for that.
- `pi install npm:<package>` needs an `npm` on `PATH`: the Node of Pi Roam has none.

### Plugins of a build

`fork-install.sh` unpacks the plugins to `~/.local/share/tenant-pi-roam/plugins/<build>/`. The links `current` and `previous` there name the last two builds. It installs no plugin into a Pi. It prints the commands, for a Pi of this home folder that runs: first those that an update needs, then, after the line `# Not in a Pi yet`, those for a first install. In the core, the [built-in plugins](#plugins-that-the-core-has-built-in) are not in that folder and need no command.

- A Pi stores the real path of a plugin, also when you install it through `current`, and reads that folder in place. So a Pi keeps the plugins of the old build when `current` moves. It gets the new ones only with the printed commands.
- For an update, remove each plugin from its old path before you install the new one: the Pi refuses two folders with one plugin name. `plugin remove` keeps the data of the plugin.
- The script deletes the folders of older builds that it made (a name of digits alone, with its file `.archive`), but none that a Pi in `pis/` of this home folder still uses. It does not see a Pi with a data folder of its own (`--dir`): update the plugins of such a Pi after each install. Keep nothing of your own in `plugins/`: a copy of such a folder has `.archive` too, so under a name of digits it is deleted.
- `kit` needs its configuration file before the install (`plugins-local/kit/README.md`).

Warning: the official command `curl -fsSL https://pi.dev/roam/install.sh | sh` replaces the fork with the upstream build. Update a host only with `fork-install.sh`.

### Go back to the build before

Warning: a build from before 1.12 cannot read the search index of 1.12. At its start it deletes `server/search.sqlite` in the data folder and makes an empty one. The messages stay, but the search does not find archived sessions any more, also not after a new update. Only a copy of the data folder from before the update prevents this.

Before the first start of a build with 1.12, make a copy for each Pi. This block stops one Pi and copies its real data folder, also when `pi-roam paths` shows a link. Each copy gets a new name with the date and time. Paste the block into bash or zsh, for each Pi with its own name in `pi=`:

```sh
roam=pi-roam
pi=default
(
    set -eu
    "$roam" stop --pi "$pi"
    data=$("$roam" paths --pi "$pi" | sed -n 's/^data  *//p')
    [ -d "$data" ]
    real=$(cd -P "$data" && pwd -P)
    copy=$HOME/pi-data-$pi-$(date +%Y%m%d-%H%M%S)
    mkdir -m 700 "$copy"
    cp -a "$real/." "$copy"
    [ -z "$(find "$copy/server" -maxdepth 1 -type l)" ]
    echo "COPIED: $copy"
)
```

Warning: start the new build only when the last line is `COPIED:` with the folder, for each Pi. Without this line there is no good copy: the block stopped at an error, or `server/` in the data folder is or holds a link to the live data. Delete the unfinished folder, remove the cause and paste the block again.

For a Pi with a data folder of its own, write `--dir <folder>` in place of `--pi "$pi"`, two times in each block. For the core app on macOS, `roam=` is the full path in "The command of the core".

A Pi of the core: before you go back to a build without the start app, choose Home in **Start app** in Preferences. After the return to such a build, `/` otherwise opens the first listed app.

Before you go back to `core-v0.4.1` or older, send or copy each message that waits above the box of a chat after **Send after this turn**. The older version does not show it.

To go back:

1. When the old build is from before 1.12, put the copy back, for each Pi. In `copy=`, write the folder that `COPIED:` showed for this Pi. The block stops the Pi and leaves a link to the data folder as it is:

    ```sh
    roam=pi-roam
    pi=default
    copy="$HOME/pi-data-default-<date>-<time>"
    (
        set -eu
        [ -d "$copy/server" ]
        "$roam" stop --pi "$pi"
        data=$("$roam" paths --pi "$pi" | sed -n 's/^data  *//p')
        [ -d "$data" ]
        real=$(cd -P "$data" && pwd -P)
        aside=$real.$(date +%Y%m%d-%H%M%S)
        mkdir -m 700 "$aside" "$aside/new"
        cp -a "$copy/." "$aside/new"
        mv "$real" "$aside/1.12"
        mv "$aside/new" "$real"
        echo "BACK: $real, the data of 1.12: $aside/1.12"
    )
    ```

    Warning: the Pi then does not have the work done since the copy. It is only in the folder `1.12` that the last line shows.

    Warning: start no build before the last line is `BACK:`, for each Pi. After an error the data of 1.12 is still in its place, or in `1.12` in the new folder beside it.
2. Stop each other Pi with `pi-roam stop --pi <name>`. Switch to the build before and start it, with the options that you gave at the start before. When a service runs the server, stop and start the service in place of `pi-roam stop` and `pi-roam`. On macOS the folder is `~/Library/Application Support/Pi/Install`, and `mv` takes `-h` in place of `-T`:

    ```sh
    cd "${XDG_DATA_HOME:-$HOME/.local/share}/pi/install" &&
        ln -s "$(readlink previous)" current.new && mv -T current.new current &&
        pi-roam
    ```

Without the copy, a build from before 1.12 also refuses `server/last-apply.json`, the record of the last `pi-roam apply`, after an apply on 1.12. It reports the file, shows no last apply and counts them from 1 again. Nothing else is lost by this.

### Remove it

```sh
c="${XDG_CACHE_HOME:-$HOME/.cache}/tenant-pi-roam/channel-core"   # full: channel in place of channel-core
p=$(readlink ~/.local/bin/pi-roam)
sh "$c/install.sh" --uninstall && [ ! -e ~/.local/bin/pi-roam ] &&
  rm -r "$c" ~/.local/share/tenant-pi-roam &&
  [ "$(readlink ~/.local/bin/pi)" = "${p%/bin/pi-roam}/node_modules/@earendil-works/pi-coding-agent/pi" ] && rm ~/.local/bin/pi
```

The third line stops the default Pi and removes Pi Roam. It refuses while another Pi of this install runs. The last line removes the command `pi` of the core, and no other `pi`: the link of this install has the same folder as that of `pi-roam`. The line before it removes the build and the plugin files, only when the program is gone: a Pi reads its plugins there, and `install.sh` is there for the next try. The uninstall also ends without an error when you answer no, so the line looks for the program itself. The data and the settings of each Pi stay.

### Build numbers

Two commits of one minute get the same number, and the installer keeps the files that it already has. Build only commits that are at least one minute apart.
