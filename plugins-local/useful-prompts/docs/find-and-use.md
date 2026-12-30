# Find and use a prompt

Find a prompt by what you want to happen, copy it or put it into a chat, rate it, and use several together.

## Copy a prompt

1. Press Alt+Shift+P. The search in the left rail gets the focus. Without that rail, the page opens.
2. Type what you want to happen, for example `too long` or `prove it`. You do not have to know the name of a prompt.
3. Go to the row that you want with the Down and Up keys. If it has a line with a warning sign, the text needs something that is not in it. The reference says [what each sign means](reference.md#what-a-row-says).
4. Press Enter. The row says **Copied**.
5. Paste the text into your message to the agent.

A browser gives a page the clipboard only on `https` and on the computer of the Pi itself. Without it, the page shows a field with the text, already selected. Copy it with the keys of your browser.

## Read or change the text first

1. Press the row. The text opens in its place.
2. Change the text if you want to. **Undo my change** brings the stored text back.
3. Press **Copy**. It takes the text as you see it.

Your change stays until you load the page again, also when you close the row or search. The closed row then says **Changed**.

An open row can have more buttons:

| Button | What it does |
| --- | --- |
| **Show the original** | Shows the text of pstack in place of the one that was adapted to work with any agent. **Copy** then takes the original, and the closed row says **Original** |
| **Copy the whole card** | Copies a concept with its idea. **Copy** takes only its prompt |
| **Copy with its files** | Copies the text with the files that stand beside it, each below its name. Above 256 KB of files there is no such button |

## Put it in the chat

This needs the plugin `tenant.hc-chat`, and a chat that you opened since you last loaded the page. The text goes to the chat that you see. If you see several or none, it goes to the one that you used last. It never goes to a terminal.

1. Press **Put it in the chat**. In the left rail and in a narrow window, the button shows only an icon. Its tooltip names the chat.
2. Wait for the line below the row. It says which chat has the text, or why none took it. If you leave before that, the text can stay out.
3. Go to the chat, read the message box, and send the message yourself.

Words that are in the message box already stay there, above the new text.

## Give stars

Prompts with more stars stand higher in their group. If you press **Find prompts**, your model provider gets your stars too.

1. Press one of the four stars of a row. A small window opens. One star is "Not for me", and four stars are "One of my best".
2. To correct the number, press another star or a key from 1 to 4.
3. Press **Save** or Enter. **Cancel**, Escape, and a press outside the window change nothing.

To take a rating away, press a star of the row, then **Remove my stars**.

## Sort and filter the list

- To see only one kind, press **Prompts** or **Concepts** below the search.
- To group the list, choose an entry under **Show by**. The reference lists [the groups and their order](reference.md#show-by).
- To see only some stars, weights, or topics, press **Filter**. A line then says how many rows are left, for example "12 of 132". **Clear** beside it takes the filters away.

While words are in the search, the list has no groups, and the best match comes first. The filters still count.

## Use several prompts together

1. If a set under **Go well together** fits, press it. It replaces your selection with its own prompts, in its order. In the left rail and on a phone, press the heading to see the sets.
2. Press the box at the start of each other row that you want. The number in the box is its place in the order.
3. Look at **Goes well with**. It offers up to three more prompts, and a press adds one.
4. In the left rail, press **Copy together** or **Put it in the chat**. On the page, go on in the [Prompt Builder](prompt-builder.md).

The result names each prompt and has your changes, but no files that stand beside a text. If you selected only one prompt, you get its text alone.

A search or a filter takes nothing out of your selection. **Clear** below the list empties it.
