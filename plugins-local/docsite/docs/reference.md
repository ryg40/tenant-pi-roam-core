# Reference of Docsite-Internal

This page lists which repositories and documents show, in which order, the setting, the addresses, and the limits.

## Which repositories show

The list has each folder directly in `~/git` that has a folder `.git`. A worktree has a file `.git` instead, so it is not in the list. A link to a repository is not in it either.

The first repository is the one with the newest commit on a local branch. Only the computer of the Pi is read.

## Which documents show

- `README.md` at the top of the repository.
- Files that end in `.md`, `.markdown`, `.html`, or `.htm`, in `docs/`, `apps/*/docs/`, and `packages/*/docs/`.

These do not show:

- a file that Git does not track
- a file that Git ignores, also when somebody added it by force
- a file or folder whose name starts with a dot, such as `.local/`, and all that is in it
- a file behind a link, also when only a folder on the way to it is a link

The title of a document is its first heading. Without one, it is the title of the HTML page, else the file name.

## The order

In each folder, `index` or `README` comes first, then the other files by name, then the folders. When a folder has a file `sidebar.yaml`, as a documentation site has it, its order, titles, sections, and groups count. Documents that it does not name come after it.

## The search

Each word must be in the path or in the title. The search looks in the repository that is open, with the documents of operations that show there. There is no search over all repositories.

## Markdown documents

| Part | What it does |
| --- | --- |
| The headings | They are the contents, beside the text or folded above it |
| A link to another document of the repository, or to a folder with a `README.md` or an `index` | It opens the document here |
| A link to a file that is no document | It is plain text |
| A link to another site | It opens a new tab |
| A picture of the repository | It shows |
| A picture of another site | It is a link, so nothing loads from there by itself |

## HTML documents

| Part | What it does |
| --- | --- |
| Scripts in the document | They [run at once](protection.md) |
| Pictures, styles, and scripts in other files | They do not show, and the page says so |
| A web link | It opens a new tab |
| A link inside the document | It stays in the document |
| Any other link, also to another document | Nothing |

An HTML document can stay empty in Safari before 16.4, or behind a proxy that removes the header `Sec-Fetch-Dest`.

## The setting

The file `tenant.docsite.json` is optional. It is in the configuration folder of the Pi, which the line `config` of `pi-roam paths` names. If you start Pi Roam with `--pi` or `--dir`, add that option to the command.

| Key | Value | Without it |
| --- | --- | --- |
| `folders` | Up to 20 folders with repositories. Each begins with `/` or `~/` | `~/git` |
| `operations` | The name of the [repository for operations](operations-repository.md), as the list shows it | No repository has this part |

The list takes the place of `~/git`. So name `~/git` too, if you want to keep it:

```json
{ "folders": ["~/git", "/path/to/more"] }
```

With more than one folder, the name of each repository is its whole folder, for example `~/git/shop`. So an address never leads to a repository of the same name in another folder. An old address with the short name `shop` then finds nothing. Open the repository from the list again.

## Addresses

Each address ends with `?app=tenant.docsite.docs`.

| Shows | Address |
| --- | --- |
| The repositories | `/` |
| The documents of `shop` | `/-/~repo/shop` |
| One document | `/-/~doc/shop/docs/guide.md` |
| One document at a heading | `/-/~doc/shop/docs/guide.md/~at/install` |

## Limits and times

| What | Value |
| --- | --- |
| A document | 2 MB, in UTF-8. Over 1 MB, it takes a moment to draw |
| A picture | 6 MB |
| A change of the open document shows after | About 5 seconds |
| A change of a list shows after | About 10 seconds |

While the browser tab is hidden or the panel is folded, the page asks for nothing. It asks at once when you see it again. An HTML document that changed loads again.
