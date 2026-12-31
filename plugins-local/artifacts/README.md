# Artifactr

Artifactr shows the HTML and Markdown pages that you or your agents stored with the program `artifactr`. You find, read, archive, and delete them in Pi Roam. Only the owners of the Pi see the pages, their list, and their number. To store a page or to give it a new title, use `artifactr` itself.

Warning: The scripts of a stored HTML page run as soon as you open it. Such a script can send the text of the page to another computer. Store only pages that you trust.

| You want to | Read |
| --- | --- |
| Find, open, archive, restore, or delete a page | [Work with stored pages](docs/work-with-pages.md) |
| Look up a setting, a limit, or the reason why a page does not show | [Reference](docs/reference.md) |
| Decide which pages you can trust it with | [What a stored page can do](docs/protection.md) |
| Change the plugin | [Develop Artifactr](docs/develop.md) |

## Open the list

Press **Artifactr** in the title bar. On a phone with the plugin `tenant.bar`, press **Pages** first. The number at the link says how many pages you have not opened yet.

On a wide screen with the plugin `tenant.hc-window`, the list opens beside a coordinator, which is the terminal of the agent that leads the work. Otherwise it opens on its own.

## Set it up

One computer holds the store, the folder with your pages. It needs `python3`, and `servr` or `artifactr` from [tenant-pi](https://github.com/ryg40/tenant-pi-core). servr does not have to run.

When the store is on the computer of the Pi and [the plugin finds tenant-pi](../../docs/plugins.md#pages-that-wait-for-tenant-pi), there is nothing to set. **Artifactr** has no entry in the title bar until then. The reference has the settings for [a program in another place](docs/reference.md#the-program-in-another-place) and for [a store on another computer](docs/reference.md#a-store-on-another-computer).

## Walkr sessions

Walkr is a part of tenant-pi in which an agent asks you to compare or comment on something. The tab **Walkr** lists the sessions that wait for you. It cannot answer them. For that, use the plugin `tenant.servr`: it shows a session and takes your answer. The tab **Walkr** is then hidden here.
