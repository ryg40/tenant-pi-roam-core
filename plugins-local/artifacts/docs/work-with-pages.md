# Work with stored pages

Find a stored page, read it, show it beside a coordinator, and archive, restore, or delete it.

## Before you begin

[Open the list](../README.md#open-the-list). It has two parts: **Live**, and **Archived** for the pages that you put away.

Warning: The scripts of a stored HTML page run as soon as you open it, and can send its text to another computer. If you do not trust a page, do not open it. Read [what a stored page can do](protection.md).

## Find a page

Type a part of the title, the file name, the repository, or the type into the search field. Every word must match. To search in one repository, type `repo:` and its name, for example `repo:shop`.

You can also choose what shows, and in which order. On a small screen, press **Filters** first:

- **New only** shows the pages that you have not opened yet. They have the mark **NEW**.
- **Repo** shows the pages of one repository.
- **Sort** changes the order.
- **Gallery** shows larger pictures.

**Group by repo** stands above the list, and puts the pages of a repository together.

The list keeps your filter, order, view, and page number while you open a page or visit another part of Pi Roam.

To see the picture and the facts of a page without opening it, press its row. They show under **Preview & details**, beside the list or on a small screen over it.

## Open a page

Press the title of the page, or **Open viewer**. Ctrl+click, Cmd+click, and a middle click open it in a new browser tab. A live page then counts as opened, in servr too. An archived page does not, and neither does a page that you only download.

| You want to | Do |
| --- | --- |
| Go back to the list | Press **All pages** |
| Load the page again, in its newest version | Press **Open again** |
| Read a version that replaced the one you see | Press **Show the new version**. Until then, the old one stays, and you cannot archive it |
| Open the page on the address of servr | Press **Open in the browser**. The button is there when [servr has a public address](reference.md#the-address-of-servr). servr asks for its own sign-in |

A stored HTML page can lead itself away from its content. Then press **Open again**. When no such button shows, go back to the list and open the page from there.

## Show a page beside the coordinator

You need the plugin `tenant.hc-window` and a wide screen.

1. Hold Shift and click the title of the page in the list. With the keyboard, press Shift+Enter on it. In an open page, press the button with two columns.
2. To see the list again, press **Back to the list**. To see your other views again, press **Close, and show the other views again**.

The page fills the part to the right of the coordinator. Your other views are only hidden, and only on this screen. Without a coordinator, the page opens on its own. [The window of terminals](../../hc-window/docs/open-a-page.md#read-a-stored-page-beside-the-coordinator) describes the rules.

## Archive or restore pages

To tick pages on a small screen, press **Select** first.

1. For one page, press **Archive** in its row. For several, tick them, and press **Archive** at the bottom.
2. To take it back, press **Undo**. The message with this button closes after 8 seconds.

Later, open **Archived**, and press **Restore**.

**Select all new** ticks every page that you have not opened, also on other pages of the list. It works only without a search and without a repository. **Mark as seen** then takes their mark **NEW** away without opening them.

## Delete pages

Warning: You cannot undo a deletion.

1. Archive the page. Only an archived page can be deleted.
2. Open **Archived**, and press **Delete…** in the row of the page. For several, tick them, and press **Delete…** at the bottom.
3. Read the titles in the window. Press the button **Delete 1 permanently**, which has the number of your pages.

## When a change does not work

The message at the bottom left stays open until you close it or the change works. It names each page that is left.

- For a page that failed, press **Retry**. The list first reads the store again. It sends the change only for a page that is still as you saw it.
- **Not confirmed** means that the answer of the store got lost. The change can be done or not. Look for the page in the list before you press **Retry**.
- When a page changed in the meantime, a note says so. Look at that page before you change it.
- `REPLACE_INTERRUPTED` means that somebody replaced the page and did not finish. **Retry** cannot repair it. The message shows the command for a shell.

**Close** also stops a **Retry** that is still reading the store. A change that is already on its way goes on, also when you leave the list.
