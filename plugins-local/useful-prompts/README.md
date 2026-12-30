# Useful prompts

Useful prompts is a page of Pi Roam with texts that you can give to an agent. You find a text by what you want to happen, and copy it into your message. The Prompt Builder makes one text of your request and the prompts that fit it. Only the owners of the Pi see the page.

The list has two kinds of texts:

- A **prompt** is a complete work instruction, for example `sharpen`.
- A **concept** is one idea, for example "Say the finish condition first". It says when to use it, and has a short prompt. Replace each `<...>` in that prompt with your own words.

These pages say "prompt" for both kinds where the difference does not matter.

| You want to | Read |
| --- | --- |
| Find, copy, change, or rate a prompt, or use several together | [Find and use a prompt](docs/find-and-use.md) |
| Make one text of your request and the prompts for it | [Use the Prompt Builder](docs/prompt-builder.md) |
| Know what your model provider gets | [What your provider gets](docs/prompt-builder.md#what-your-provider-gets) |
| Look up a key, a sign in a row, or what is stored | [Reference](docs/reference.md) |
| Add a prompt or work on the plugin | [Add or change a prompt](docs/add-prompts.md) |

## Open the page

Press **Useful prompts** in the title bar. If the plugin `tenant.bar` is on, press **Pages** first.

With the plugin `tenant.hc-window`, the left rail of its window has the same list in the block **Useful prompts**. The Prompt Builder is only on the page.

## What it needs

The plugin needs no other program and has no configuration file. Two parts need more:

| Part | Needs |
| --- | --- |
| **Find prompts** | A model provider that is signed in to Pi |
| **Put it in the chat** and **Send to** a coordinator | The plugin `tenant.hc-chat` |

The plugin never runs a prompt. It copies a text, puts it into a message box, or sends it to a coordinator, each time only when you press the button.

## Where the texts come from

The texts come from [pstack](https://github.com/cursor/plugins/tree/main/pstack), a pack of skills with a guide. The page names the commit. [LICENSE.pstack](LICENSE.pstack) is their license.
