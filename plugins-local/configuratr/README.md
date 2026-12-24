# Configuratr

`tenant.configuratr` shows the Configuratr section of servr in Pi Roam: how the agents of the Pi's machine are set up.
Only an owner of the Pi gets it. The page opens from the title bar: beside a coordinator in the window of
`tenant.hc-window`, when that plugin is there and the screen is wide, else on its own. It fits from a width of 320 px. A
person who is not an owner, and an agent of a session, get no link, no value and no way to change one.

| Section | What it shows | Can change |
| --- | --- | --- |
| Skills | each skill of the kit, on or off for each harness | yes |
| Extensions | the packages and extensions of Pi | no |
| Role models | the model and thinking level of each Herdr role, the reviewer slots, the start values | roles and slots |
| Settings | the keys of each harness that servr lists | those that servr changes |
| Accounts | the slots of Codex, and which one is active | no |
| Kit modules | each module of the kit with its state and version | no |

`harnesses.ts` names the harnesses that show and what is special about each. A part of servr's answer for another one is
left out.

servr does not have to run. Its files must be on the Pi's machine, with `python3`.

## Configuration

The plugin finds servr from the program `servr` in `PATH`, then in `~/.local/bin`. For another place, set the folder of
servr's package in `tenant.configuratr.json` in the Pi's config folder (`pi-roam paths` names it):

```json
{ "servr": "/path/to/packages/servr" }
```

The kit and the profile are the ones of servr's own configuration (`configuratr.kit`, `configuratr.profile`). The home
folder is that of the user who runs the Pi.

## How it reads

`bridge.ts` holds a short Python program. The plugin runs it with `python3 -I -B`, without a shell, and sends the
question on standard input. The program loads servr's own modules (`configuratr_page.py`, `configuratr_skills.py`) and
prints their values as JSON. Accounts come from `codex-account status`.

- The setup is read when a page opens, then each 60 seconds while one shows, and with "Read again". The kit modules are
  read each 10 minutes, because their inventory takes seconds of a processor. Nothing is read while no page shows it.
- All owners' pages share one read. When a read fails, the last values stay with their time, the reason and "Try again".
- Limits: 40 s for a read, 80 s for the inventory, 20 s for an account program, 4 MiB for an answer. A program over its
  limit ends with all the processes that it started.
- A settings file that is there but can't be read gives "Not known" with its path, never "Off", "None" or "Not
  set". This is for the skills of Pi, the extensions and the start values. servr itself takes such a file as empty.
- When no slot of a service is reported as active, the page says that the active account is not known.
- A package of Pi is off only with an empty list of extensions. A list that only leaves files out keeps the others on.

## How it changes a value

The plugin has no rule of its own on what can change and how a file is written. These are `configuratr_write.py` and
`configuratr_skills.py` of servr.

1. **Review.** servr checks the change and gives the file, the value before and the value after. Nothing is written.
2. **Save.** servr reads the file again. When its bytes are not those of the review, it refuses and writes nothing.
3. **Backup.** For a setting, a role, a slot or a skill of Pi, servr copies the file to `<name>.bak-<UTC time>` beside
   it, then replaces it in one step. The page shows the path of the copy.

- **No save without its copy.** The plugin reads servr's copy again and compares it with the file. When the copy fails,
  the save is refused with the reason, before anything is written. `saves-bridge.ts` puts this around servr's function.
- servr makes no copy of its record of skills that are off. The plugin adds one beside the record, when there is a
  record already.
- A review is good for one save. A second click, or a save that is sent again, finds no review and changes nothing.
- One save goes at a time. A save that gives no answer says that it may have been made, and the page reads again.
- servr's version of a file is a hash with a key that servr makes at its start. A review and its save are two runs of the
  program here, so the plugin gives both one random key. The version stays on the server; the page gets only a ticket.
- The plugin does not use `POST /api/configuratr/save`: servr takes it only from a browser that signed in to servr. Its
  command line token gets 401.

## Taking a save back

"Last saves", at each settings file and at the role models, lists the 10 newest copies of the file that can be read,
and each broken copy between them. servr makes the same copies in the same place, so its own saves are in the list too.
Each copy names the keys that changed until the next one, also those that another program changed meanwhile.

- A copy gets the same review as a change, then Save. The save is refused when the file or the copy changed since.
- Only the keys that a save here can change come back, for Pi also the list `skills`. Each other key, such as the hooks,
  the packages or a login, stays as it is now, and the review says when the copy differs there.
- The file as it was before is copied first, so this can be taken back as well.
- When one of the values that differ has a hidden part, now or in the copy, the review is refused.
- To take back a skill that is a link, turn its switch.
- A file that is no valid JSON now can't be repaired here: copy a `.bak-` file over it by hand.
- Nobody removes old copies: neither servr nor this plugin.

servr has a copy but no function to take it back. This one uses servr's lock, version, copy and replace.

## What never reaches the page

- servr itself leaves out `env`, `hooks`, `permissions` and each key whose name can mean a secret.
- `veil.ts` then goes over each text of servr, also over its error texts. It replaces mail addresses, UUIDs, AWS
  account IDs (12 digits, also in an ARN), `user:password@` before a host, query values, values after words such as
  `token`, `Authorization` or `--api-key`, known forms of tokens and long random text with `[hidden]`.
- A setting, role or slot whose present value has a hidden part cannot change here: the server refuses its review. So
  a new value with an AWS account ID is written whole, and after that only a change by hand in the file can replace it.
- An account shows as its slot only ("Codex 2"). Other parts of the output are not read.

`veil.ts` knows forms, not meanings. A secret that looks like a common word, in a key that servr lists, would show.

## Differences from servr

- **servr changes values only on its local address. Here an owner can change them from each address on which the Pi
  answers.** The sign-in of an owner and the review stand in the place of the local address.
- Accounts are extra: servr has no such section.
- Packages and extensions are read-only, as in servr: they load code at the next start.
- `codex-account status` does not say if a login is valid.
- What servr calls a snapshot is its page as an HTML file for another host, made after a save. It holds no file to
  restore. **A save here makes none, also when servr's key `configuratr.snapshot` is set.** Press `Save snapshot` in servr.
- There is no Explanations part and no link to another host.
- servr has no list of its copies and doesn't take one back.
- One review holds one skill switch. servr can save more boxes at a time.

The plugin uses functions of servr's modules that are no public API. After an update of servr, run the tests with its
real modules, as below. When a function is gone, the page says that the read failed, and nothing is written.

## Development

`sh plugins-local/check.sh configuratr <release folder>` checks and tests a copy of this folder.

The tests work on a new scratch home with invented secrets, never on the home of the user. By default they use a small
stand-in for servr. `CONFIGURATR_SERVR=<path to packages/servr>` in the environment of `npm test` uses servr's real
modules on the same scratch home.
