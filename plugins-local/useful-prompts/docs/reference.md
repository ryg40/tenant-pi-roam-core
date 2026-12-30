# Reference of Useful prompts

This page lists the keys of the search, the groups of the list, the signs in a row, and what the plugin stores.

## Keys in the search

| Key | What it does |
| --- | --- |
| Down, Up | Marks the next row, or the row before |
| Enter | Copies the marked row |
| Ctrl+Enter, on a Mac Cmd+Enter | Shows or hides the text of the marked row |
| Shift+Enter | Selects the marked row, or takes it out of the selection |
| Escape | Empties the search. In an empty search in a narrow window, it closes the drawer around it |

You can change these keys and Alt+Shift+P in the settings of Pi Roam. After a copy the focus stays in the search, so your next key goes to no terminal.

## Show by

| Show by | Groups | Order in a group |
| --- | --- | --- |
| **Topic** | The topics, for example "Explore an idea" | Your stars, then the weight |
| **Weight** | **Light**, **Medium**, **Heavy** | Your stars, then the topic |
| **My stars** | 4, 3, 2, 1, **Not rated** | The topic |
| **Name** | None | A to Z |

The weight says how much work a prompt causes. A light one shapes the next answer. A medium one is work for one agent. A heavy one takes several agents, or hours. The line below the title of a row begins with the weight. When you show the list by weight, it begins with the topic.

## What a row says

A line with a warning sign says what the text needs. A row without it works alone.

| Words | Meaning |
| --- | --- |
| **names …** | The text sends the agent to another prompt, a skill, a file, or a command |
| **has 3 more files** | Files stand beside the text, and **Copy** leaves them out |
| **written for Cursor** | The text uses the tools or folders of Cursor |
| **starts other agents** | The agent has to start more agents |
| **uses …** | The text uses these programs |

The line is about the stored text or the original, whichever **Copy** takes. It does not follow your own changes.

For an original text, a program looks for these things. It can name something that is not missing, and it can miss something, for example "Consult Hillclimb playbook". For the adapted texts and the concepts, a person wrote down what they need.

## What is stored

| What | Where |
| --- | --- |
| Your stars, and the model that you chose for **Find prompts** | In the database of this Pi, for each person |
| **Show by**, the filters, the choice of **All**, **Prompts**, or **Concepts**, whether the block in the left rail is folded, and the coordinator that you chose last | In this browser |
| Your request to **Find prompts**, and the answer | In the [archived sessions](prompt-builder.md#which-model-answers) of this Pi |
| Your selection, your search, your changes, and the text in the Prompt Builder | Only in the open page, until you load it again |

All your devices show the same stars. Only you can read and change them in Pi Roam, and no agent can. When a person is removed from the Pi, their stars and their model go too, if this version of the plugin runs at that time.
