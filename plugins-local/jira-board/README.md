# Jira board

The Jira board is a page of Pi Roam that shows a board of your Jira, with its real columns, their order, and their limits. You move cards, change tickets, write comments, and start a session with an agent for a ticket. Only the owners of the Pi see the page. The board writes to Jira only when you tell it to, for example when you drop a card or press a button.

| You want to | Read |
| --- | --- |
| Look around with made-up tickets | [Try it without Jira](#try-it-without-jira) |
| Connect your Jira, replace the token, or disconnect | [Set up a real Jira](docs/set-up.md) |
| Move cards, find, change, and make tickets, with the mouse or the keyboard | [Work with tickets](docs/work-with-tickets.md) |
| Use the chat, the three prompts, or a session | [Ask a model about tickets](docs/ask-a-model.md) |
| Look up a setting, a limit, or what a model gets | [Reference](docs/reference.md) |
| Decide whether you trust it with your Jira | [What protects your token and your tickets](docs/protection.md) |

## Open the board

The core edition has the plugin, but it is off at first. If you start Pi Roam with `--pi` or `--dir`, add that option to each `pi-roam` command on this page.

Switch the plugin on once:

```sh
pi-roam plugin on tenant.jira-board
```

Then press **Jira board** in the title bar. If the plugin `tenant.bar` is on, press **Pages** first.

The address of the page is `/?app=tenant.jira-board.board`. It also names the board and the open ticket, so you can keep it as a bookmark.

## Try it without Jira

The demo needs no Jira and no token.

Warning: If this Pi is connected to a real Jira, [disconnect it](docs/set-up.md#disconnect-your-jira) first. The demo takes the place of its settings. If the token is still set then, new sessions can get it.

1. Switch the plugin on, as in [Open the board](#open-the-board).
2. Run `pi-roam paths`. The line `config` names the configuration folder.
3. Write this into the file `tenant.jira-board.json` in that folder:

	```json
	{ "jira": { "way": "demo" } }
	```

4. Open the board.

You see one of three boards with made-up tickets. Every action works on them. As in a real Jira, the demo refuses some moves, and some moves need a field or a choice of the transition. Now and then a person of the demo moves a card. The tickets are in the memory of the server, so a restart brings the first state back.

## Set up a real Jira

If you used version 0.5.0, read [Update from version 0.5.0](docs/set-up.md#update-from-version-050) before you start the new version.

Follow the steps of [Set up a real Jira](docs/set-up.md) in their order, so that no agent gets your token. At the end, the file `tenant.jira-board.json` names your Jira, for example:

```json
{ "jira": { "way": "cloud", "address": "https://jira.example.com", "email": "ada@example.com", "key": "$JIRA_TOKEN" } }
```

Begin with a test project. The page was tried with the demo and with a stand-in for Jira, but not yet with a real one. The reference says [what was tried](docs/reference.md#what-was-tried).

## What goes to the provider of the model

The provider is the service that runs your AI model. It gets text of your tickets when you use the chat, one of the three prompts, or **Start session**. The chat and the prompts first take out what looks like a key, a password, or an email address in a ticket. They check your question and the titles on the board for fewer patterns. No filter finds everything. **Start session** has no filter.

Do not use the chat, a prompt, or **Start session** for a ticket whose text the provider must not have. The reference lists [what each of them sends](docs/reference.md#what-goes-to-the-provider).

## Credits

The idea of the board and the session for a ticket come from [pi-jira-board](https://github.com/tonycsoka/pi-jira-board). The structure of the client follows [jira-cli](https://github.com/ankitpokhrel/jira-cli). Both have the MIT license:

> Copyright (c) 2026 Tony Csoka
>
> Copyright (c) 2022 Ankit Pokhrel
>
> Permission is hereby granted, free of charge, to any person obtaining a copy
> of this software and associated documentation files (the "Software"), to deal
> in the Software without restriction, including without limitation the rights
> to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
> copies of the Software, and to permit persons to whom the Software is
> furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all
> copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
> IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
> FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
> AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
> LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
> OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
> SOFTWARE.
