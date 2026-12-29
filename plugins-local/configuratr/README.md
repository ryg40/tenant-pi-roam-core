# Configuratr

`tenant.configuratr` shows the Configuratr app page of servr in Pi Roam: how the agents of the Pi's machine are set up,
compiled from servr's own Svelte components into `servr-ui/configuratr-ui.js` and mounted inside a shadow root. Only an
owner of the Pi gets it. The page opens from the title bar: beside a coordinator in the window of `tenant.hc-window`,
when that plugin is there and the screen is wide, else on its own. It fits from a width of 320 px. A person who is not
an owner, and an agent of a session, get no link, no value and no way to change one.

**The page is light (servr's Torch Light), also on a dark device.** It is dark only when you choose the Theme "Dark" in
the preferences of Pi. The notices that Pi draws are light too: in the colours of `tenant.torch-light` while its Light
colours is `Torch`, else in Pi's own light ones (`light-page.module.css`).

| Section | What it shows | Can change |
| --- | --- | --- |
| Differences | settings and skills where harnesses differ | yes |
| Settings | every key of each harness that servr lists, including tool toggles, lists and per-model levels; read-only package/extension lists | those that servr changes |
| Skills | each skill of the kit with switches, lock reasons, hints and the off-record note | yes |
| Herdr models | each role cell and reviewer slot 1 to 4 | roles and slots |
| Modules | each module of the kit catalog with its live state and version | no |
| Hooks | program name, group, event and matcher of each hook (plugin extra, after Modules) | no |
| Accounts | the slots of Codex, and which one is active (plugin extra, after Hooks) | no |
| Last saves | backup copies of each writable file, with preview and restore (plugin extra, after Accounts, and inside the detail sheet of settings and role rows) | restore after preview |

**A model field is a dropdown of the names that this machine knows now.** Its last choice, `Other value`, opens a text
field, so a new model can always be saved. These fields have a list: `defaultProvider`, `defaultModel`, a new item of
`enabledModels`, a new entry of `modelThinkingLevels`, and the model of each Herdr role and reviewer slot. The list of
`defaultModel` holds the models of the saved `defaultProvider`, so choose the provider first.

A saved name that is not in its list stays as it is. Its cell has a border in the warning colour, its row has the state
`!`, and the field says `not in the list`. The name can be wrong, so check it. It can also be right: a harness can take a
name that its list leaves out. The items of `enabledModels` get no mark, because they can be patterns.

Clicking any row opens servr's detail sheet beside the matrix on wide views (or as a modal drawer on narrow views) with
`Structured`, `Raw JSON (read-only)` and `Guide` tabs. The `Guide` tab loads explanations on demand and renders their
Markdown with servr's safe renderer (`chat-markdown.js`) over Pi Roam's host `marked` package.

`harnesses.ts` names the harnesses that show and what is special about each. A part of servr's answer for another one is
left out.

servr does not have to run. Its files must be on the Pi's machine, with `python3`.

## Open in the browser

**The button with the globe, "Open in the browser", opens the same page on servr's own address.** It is at the top right
of the page, and in the head of the panel when the page shows beside the terminals. It is a plain link, so the desktop
apps give it to the browser of the system. The link has no token and no session of Pi: servr asks for its own sign-in.

It opens `/configuratr`. The sections have no address on servr.

The address is `publicOrigin` in servr's configuration (`tenant-servr/config.json` in the configuration folder) of the
computer of the Pi. Only this one value leaves the file. Without one, or when it is not an https origin, there
is no button.

`pop-out.tsx`, `pop-out.module.css` and `servr-address.ts` are the same files in `servr`, `artifacts`, `configuratr`,
`memory` and `hc-chat`: change all of them together. No test compares them.

## Configuration

The plugin finds servr from the program `servr` in `PATH`, then in `~/.local/bin`. For another place, set the folder of
servr's package in `tenant.configuratr.json` in the Pi's config folder (`pi-roam paths` names it):

```json
{ "servr": "/path/to/packages/servr" }
```

The kit and the profile are the ones of servr's own configuration (`configuratr.kit`, `configuratr.profile`). The home
folder is that of the user who runs the Pi.

## How it reads

`bridge.ts` holds a short line-framed Python program. The plugin runs it with `python3 -I -B`, without a shell, and
keeps one warm worker for interactive reads, previews, explanations, copy listings and saves (closing automatically when
idle or shortly after the last page closes). The slow kit inventory runs one-shot so it never blocks interactive calls.
Accounts come from `codex-account status` on their own state (`AgentSetup.accounts`), so a slow account program never
holds back the matrix or saves.

- The setup and accounts are read when a page opens, then each 60 seconds while one shows, and on `Reload`. The kit
  modules are read each 10 minutes, on `Reload`, and when a page opens with modules older than 60 seconds. Nothing is
  read while no page shows it (also when folded in `tenant.hc-window`), and an unchanged periodic read updates only the
  small `readAt` timestamp instead of pushing the whole setup again.
- The lists of the model fields are read by themselves (`KitModules.known`), so they hold back neither the first paint nor
  a save: when a page opens, each 10 minutes while one shows, and on `Reload`. The names come from
  `configuratr_known.py` of servr. When a list can't be read, or servr is older than this file, the field is a text
  field without a mark. While a read runs, and without a connection, the last lists stay.
- Explanations load on demand without running the inventory, reuse the kit parse from the latest setup read, and stay
  cached until `Reload` or unmount. Backup copy listings drop on each new read, save, or reload.
- All owners' pages share one read. When a read fails, the last values stay with the time of the last good read, the
  reason and `Retry` (or `Reload`). While the connection to Pi is lost, or after a restart or unfold until a good read
  returns, an already drawn page stays mounted and `inert` under an offline, reading or failure notice so open drafts,
  the open sheet and any unknown save survive without edits on older values.
- Limits: 40 s for a read, 80 s for the inventory, 20 s for an account program, 4 MiB for an answer. A program over its
  limit ends with all the processes that it started.
- A settings file that is there but can't be read shows as `not valid` and locks its cells; Pi skill cells show `?`
  (locked) instead of `ON`/`OFF`. A hook file that can't be read adds a `?` row in `Hooks` with its path.
- When no slot of a service is reported as active, the `Accounts` group note says that the active account is not known.

## How it changes a value

The plugin has no rule of its own on what can change and how a file is written. These are `configuratr_write.py` and
`configuratr_skills.py` of servr.

1. **Preview.** Editing a cell asks servr for the diff and a version token of the file bytes. Nothing is written.
2. **Save.** `Save now` reads the file again. When its bytes are not those of the preview, servr refuses and writes
   nothing; the draft stays open with the refusal reason.
3. **Unknown outcome.** If a save loses its connection or gives no clear answer, the cell keeps the draft, shows `?` and
   `Reload`, and blocks edits until a fresh read confirms the file.
4. **Backup.** For a setting, a role, a slot or a skill of Pi, servr copies the file to `<name>.bak-<UTC time>` beside
   it, then replaces it in one step. The toast shows the path of the copy.

- **No save without its copy.** The plugin reads servr's copy again and compares it with the file. When the copy fails,
  the save is refused with the reason, before anything is written. `saves-bridge.ts` puts this around servr's function.
- servr makes no copy of its record of skills that are off. The plugin adds one beside the record, when there is a
  record already.
- A review ticket is an opaque UUID good for one save; the page receives that ticket, while the file HMAC token and the
  reviewed body stay on the server.
- A list that holds items that are not plain text (such as objects) is locked as read-only and refused on review so a
  save cannot strip those items. A skill review is bound to the resolved kit folder and each asked skill's resolved
  folder, and is refused if either changed since the preview.
- One save goes at a time.
- The plugin does not use `POST /api/configuratr/save`: servr takes it only from a browser that signed in to servr. Its
  command line token gets 401.

## Taking a save back

`Last saves` sits as a group after `Accounts` and as buttons at the bottom of the detail sheet of settings and Herdr
role rows. It lists the 10 newest readable copies of each writable file, and each broken copy between them. servr makes
the same copies in the same place, so its own saves are in the list too. Each copy names the keys that changed until the
next one, also those that another program changed meanwhile.

- Choosing a copy runs a preview, then `Save now`. The save is refused when the file or the copy changed since.
- Only the keys that a save here can change come back, for Pi also the list `skills`. Each other key, such as the hooks,
  the packages or a login, stays as it is now, and the preview warns when the copy differs there.
- The file as it was before is copied first, so this can be taken back as well.
- When one of the values that differ has a hidden part, now or in the copy, the preview is refused.
- To take back a skill that is a link, turn its switch.
- A file that is no valid JSON now can't be repaired here: copy a `.bak-` file over it by hand.

## What never reaches the page

- servr itself leaves out `env`, `hooks`, `permissions` and each key whose name can mean a secret.
- `veil.ts` then goes over each text of servr (including explanations, diffs and error texts). It replaces mail
  addresses, UUIDs, AWS account IDs (12 digits, also in an ARN), `user:password@` before a host, query values, values
  after words such as `token`, `Authorization` or `--api-key`, known forms of tokens and long random text with
  `[hidden]`.
- A setting, role or slot whose present value has a hidden part is locked in the matrix and refused by the server on
  review.
- An account shows as its slot only (`Codex 2`). Other parts of the output are not read.
- `skillsVersion` stays inside Python until `skills-preview`; the page receives only a boolean `skillsEditable`.

`veil.ts` knows forms, not meanings. A secret that looks like a common word, in a key that servr lists, would show.

## Differences from servr

- **servr changes values only on its local address. Here an owner can change them from each address on which the Pi
  answers.** The sign-in of an owner and the preview stand in the place of the local address.
- **No snapshot upload and no links to other hosts.** Snapshot upload and links to other hosts are omitted from the
  generated bundle and server output.
- `Hooks`, `Accounts` and `Last saves` are plugin extras placed after servr's `Modules` section (`Last saves` is also
  reachable from the detail sheet of settings and role rows).
