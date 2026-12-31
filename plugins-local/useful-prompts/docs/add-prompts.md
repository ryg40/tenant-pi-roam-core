# Add or change a prompt

This page is for people who work on the plugin. The program `import.mjs` writes all texts into `prompts.json`, so do not change that file by hand.

Each text needs a source in pstack, because the import compares it with that source. A text without one cannot go into the list.

## Which file holds what

| File | Holds |
| --- | --- |
| `prompts.json` | All texts. A prompt of pstack is there byte for byte, without its front matter |
| `adapted/<name>.md` | A prompt that was changed to work with any agent, because the original names Cursor, its files, models, or commands |
| `concepts/<name>.md` | One idea of the guide of pstack in own words, then the line `## Prompt`, then its prompt |
| `groups.txt` | The topic and the weight of each prompt and concept. `groups.ts` lists the topics and weights that exist |
| `sets.txt` | The sets of **Go well together**: the title, when to use it, and the names in their order |
| `descriptions.txt` | A better description for a prompt that has no file in `adapted/` |
| `search-words.txt` | More words for the search, one line for each prompt |
| `words.mjs` | The words that belong to one agent program. Only an original that has an adapted text can have them |
| `needs.mjs` | The rules that find what an original text needs |
| `find-instructions.ts` | The instructions for the model of **Find prompts**. They were measured with these words, so measure again after a change |

People and the model choose a prompt by its description, so write it with care.

The import leaves out `setup-pstack` and `poteto-help`, which are only about the pack itself. The prompt `poteto-mode` has the title `working-rules`.

## Front matter of your own texts

| Line | Meaning |
| --- | --- |
| `source` | The file below `pstack/`, then ` # ` and the heading if it is only a part. You can write several of these lines |
| `commit` | The commit of the source that you compared the text with |
| `description`, `title` | For an adapted text: its description, and a title if it is not the name |
| `title`, `when`, `search` | For a concept: its title, its description, and more words for the search |
| `agents: yes` | The text starts other agents |
| `programs` | The programs that the text needs, with a comma and a space between them |

## Add or change a text

1. Get the source:

	```sh
	git clone https://github.com/cursor/plugins <folder>
	```

2. Write or change the file in `adapted/` or `concepts/`. The name of an adapted file is the name of the prompt in pstack.
3. For a new concept, add its line to `groups.txt`.
4. Look up the commit of the list. It is the first `commit` in `prompts.json`.
5. Run the import with that commit:

	```sh
	node plugins-local/useful-prompts/import.mjs <folder> <commit>
	```

6. If the import stops, repair what it names, and run it again.
7. Read the change with `git diff`.
8. Check and test the plugin in a copy. [Check, try, and install a plugin](../../../docs/check-a-plugin.md) says how to make the release folder.

	```sh
	sh plugins-local/check.sh useful-prompts <release folder>
	```

## Take a newer version of pstack

1. Do the steps above with the new commit. A new prompt needs a line in `groups.txt`. Give it one in `search-words.txt` too. If it has a word from `words.mjs`, it also needs a file in `adapted/`.
2. The import lists each adapted text and concept whose source changed. Compare each one with its new source, and change it where needed.
3. Set the line `commit` of each one to the new commit, and run the import again.

The import reads the objects of Git, not the files of the checkout. It runs nothing of them, and the same commit always gives the same result.

## When the import stops

The import stops when it finds one of these:

- a word from `words.mjs` in a text or a description, except in an original that has an adapted text
- a source, a heading, or a needed line that is not there
- a skill without front matter or without a description
- a prompt or concept without a line in `groups.txt`, or a line without its prompt or concept
- a topic or a weight that does not exist, or an unknown name in `sets.txt`
- a symbolic link in a skill, or a text that is not UTF-8
