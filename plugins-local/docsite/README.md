# Docsite-Internal

Docsite-Internal shows the documents of each Git repository on the computer of the Pi, Markdown and HTML, in one page of Pi Roam. Only an owner of the Pi can read it, and nobody can edit there.

Warning: The scripts of an HTML document run as soon as you open it, also in a repository that other people wrote. Such a script can send the text of the document to another computer. Open only documents that you trust.

| You want to | Read |
| --- | --- |
| Keep the documents of operations, such as the renewal of a certificate, in one repository | [Set up a repository for operations](docs/operations-repository.md) |
| Look up which documents show, a setting, an address, or a limit | [Reference](docs/reference.md) |
| Decide which documents you can trust it with | [What a document can do](docs/protection.md) |
| Change the plugin, or use it from another one | [Develop Docsite-Internal](docs/develop.md) |

## Read a document

You need `git` in the `PATH` of the Pi, and your repositories in `~/git`. For other folders, [change the setting](docs/reference.md#the-setting). The page has an entry when at least one repository is there.

1. Press **Docsite-Internal** in the title bar. With the plugin `tenant.bar`, press **Pages** first. In the window of `tenant.hc-window`, you also find it in the part **Servr** of the right rail.
2. Choose a repository. The one with the newest commit is at the top.
3. Choose a document, or type a part of its name or title into the search field. The search looks only in this repository.

On a wide screen with `tenant.hc-window`, the page opens beside a coordinator, which is the terminal of the agent that leads the work. Otherwise it opens on its own.

When a document changes on the disk, the page shows the new version by itself.

An HTML document can lead itself away from its frame. Then press **Load it again**. When no such button shows, open the document again from the list.
