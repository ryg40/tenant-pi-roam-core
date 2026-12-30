# Memory

`tenant.memory` shows what the agents remember in OpenViking, for the owners of the Pi only. It writes nothing, and its
reads run no tool (see "What is kept safe").

- **The list:** every memory, the newest first, with a choice of the project and the kind.
- **A memory:** its own address (`~memory/<path>`), its text as Markdown, its address in OpenViking, and the other
  memories that it names.
- **The search:** by meaning (OpenViking's `find`, the best 30) or for the exact words (its `grep`), over every project,
  each with a part of the text. A search has an address too (`~search/<by>/<text>`).
- **The server:** whether it answers, its version, the user of the key, the parts that it calls not ready, and the last
  request of this plugin that failed.
- **Beside a session:** "Memory" in the "+" menu opens a panel that searches for the name of the session or for other
  words. It searches when the owner submits it.

The page opens from the title bar: beside a coordinator in the window of `tenant.hc-window`, when that plugin is there and
the screen is wide, else on its own. It fits from a width of 320 px. A person who is not an owner gets no link, no menu entry and no answer,
and nothing is asked of OpenViking for them.

**The page is light, also on a dark device.** It is dark only when you choose the Theme "Dark" in the preferences of Pi. Its
colours are those of `tenant.torch-light` while Light colours is `Torch`, else Pi's own light ones, which
`light-page.module.css` holds. The panel beside a session follows the session: it is dark on a dark device.

## Open in the browser

**The button with the globe, "Open in the browser", opens the same page on servr's own address.** It is at the top right
of the page, and in the head of the panel when the page shows beside the terminals. It is a plain link, so the desktop
apps give it to the browser of the system. The link has no token and no session of Pi: servr asks for its own sign-in.

The search opens as the same search on servr. The list and an opened memory open servr's start page of Memory, because
servr names a memory by an id that this plugin does not know.

The address is `publicOrigin` in servr's configuration (`tenant-servr/config.json` in the configuration folder) of the
computer of the Pi. Only this one value leaves the file. Without one, or when it is not an https origin, there
is no button.

`pop-out.tsx`, `pop-out.module.css` and `servr-address.ts` are the same files in `servr`, `artifacts`, `configuratr`,
`memory` and `hc-chat`: change all of them together. No test compares them.

## Which server and which key

The plugin takes the connection that the agents of this computer have, in this order:

1. The file that `connection` in `tenant.memory.json` names, and nothing else. `tenant.memory.json` is in the Pi's
   config folder (`pi-roam paths` names it). The file has the form of `ovcli.conf`: `url`, `api_key`, and `account` and
   `user` where the server needs them.

   ```json
   { "connection": "/path/to/ovcli.conf" }
   ```

2. `OPENVIKING_URL` (or `OPENVIKING_BASE_URL`), `OPENVIKING_BEARER_TOKEN` (or `OPENVIKING_API_KEY`), `OPENVIKING_ACCOUNT`
   and `OPENVIKING_USER` in the environment of the Pi.
3. The file that `OPENVIKING_CLI_CONFIG_FILE` names, else `~/.openviking/ovcli.conf`, for what the environment does not
   name.

**A key shows the memories of its own user only.** When the agents use another key than `ovcli.conf`, the page is
right and still does not show what they remember: the line under the title names the user. Set `connection` then. An
environment variable does not do it when the Pi is a service with an environment of its own.

This is a short form of `resolveConnection` of the OpenViking plugins. It does not know their `plugin` sections, `ov.conf`
or `OPENVIKING_CREDENTIAL_SOURCE`, and it never uses `root_api_key`. The file is read again for each request, so a new
key needs no restart.

**The agents have this key too, on purpose.** The variables of step 2 are those of your agents, so Pi Roam does not take them out
of the sessions, as it does with a key that a plugin names. Without them the OpenViking tools of an agent could stop. To
give Pi Roam a key of its own, name a file in `connection`. An agent of the same user can still read that file.

## What it asks, and when

| What | Requests |
| --- | --- |
| The page or the panel opens, or "Read again" | `fs/tree` for the user's memories and for the projects, `/health`, `/ready` |
| A memory | `fs/stat`, `content/read` |
| A search | one `search/find`, or two `search/grep` |

- Nothing runs by a timer, and while no page is open there are no requests. All pages share one list. The page names
  the time of the list and the time of the last check of the server. A page that opens less than a minute after a good
  read shows that list and asks nothing.
- The list belongs to the address, key, account and user that it was read with. When a page opens, reads again, picks a
  filter or searches, the plugin compares them with the valid ones. When one differs, the old list goes for all pages and
  a new read starts. Until then a page that is open keeps the old list: nothing watches the file.
- A lost connection to Pi starts no request. The page hides what it shows behind "No connection" and shows the same
  again when the connection is back; only "Read again", "Try again", a search or another memory asks anew. When Pi itself
  started again meanwhile, its list is gone and the page offers to read it.
- Limits: 20,000 entries for each of the two trees (the page says when there are more), 16 MiB for an answer, 30 s for a
  list or a search, 10 s for the rest, 8 requests at a time.
- When a read fails, the last list stays with its time and the reason. Without a usable connection (no file, a broken
  one, no address) the list goes.

## What is kept safe

- The key goes to the server in a header and nowhere else. A failure is one of nine words of this plugin: no text of the
  server, of `fetch` or of the file goes to a page or a log. A redirect is refused, so the key follows none.
- Each `content/read` has a line limit (`offset=0`, `limit=16777216`). Without one the server runs its "Live Context"
  step: when the text of the memory starts with a front matter of `type: OpenViking Live Context`, it calls the tool that
  the text names, with the arguments of the text and the rights of the key. Such a tool can write. A text that the limit
  cuts is larger than the 16 MiB for an answer, so the page refuses it and never shows a part as the whole.
- A privacy reference (`{{ov_privacy:…}}`) stays as it is: the plugin does not ask for raw content, which would skip
  the server's cleaning too, and it calls no privacy route.
- Only a path of a memory can be read: `memories/….md` and `peers/<project>/memories/….md` of the key's own user.
- The text of a memory is not trusted. HTML in it stays text, a picture is a link to it and does not load, and a link
  goes only to a web or mail address or to another memory.

## What OpenViking does differently than one could think

- `fs/ls` with `recursive` stops at three levels. The files of `events/<year>/<month>/<day>/` are deeper, so the plugin
  uses `fs/tree` with `level_limit`.
- `search` with `search_type: "keywords"` answers 400 on a server without a full-text index, so "Text" is `grep`. With such an index
  `grep` can look at a part of the files only (`candidate_limit_reached`); the page then says "not all results".
- `find` gives no times. The page takes them from its list; a memory that is newer than the list shows none.
