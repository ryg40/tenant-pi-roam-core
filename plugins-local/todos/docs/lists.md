# Work with your lists

Add to-dos, give them dates, and send one to an agent. This page also says what happens when two pages change the same to-do.

## Add a to-do

1. Choose the list. **All** shows the to-dos of every list, but you cannot add one there. For a project without a list, press **New list**, and choose the project, a folder, or a name of your own.
2. Type the text. For a date, add one of these words:

	| Word | Date |
	| --- | --- |
	| `@today`, `@tomorrow`, `@yesterday` | That day |
	| `@fri`, or another weekday | The next Friday, never today |
	| `@2027-01-04` | That day |

3. Press **Add**.

The last such word counts. Another word with `@` stays in the text. The day is that of your browser, not of the computer of the Pi.

The first due to-do is on top, and those without a date come last. The page keeps a list as long as it has a to-do.

## Send a to-do to an agent

You need [the plugin `tenant.hc-chat`](../README.md#what-it-needs).

1. Press the arrow at an open to-do.
2. Choose the agent. Its chat opens, with the text of the to-do in the box, after a draft that is there.
3. Read the text, and send it in the chat.

The date and the project do not go into the text. This plugin sends nothing itself, and it does not tick the to-do. While the last message of that chat is not settled, the text waits, and the chat says so.

## When two pages change a to-do

All open pages show the lists live, and each change names one to-do. A tick on one page and an edit on another both count.

Warning: **Take mine** and then **Save** replaces the text and the date from the other page with yours. **Cancel** or a reload drops your unsaved text.

If somebody changed the text or the date while you edit it, your text is not saved. The editor shows the new words. Press **Take mine**, then **Save**, or press **Cancel**. If somebody deleted the to-do, you can press **Add it again**.

An editor with unsaved text stays open when you go to another list or another page of Pi Roam.
