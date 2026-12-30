# Useful prompts

Texts for an agent, to find by what you want to happen, to read and to copy into a message. A page with a search and a list, a link to it in the title bar, and a block in the left rail of `tenant.hc-window`. Only an owner sees them.

- **Prompts** are complete work instructions, for example `sharpen` or `interrogate`.
- **Concepts** are single ideas, for example "Say the finish condition first". Each one says when to use it, and has a short prompt with `<...>` where you put your own thing.

It needs no other program, and it has no configuration file. Nothing of a prompt runs: the plugin only puts its text into the clipboard, or into the message box of a chat of `tenant.hc-chat`. It sends nothing.

## Use it

1. Press Alt+Shift+P. The search in the rail gets the focus. Without the rail, the page opens.
2. Type what you want to happen, for example `too long` or `prove it`. No word has to be the name of a prompt. The switch "All / Prompts / Concepts" below the search shows one group only.
3. Press Enter. The row says "Copied".
4. Go to the message to the agent, and paste.

| Key in the search | Does |
| --- | --- |
| Down, Up | marks the next row, or the row before |
| Enter | copies the marked row |
| Ctrl+Enter (Mac: Cmd+Enter) | shows or hides the text of the marked row |
| Escape | empties the search. In an empty search it closes the drawer around it, in a narrow window |

The keys are commands of Pi Roam, so you can change them in its settings. The focus stays in the search after a copy: no key goes to a terminal until you choose one.

A press on a row shows the text in its place. You can change it before you copy it: "Copy" then takes your text. The change is not kept. For a concept, "Copy" takes the prompt, and "Copy the whole card" takes the idea too.

## Put it in the chat

With the plugin `tenant.hc-chat`, each row has a second button beside "Copy". In the rail and in a narrow window it shows only its icon. It puts the text, as you see and changed it, into the message box of a chat. You read it there and press "Send" yourself.

- **Which chat:** the one that shows on this page. Of several, the one that you used last. When none shows, the one that you used last on this page; a reload forgets it. The tooltip of the button and the line after a press have its name.
- **Words in the box stay.** The text goes below them, and the line says so. All tabs of the browser show it.
- **When it cannot go in,** the line says why, and nothing changes: no chat was open, a message is on its way or not known, the agent waits for an answer, the chat takes no text, its terminal ended, another terminal has its address, or the browser has no room. "Copy" still works.
- **Wait for the line** before you go to the chat. When none shows, the page asks hc first, and the other buttons rest until then. If you leave before the line comes, the text can stay out.
- **The line tells what happened.** It goes with the next mark of a row, a search or a copy.
- **A terminal is not a chat.** When you work in a terminal, the text goes to the chat that you used last, never to the terminal.

## What a row says

A text can name things that are not in it. Then the row has a line with a warning sign:

| Words | Meaning |
| --- | --- |
| `names …` | The text sends the agent to another prompt, a skill, a file or a command |
| `has 3 more files` | Files stand beside the text. "Copy with its files" in the opened row adds them, each below its name |
| `written for Cursor` | It uses the tools or folders of Cursor |
| `starts other agents` | The agent has to start more agents |
| `uses …` | It uses these programs |

A row without this line works alone. For the original texts the rule is careful: it takes each piece of code that it does not know for a thing that is missing, and each path such as `folder/file.ext` or `../folder/file.ext` too (`needs.mjs`). A skill or a playbook that the text names without a mark counts only after some words, as in "the X skill" or "run X playbook". The rule misses others, for example "Consult Hillclimb playbook". The adapted texts and the concepts say it themselves, in their files. Prompts with more than 256 KB of files have no copy with files.

## The clipboard

A browser gives a page the clipboard on https and on the computer of the Pi itself (`http://127.0.0.1`). When it refuses, the text opens and is selected, and the page says so. Then copy it with the keys of the browser.

## The texts

They come from pstack, a pack of skills with a guide, in [cursor/plugins](https://github.com/cursor/plugins/tree/main/pstack), at one commit, which the page names. Their license is [LICENSE.pstack](LICENSE.pstack). `prompts.json` holds all of them, and the import writes it.

| Texts | Where | What they are |
| --- | --- | --- |
| Prompts | `prompts.json` | The skill without its front matter, else byte for byte |
| Adapted prompts | `adapted/<name>.md` | The original names Cursor, its files, models or commands. This text works with any agent. "Show the original" gives the original, byte for byte |
| Concepts | `concepts/<name>.md` | One idea of the guide each, in own words, with a prompt |

`setup-pstack` and `poteto-help` are not in the list: they are only about the pack itself. `poteto-mode` has the title `working-rules`.

**To change an adapted text or a concept,** edit its file, then run the import with the same commit. Its front matter has these lines:

| Line | Meaning |
| --- | --- |
| `source` | The file below `pstack/` that it comes from, and after ` # ` the heading. There can be more than one |
| `commit` | The commit of the source that you compared it with |
| `description`, `title` | Of an adapted text: its line in the list, and a title in place of its name |
| `title`, `when`, `search` | Of a concept: its title, when to use it, and more words for the search |
| `agents: yes`, `programs` | It starts other agents, or needs these programs |

**To take a newer commit:**

```sh
git clone https://github.com/cursor/plugins <folder>
node plugins-local/useful-prompts/import.mjs <folder> <commit>
```

- The import reads the objects of Git, not the files of the checkout. The same commit always gives the same bytes. It runs nothing of them.
- It names each adapted text and each concept whose source has changed since its `commit`. Compare it with the new source, change it, and then set its `commit`.
- It stops at a word of one program in any text or description but an original with an adapted one: `words.mjs` has the list. A new skill with such a word needs a file in `adapted/`.
- It stops at a symbolic link in a skill: its text would be missing.
- It stops at a source, a heading or a needed line that is not there, at a skill without a front matter or a description, and at a text that is not UTF-8.
- `search-words.txt` has more words for the search, one line for each prompt. Read `git diff` after an import, and add a line for a new prompt.

The page gets the texts when the search shows for the first time, about 145 KB. The browser keeps them.

## Development

`sh plugins-local/check.sh useful-prompts <release folder>` checks and tests it in a copy.
