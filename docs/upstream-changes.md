# Local changes to upstream files

This page lists each file of upstream Pi that this fork changed, and what the change does. Read it when you [take over a new version of upstream](sync-upstream.md). A sync must keep each change here.

Add a row for each new change to a file of upstream.

To list the changed files, run this command. The commit is the one in the line `tag` of `scripts/upstream-base`.

```sh
git diff --name-status --diff-filter=MD "$(awk -F '\t' '$1 == "tag" { print $3 }' scripts/upstream-base)" HEAD
```

## Pages about the project

| Path | Local change |
| --- | --- |
| `README.md` | The block at the top about this fork, and the section about the Google AI Ultra plan. |
| `CONTRIBUTING.md`, `README.md`, `SECURITY.md` | Only in the core: [its own pages](core-edition.md#pages-about-the-project). |
| `AGENTS.md` | The section "Documents", which sends each writer to [the writing rules](writing.md). |
| `.gitignore` | The rules at the end for `.local/` and `apps/roam/plugins/tenant-*/`. |
| `packages/coding-agent/docs/extensions.md`, `packages/coding-agent/docs/tui.md`, `packages/coding-agent/examples/extensions/README.md` | The example `doom-overlay/` links to the repository of upstream, because the core leaves it out (`scripts/editions/core.txt`). |

## The core edition and its plugins

| Path | Local change |
| --- | --- |
| `apps/roam/src/plugin-selection.ts`, `apps/roam/src/required-plugins.ts`, their tests, `apps/roam/docs/plugins.md` | A plugin that comes with Pi Roam also runs when a person installed another copy of it, and it stays on when that copy was on. Upstream refuses both ([Built-in plugins](core-edition.md#built-in-plugins)). A copy that the device policy brings is still refused. |
| `apps/roam/plugins/coding/` (`contract.web.ts`, `coding-app.tsx`, `test/coding-screen.component.test.tsx`), `apps/roam/docs/ui-extension-points.md` | A plugin can show its own screen beside the rail, at an address that Coding does not use (`CodingScreen`). Without one, Coding shows the start composer. |
| `apps/roam/plugins/home/` (`start-app.tsx` with its test (new), `contract.ts`, `contract.web.ts`, `home-app.tsx`, `home-parts.tsx`, `offer.ts` and `offer.core.ts` (new), `server.ts`, `web.tsx`, `README.md`, `test/server.test.ts`), `apps/roam/plugins/host-bridge/test/route.test.ts`, `apps/roam/test/things/default-app-object.test.ts`, `offerDefaultApp` in `apps/roam/src/things/` (`contract.server.ts`, `store.ts`, `tables.ts`), `apps/roam/docs/` (`apps.md`, `target-api.md`, `ui-extension-points.md`) | In the core, `/` opens the start app `pi.home.start`. It leads an owner past the first run to the window of hc, and each other person to Home. A Pi with Home as its default gets it one time, also when an owner chose Home. The full edition opens Home, as upstream does (the swap of `offer.ts`). |
| `apps/roam/plugins/chrome/start-app.tsx`, `messages.ts`, `test/start-app.component.test.tsx`, `apps/roam/plugins/translations/catalogs/*/chrome.ts` | **Start app** in Preferences names the window of hc when the plugin gives it a title, as in the core, and says who lands there. |
| `apps/roam/plugins/control/contract.ts`, `seeded-off.ts`, `seeded-off.core.ts` | The plugin tools of a new Pi start with the switches of `seeded-off.ts` off. In the full edition these are none ([Parts that are off](core-edition.md#parts-that-are-off)). |
| `apps/roam/plugins/control/test/agent-tools.test.ts`, `agent-e2e.test.ts` | The tests switch all plugin tools on for themselves, so that they also pass in a core tree. |
| `packages/coding-agent/src/utils/version-check.ts`, `upstream-updates.ts`, `upstream-updates.core.ts`, `packages/coding-agent/src/package-manager-cli.ts`, `packages/coding-agent/test/version-check.test.ts`, `package-command-paths.test.ts`, `packages/coding-agent/docs/environment-variables.md`, `cli.md` | The core does not ask for a newer version of upstream at the start, and `pi update` does not install it ([Off in the core](core-edition.md#parts-that-are-off)). |
| `apps/roam/scripts/install-pieces.ts` | The option `--add`: a package that the Pi Roam piece holds too ([Pi for the terminal](hc-and-pi.md#pi-for-the-terminal)). |

## The Google AI Ultra plan

This fork has no Google sign-in client: [Terms of upstream](branches.md#terms-of-upstream).

| Path | Local change |
| --- | --- |
| `packages/coding-agent/src/core/client-identity.ts` | The Google sign-in client of upstream is gone ([Terms of upstream](branches.md#terms-of-upstream)). A sync must not bring it back. |
| `apps/roam/src/api/v1/shared/providers.ts`, `apps/roam/docs/target-api.md`, `apps/roam/plugins/providers/` (`kinds.ts`, `provider-logos.ts`, `README.md`, `test/kinds.test.ts`; `test/google-ai-ultra.test.ts` is gone) | The same for Pi Roam: no copy of that client, and no kind `google-ai-ultra` of a model provider, which needs it. |
| `packages/coding-agent/src/core/model-runtime.ts` | `ModelRuntime.create` does not add the provider `google-ai-ultra`, which needs that client. |
| `packages/coding-agent/src/core/model-resolver.ts` | `findInitialModel` warns when the saved or default model is of `google-ai-ultra`, `radius` or a Radius gateway, also when another model works. |
| `packages/coding-agent/test/model-resolver.test.ts` | Tests for the two changes above. |
| `packages/coding-agent/docs/subscriptions.md` | The plan is marked as not in this build. |

## Radius

This fork does not contact [Radius](radius.md).

| Path | Local change |
| --- | --- |
| `packages/ai/src/providers/all.ts` | `builtinProviders` has no `radius` ([Radius](radius.md)). |
| `packages/ai/src/providers/radius.ts` | No models come with the unused provider. |
| `packages/ai/catalog/sources/index.ts` | The model catalog does not ask Radius. |
| `packages/ai/src/models.generated.ts`, `packages/ai/src/providers/radius.models.ts` | Generated again without `radius`. The second file is gone. |
| `packages/coding-agent/src/core/model-config.ts` | In `models.json`, a provider `radius`, or one with `oauth: "radius"`, is left out. `radiusGateways` keeps the ids for the warning, and `isRadiusGateway` in `model-runtime.ts` reads them. |
| `packages/coding-agent/src/core/settings-manager.ts`, `settings-schema.ts` | `/share` always makes a gist. |
| `packages/coding-agent/src/core/slash-commands.ts`, `packages/coding-agent/src/cli/args.ts` | The texts of `/share`, `/bug` and `--help` do not name Radius. |
| `packages/coding-agent/src/extensions/mcp/config.ts`, `cli.ts` | The MCP server of Radius in an `mcp.json` is left out. `pi mcp add` says so. |
| `packages/coding-agent/src/modes/interactive/` (`bug-report.ts`, `interactive-mode.ts`, `components/settings-selector.ts`) | `/bug` writes a zip archive only. `/settings` has no share destination. |
| `packages/coding-agent/schemas/`, `packages/coding-agent/docs/` | The generated descriptions, one line at the top of six pages, and `PI_RADIUS_GATEWAY` marked as not used. |
| `apps/roam/plugins/package.json` | The discovery of built-in plugins leaves out the folder `radius`. |
| `apps/roam/plugins/providers/kinds.ts`, `provider-marks.tsx`, `web.tsx`, `apps/roam/plugins/things/test/add-thing.test.ts` | There is no kind `radius` of a model provider. `web.tsx` skips a preferred provider without a kind. `PREFERRED_PROVIDER_IDS` of upstream names `radius` first, and without the skip the plugin does not load in the page. |
| `apps/roam/plugins/providers/models-keeper.ts`, `messages.ts` | `models.json`: an entry `radius`, or one with `oauth: "radius"`, is refused with its reason, as in `model-config.ts`. |
| `apps/roam/plugins/backup/backup-settings.tsx`, `messages.ts` | There is no Radius row without a Radius account. A Pi whose target is still Radius says that it has no backup. |
| `apps/roam/plugins/mcp/` (`own.ts`, `connection.ts`, `file-server.ts`, `sign-in-flow.ts`, `messages.ts`, `server-settings.tsx`) | `atRadius` in `own.ts` is the one check for a server at Radius. Such a server gets no connection and no sign-in, and its row says why. A server that signed in through a plugin that is gone is not contacted. |
| `apps/roam/plugins/translations/catalogs/*/` (`mcp.ts`, `backup.ts`, `providers.ts`) | The three new texts, `radiusLeftOut`, in each language. |
| `apps/roam/plugins/host-bridge/plugin.json` | The description does not name Radius. |
| `apps/roam/src/bin.ts`, `apps/roam/README.md`, `apps/roam/test/command.test.ts` | `pi-roam restore` has no Radius account and no `--radius`. `pi-roam login` gives only the owner link, and there is no `pi-roam logout`. In upstream, both are about Radius. |
| `apps/roam/docs/base.md`, `apps/roam/docs/radius-sharing.md`, `apps/roam/plugins/backup/README.md`, `packages/ai/README.md` | The same in the documents. |
| Tests in `packages/ai/test/`, `packages/coding-agent/test/`, `apps/roam/test/` and `apps/roam/plugins/*/test/` | Cases that need Radius are gone, use another provider, or load the plugin by themselves. New cases have a comment `// Fork:` or name Radius. In a conflict, take the case of upstream, and make this change again. |
| `apps/roam/src/excluded-names.ts` | The absence of `pi.radius` is no error, also for an object that waits for it (`parked_long`). |
| `apps/roam/src/api/v1/testing/` (`plugin-facet.ts`, `page-world.ts`) | The test tools can load the folder that is left out, for its own tests. |
| `packages/coding-agent/src/core/model-config.ts`, `apps/roam/plugins/providers/check-config.ts`, with their tests `model-resolver.test.ts` and `check-config.test.ts` | No provider with an address at Radius ([Radius](radius.md)). |
| `packages/ai/src/utils/radius-address.ts` (new), `packages/ai/src/auth/resolve.ts`, `packages/ai/src/models.ts`, `packages/ai/src/auth/oauth/github-copilot.ts`, `packages/ai/src/api/azure-openai-config.ts`, `packages/ai/src/api/bedrock-converse-stream.ts` | No sign-in and no endpoint of a model provider with an address at Radius ([Radius](radius.md)). |
| `packages/coding-agent/src/core/http-dispatcher.ts`, `apps/roam/src/api/v1/shared/providers.ts` | They put the check on each request that goes out in place, with `guardRadiusRequests`. |
| `scripts/check-entry-graphs.mjs` | The entry `./models` of `packages/ai` may reach 21 files, for `radius-address.ts`. |
| `packages/coding-agent/docs/providers.md`, the `README.md` of these plugins in `apps/roam/plugins/`: `auth`, `backup`, `chrome`, `coding`, `environments`, `home`, `host-bridge`, `mcp`, `ports`, `providers`, `public-address`, `search`, `secrets`, `sign-in`, `things` | The note that Radius is not in this build. Sections that tell how to use it are gone. `auth` also does not name the Google AI Ultra plan. Pi Roam shows these pages in its help. |

## Text with the form of a secret

The push protection of GitHub and scanners with their standard rules refuse such text, also a made-up value of a test. `scripts/edition-check.mjs` and `scripts/scan.sh` find it when a sync brings it back.

| Path | Local change |
| --- | --- |
| `packages/ai/test/google-vertex-api-key-resolution.test.ts` | The Google key of the tests is made at run time. |
| `packages/env/daemon/src/http/proxy.rs` | Only in the test module: the HTTP Basic value is in two parts. `scripts/fork-build.sh` undoes this one change and then compares the whole file, so a second change in this file stops the build. |
| `packages/ai/test/data/json-test-suite.json` | A blank after the eighth character of three base64 values. The decoder skips it, so the documents are the same. |
| `packages/chord/test/node/http/upgrades.test.ts`, `apps/roam/test/server-listen-host.test.ts` | The sample WebSocket key of RFC 6455 is made at run time from its text. |
| `apps/roam/plugins/things/test/invite-host.test.ts` | The words "PRIVATE KEY" around the key of the test certificate are put in at run time. |
| `packages/chord/test/schema/stored/archive.jsonl` | The three run ids end with zeros. They have the same form and order, and nothing compares them with those in `store.db`. `write-stored.ts` makes random ids, so change them again after a new run of it. |

## Input, sign-in, and keys

| Path | Local change |
| --- | --- |
| `packages/env/src/connection.ts` | The option `env` for a daemon that Node starts. A session then does not get the variables with the keys of the plugins. At its start, the daemon of this computer leaves out the key variables that running plugins have declared. A variable that is declared later stays in it until its next start. `scripts/fork-build.sh` accepts this one version by its hash, `connection_read`, and another change in this file stops the build. Read that change. Put the new hash there only when it changes no message to the daemon. |
| `packages/tui`, `packages/coding-agent`, `packages/agent`, `packages/ai`, `packages/env`, `packages/evals`, `apps/roam/src`, `apps/roam/plugins/` (`html-widgets`, `prompt`, `ssh`, `terminals`, `transcript`, and `terminals.ts` in `translations/catalogs/*/`) | How text is read and shown, with its tests. In a sync, compare these folders with the release before, and keep the version of this fork. |
| `packages/chord/src/node/plugins/` (`install.ts`, `stack.ts`), `packages/coding-agent/src/core/` (`package-manager.ts`, `prompt-templates.ts`), with their tests | How a stack line, a git address, an npm source, and a prompt template are read. In a sync, compare these files with the release before, and keep the version of this fork. |
| `packages/ai/src/auth/oauth/openai-chatgpt.ts`, `packages/ai/test/openai-chatgpt-oauth.test.ts` | An error ends the sign-in only when it has the `state` of that sign-in. |
| `packages/mcp/src/transports/stdio.ts` | The type of the option `env` is that of `process.env`. |

## The server and its command

| Path | Local change |
| --- | --- |
| `apps/roam/src/own-unit.ts` (new), `apps/roam/src/supervisor.ts`, `apps/roam/src/bin.ts` (the row `unit` of the status), `apps/roam/plugins/runner/worker-process.ts`, `apps/roam/plugins/environments/local-mode.ts`, with the tests `own-unit.test.ts` (new), `worker-process.test.ts` (new), `supervisor.test.ts` and `local-mode.test.ts`, `apps/roam/docs/base.md` | The server can run in a systemd service of its own. Where the system allows it, the commands of agents get a higher kill priority than the server. |
| `apps/roam/src/family-command.ts` (`userProgramsLast`), `bin.ts` | The server has `~/.local/bin` at the end of its `PATH`, also when a service or an app starts it with a short one. The plugins find `hc` and the programs of tenant-pi there. |
| `apps/roam/src/bin.ts` (`configuredCatalog`), `apps/roam/test/command.test.ts`, `apps/roam/docs/target-api.md`, `apps/roam/plugins/providers/README.md` | `PI_ROAM_MODEL_CATALOG=off` turns the live model lists off without an error in the log. In upstream only a bad value does that, with an error. |
| `apps/roam/src/bin.ts` (`serve`, `whichPi`), `apps/roam/test/command.test.ts`, `apps/roam/README.md`, `apps/roam/plugins/sign-in/README.md`, `apps/roam/docs/base.md` | `pi-roam server` prints an owner link only on a terminal. Otherwise, for example in a service or a container without a terminal, it prints the login command. Upstream prints the link there too. |
| `apps/roam/src/plugin-kit/exports.ts`, `apps/roam/test/plugin-check.test.ts` | The plugin check reads a `$` in a file name as part of the name. |

## The Mac app

| Path | Local change |
| --- | --- |
| `packages/env/src/paths.ts`, `packages/env/src/index.ts`, `apps/roam/src/files.ts`, with their tests, `packages/env/docs/paths.md` | On macOS, `PI_ROAM_FAMILY=core` gives a Pi Roam its own folders and the default port 8861. `scripts/fork-build.sh` leaves the first two and their test out of its comparison with the daemons, which do not use them. |
| `apps/roam/src/family-command.ts`, `edition.ts`, `edition.core.ts` (new), `bin.ts`, `apps/roam/plugins/environments/` (`this-device.ts`, `kept-terminals.ts`), `apps/roam/plugins/shell-env/login-shell-env.ts` with its test, `apps/roam/test/family-command.test.ts` (new) | A Pi of the core app gives its agents, plugins and terminals its own `pi-roam` and `pi`, and reads the login shell with `PI_ROAM_FAMILY`. On macOS, the command of the full edition refuses to start or stop a Pi with `PI_ROAM_FAMILY=core`. |
| `apps/roam-mac/` (`Config/App.xcconfig`, `App/Info.plist`, `README.md`, `scripts/variant.sh`, `scripts/sign-app.sh`, `scripts/test/`, and in `PiKit/Sources/Pi/` the new `PiFamily.swift` with `Pi.swift`, `LoginEnvironment.swift`, `PiRoamCommand.swift` and `RuntimeCopies.swift`) | The variant `core` of the Mac app ([Pi Roam Core beside the full edition](mac-core.md)). |
| `apps/roam-mac/` (`App/Info.plist`, `App/PiApp.swift`, `README.md`; `PiKit/Sources/PiEnvAgent.swift` is gone) | The app does not run the Radius agent `pi-env agent`. It has no key `PiEnvAgent` and no start with `--pi-env-agent` ([The program pi-env](radius.md#the-program-pi-env)). A sync must not bring them back. |

## Terminals and keys

| Path | Local change |
| --- | --- |
| `apps/roam/plugins/terminals/` (`pointer-input.ts`, `keyboard-input.ts`, `screen.ts`, `row-drawing.ts`, `ghostty.ts`, `terminal-session.ts`, `terminal-view.tsx`, `terminals-pane.tsx`, `commands.ts`, `messages.ts` with its catalogs, `README.md`; `selection-hold.ts` is gone; plus the new files `selection-copy.ts`, `vt-selection.ts`, `selection-input.ts`, `browser-selection.ts`, `clipboard-write.ts`, `clipboard-read.ts`, `osc52.ts`, `copy-switch.ts`, `copy-strip.tsx`, `other-buttons.ts`, `terminal-menu.tsx`, `sent-files.tsx`, `platform.ts`, `links.ts`, `link-reading.ts`, `link-target.ts`, `link-strip.tsx`, `terminal-overlays.module.css`, `test/osc52.test.ts`, and `test/links-and-copy.page.tsx`, which `test/links-and-copy.test.ts` starts with the page test tool) | Copy and paste as in the Herdr app. The selection is that of libghostty, it reaches into the history, and it stays on its text while output goes on. It is copied when it ends. It has its own keys, a menu of the right button, the middle button on Linux, clipboard writes of programs (OSC 52), and two switches. Pictures and files go through `Files.attach` of `pi.files`. Ctrl, Shift or Cmd with a click opens an `http`, `https` or OSC 8 link in a new tab, after the page showed its real target, also for watchers (`access: "read"`). A kept pane clears its pointer, drag, touch, and link state when it hides or shows. `vt-selection.ts`, `selection-input.ts`, and `browser-selection.ts` are copies of those in `plugins-local/hc-terminal/engine/`, so a repair goes into both. |
| `apps/roam/plugins/translations/catalogs/*/terminals.ts` | Translations of the new selection-copy and link-strip keys of `pi.terminals`. |
| `apps/roam/plugins/commands/contract.web.ts` | `/v1/web/commands` also exports the recording of a key and the comparison of two values of `pi.commands.keys`. The page for the keys in `hc-window` uses them. |

## The page and its connection

| Path | Local change |
| --- | --- |
| `apps/roam/src/web/public/sw.js`, `apps/roam/test/service-worker.test.ts`, `apps/roam/test/mutations.ts` | The page, its files and its styles are answered first and stored after. A failed write changes no answer. |
| `packages/chord/src/surfaces/connection.ts`, `packages/chord/test/surfaces/connection.test.ts`, `packages/chord/test/surfaces/client.test.ts` | On a wake, the page asks the server over the open link. It replaces a link from which no frame came within 5 s. The first retry after a stable connection has no pause. "The connection loop" in `packages/chord/docs/design.md` and in `packages/chord/src/surfaces/README.md` still describes the rules before this change. |
| `packages/chord/src/link/channel.ts`, `packages/chord/test/link/channel.test.ts` | `pingLink`, the question that `connection.ts` asks. |
| `apps/roam/plugins/sessions/session-mention-web.ts`, `apps/roam/plugins/sessions/test/session-commands.test.tsx` | The palette waits 150 ms one time before it asks for the sessions, not after each key. |
| `apps/roam/src/api/v1/web/read-tracker.ts` | The read tracker is off in the production build of the page, except in a browser that WebDriver drives. In each other build it is on. `apps/roam/docs/page.md` ("Holds", "A member read and never used") still says that each page reports such a member. |
| `apps/roam/src/server.ts`, `apps/roam/src/worker.ts`, `apps/roam/src/api/v1/testing/test-harness.ts` | The server and the session workers compress each JSON part above 16 KiB that gets smaller by it. The third file is the stand-in of the worker for tests. |
| `apps/roam/src/api/v1/web/text-editor.ts`, `text-editor-codemirror.ts` (new), `collab-text.ts`, `apps/roam/src/things/messages.ts`, `apps/roam/plugins/translations/catalogs/*/things.ts`, `apps/roam/docs/page.md`, `apps/roam/test/editor-graph.ts` (new), `apps/roam/test/build-release.test.ts`, `apps/roam/test/text-editor.test.ts` | `TextEditor` loads the editor view, the commands, and the Markdown grammar of CodeMirror in a chunk of its own on first use. `useCollabText` loads it while the session opens, also in the Markdown reading mode. `@codemirror/state` still loads with the page, for `TextSession` and `TextClient`. Until the chunk is there, the editor shows plain text that nobody can edit. If it does not load, the editor shows an error with a reload. |
| `packages/chord/src/node/surfaces/published.ts`, `packages/chord/src/node/surfaces/README.md`, `packages/chord/test/node/surfaces/published.test.ts`, `page-scripts.ts` | The stylesheet of a plugin goes to the browser without its source map. The build still makes the map. |
| `packages/chord/src/node/surfaces/index.ts`, `apps/roam/src/server.ts` (`assetRoutes`), `apps/roam/test/assets.test.ts` | Chord exports `served`, and Pi Roam answers its fixed files with it. Text files above 1 KiB of the types that Chord compresses, such as `/tokens.css`, go out with Brotli to a browser that accepts it. |
| `apps/roam/plugins/chrome/messages.ts`, `apps/roam/plugins/transcript/messages.ts` | The calls that make the texts are marked `/* @__PURE__ */`, so a plugin that imports something else from these plugins gets no copy of their texts. |

## Tests, packages, and the installer

| Path | Local change |
| --- | --- |
| `apps/roam/src/api/v1/testing-page.ts`, `apps/roam/src/api/v1/testing/page/`, `currentCase` in `apps/roam/src/api/v1/testing/waits.ts`, with their entry in `apps/roam/package.json`, `apps/roam/tsconfig.build.json`, `apps/roam/test/api-surface.test.ts`, the name `testing/page` in the lists of `apps/roam/src/install.ts`, `apps/roam/scripts/test-changes.ts` and `apps/roam/test/plugin-api-boundary.test.ts`, and the three packages `jsdom`, `@types/jsdom` and `@testing-library/user-event` | The page test tool `/v1/testing/page`, which upstream removed in 1.12.0. The page tests of `plugins-local/` need it. In a sync, keep these files, and fit them to the API. If a new page test needs no stand-in, write it with `/v1/testing/component`. |
| `apps/roam/test/assert-operands.test.ts` | The check for page elements in comparing assertions reads the tests of `plugins-local/` too. |
| `apps/roam/scripts/install-pieces.ts` (`DESIGN_FILE`), `apps/roam/docs/install.md` | The installer leaves out the 42 files `*.tokens.figma.json` of `@earendil-works/design-tokens` (1.9 MB). The package does not export them, and nothing reads them. |
| `packages/chord/package.json`, `packages/coding-agent/package.json`, `package-lock.json`, `packages/coding-agent/install-lock/package-lock.json` | Newer versions of packages than upstream has, such as `ws` and `minimatch`. In a sync, keep the higher version of each package. |