- `codex-account status` does not say if a login is valid.
- One preview holds one skill switch. servr can save more boxes at a time.

## Rebuilding `servr-ui/configuratr-ui.js`

After a change to servr's Configuratr page in `tenant-pi`:

1. Ensure `npm ci` has run in `<packages/servr>/app` (provides Svelte) and at the root of this repository (provides
   esbuild).
2. Run:

```sh
node plugins-local/configuratr/servr-ui/build.mjs <path to packages/servr>
```

3. Verify the generated file matches servr with `--check` (writes nothing, exits 1 if out of date):

```sh
node plugins-local/configuratr/servr-ui/build.mjs <path to packages/servr> --check
```

`build.mjs` allows only the known servr files into the bundle, pins the sha256 of the three files replaced by stand-ins,
patches exact source snippets where servr reaches for the window or its HTTP server, and runs text-pattern checks on
bundled servr files before compilation. The build stops if servr adds an unknown file, changes a pinned file or patched
snippet, adds an unknown `kind: '...'` entry in `matrix.ts`'s `Control` type, adds a non-`@media` top-level `@` rule in
`app.css`, matches its pattern list of browser, network, unquoted/root `href`, `<svelte:...>` or snapshot references, or
breaks a CSS token palette or frame rule. These are pattern guards, not a full parser, and they do not check servr's
Python modules (run tests with `CONFIGURATR_SERVR`). It bundles servr's `chat-markdown.js` over Pi Roam's host `marked`.

## Development

`sh plugins-local/check.sh configuratr <release folder>` checks and tests a copy of this folder.

The tests work on a new scratch home with invented secrets, never on the home of the user. By default they use a small
stand-in for servr. `CONFIGURATR_SERVR=<path to packages/servr>` in the environment of `npm test` uses servr's real
modules on the same scratch home.
