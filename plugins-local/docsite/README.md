# Docsite-Internal

The documents of each repository on this computer, in one page of Pi Roam: Markdown as Pi Roam draws it, and HTML as the drawn page in a closed frame. It is **read only**, and only an owner of the Pi can read it.

Open it in the part "Servr" of the right rail of `tenant.hc-window`, or with its link in the title bar (behind "Pages" with `tenant.bar`). The link opens it beside a coordinator when that window is there and the screen is wide, else on its own. It needs `git` on the `PATH` of the Pi, and neither hc nor servr.

## Addresses

Each one ends with `?app=tenant.docsite.docs`.

| Page | Address |
| --- | --- |
| The repositories | `/` |
| The documents of `shop` | `/-/~repo/shop` |
| One document | `/-/~doc/shop/docs/guide.md` |
| One document at a heading | `/-/~doc/shop/docs/guide.md/~at/install` |

`shop` is the name of the repository. It is the whole folder when the setting names more than one folder (see "Setting").

## What it shows

- **Repositories:** each folder directly in `~/git` with a `.git` folder of its own, with the number of its documents. The one with the newest commit on a local branch comes first. A worktree is not in the list: its `.git` is a file.
- **Documents:** `README.md` at the top, and the `.md`, `.markdown`, `.html` and `.htm` files in `docs/`, `apps/*/docs/` and `packages/*/docs/`. The title is the first heading, else the title of the HTML page, else the file name.
- **Order:** `index` or `README` first, then by file name, then the folders. When a folder has a `sidebar.yaml`, as `docs/site/` of a documentation site, its order, titles, sections and groups count. Documents that it does not name come after it.
- **Search:** each word must be in the path or in the title. It looks through the open tree: the documents of one repository, and those of operations that show there.
- **A Markdown document:** its headings are the contents, beside the text or folded above it. A link to another document of the repository opens it here, also one to a folder with a `README.md` or an `index`. A link to a file that is no document is plain text. A link to another site opens a new tab. Pictures of the repository show; a picture of another site is a link, so nothing loads from there by itself.
- **An HTML document:** it opens without its scripts, with a button to run them. Pictures, styles and scripts in other files do not show, and the page says so. A link between two HTML documents does nothing.
- **Changes on the disk:** the page looks again each 5 seconds for the open document and each 10 seconds for the lists, while you see it. In a hidden tab or a folded panel it asks nothing, and it asks at once when it shows again. An HTML document that changed starts without its scripts again.

## Setting

It is optional: `tenant.docsite.json` in the configuration folder of the Pi (`pi-roam paths`).

`folders`: these folders then count in place of `~/git`.

```json
{ "folders": ["~/git", "/path/to/more"] }
```

With more than one folder in the setting, the name of each repository is its whole folder, for example `~/git/shop`, in the list and in its address. So an address never leads to a repository of the same name in another folder. An old address with the short name `shop` then finds nothing: open the repository from the list again.

`operations`: the repository with the documents of operations, by its name in the list. Without it nothing else changes.

```json
{ "operations": "ops-docs" }
```

- It has one folder for each repository, and one file for each ticket: `docs/<repository>/<key in lower case>-<title>.md`, for example `docs/shop/harb-36-renew-the-certificate.md`. Documents that belong to no repository are in `docs/no-repository/`.
- The documents in `docs/shop/` show at the repository `shop` in the part "Operations", as soon as Git tracks them. All documents also show in `ops-docs` itself.
- In the name of such a folder, write `%25` for each `%` of the repository's name. When the name is a whole folder, write `%2F` for each `/`: `docs/~%2Fgit%2Fshop/`.
- Two short names do not fit: a repository named `no-repository` shows the documents that belong to none, and one whose name starts with a dot shows no documents of operations.
- A name that is not in the list shows above the list as a wrong setting. The documents of the repositories show as before.

## What is not shown

- **Other computers.** This version reads only the computer of the Pi.
- A file that Git does not track, or that Git ignores, also one that was added by force. Also no document below a name that starts with a dot, such as `.local/`.
- A file behind a link: a link in the place of the file, or of a folder on the way to it.
- A document over 2 MB, a picture over 6 MB, and a document that is not UTF-8. A document of more than 1 MB takes a moment to draw.
- There is no search over all repositories, and nothing can be edited.

## For other plugins

The server part of another plugin can ask where the repositories and the one for operations are, and for the address of a document's page: the local contract `places` in `contract.server.ts`. The other plugin names the person who asks, and only an owner gets an answer. This plugin itself writes nothing. `tenant.issues-to-jira` finds the place this way and writes a document there from a Jira ticket, at the press of an owner.

## How a path is guarded

The server decides, and the page sends only a name and a path.

1. The name must be the one of a repository in the list. A link in `~/git` is none.
2. The path must be in `git ls-files`, as a regular file, and not ignored. So `..`, a whole path and a changed name are refused.
3. The real path on the disk must be the written one, so no link is on the way.
4. The file is opened without following a link, and the open file is compared with that path once more (`files.ts`).

The configuration of a repository is not trusted: the Git commands here only read, and start no hook, monitor, pager or transport (`git.ts`). A document is not trusted either: a text that is made to be slow to read does not stop the Pi (`title.ts`).

## The frame of an HTML document

The answer of the route has the policy itself: a `sandbox` without `allow-same-origin`, and `default-src 'none'`. So the document has an origin of its own, reaches neither Pi Roam nor its storage, and loads nothing from the network. Its address is for one load, one owner and a frame only.

Warning: with its scripts on, a document could still send its own text away over WebRTC, which no content policy stops. So press "Run its scripts" only for a document that you trust.

## Parts that other plugins have too

A plugin cannot import from another one.

- The same file: `known-elements.ts` (`tenant.artifacts`), `light-page.module.css` (each page of servr). Change them together. `scripts/plugin-contracts.test.mjs` compares the second one.
- The same way: `frame-route.ts` and the frame in `html-document.tsx` (`tenant.artifacts`), `useFollowed` in `hold.ts` and the check of the open file in `files.ts` (`tenant.hc-files`), `useShows` in `route.ts` (`tenant.configuratr`).
- Not taken from `tenant.hc-files`: its copy of the index and its limits for hostile repositories. They are for commands that compare files; the commands here do not write the index.

## Develop

`docs/branches.md`, "Local plugins", has the commands to check and to install it.
