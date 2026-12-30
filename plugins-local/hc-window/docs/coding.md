# Work on a project in Coding

This page shows how you chat with the agent in charge of a project, start more agents, and go on after an agent ended. A project is a space of `hc` with an agent in charge. Coding lists the projects above the sessions, for owners only.

## Open a project

1. Press the project. The chat with the agent in charge opens.
2. To see its terminal, or a shell of the project, press **Terminal** below the chat.
3. To see the other agents, press the number beside the project.

Coding never starts `hc`. To do that, [open the window](../README.md#start-hc).

On another computer, you cannot write in the message box of an agent without a role, or of a Pi with the role `coordinator`. You can still answer a question there when its card offers it. A Pi without a role has no chat there, so its terminal opens. Without the plugin `tenant.hc-chat`, each project opens in its terminal.

## Start an agent

- **In a project,** press **+** beside it, and write the first message. A reload keeps your draft.
- **In another folder,** press **New** above the projects, and choose the folder and the agent.

## Open a page beside the chat

Press the page in the title bar or under **Pages**. It covers half of the screen, and the chat stays with your text. The other steps are those of [a page from the right rail](open-a-page.md#open-a-page-from-the-right-rail): Shift for the whole width, and **Fold** or `Alt+Shift+F` to get back.

- The page stays when you open the chat of another agent with a link in the page. A project that you press in the list opens without a page.
- A reload and a copied link show the chat with its page. A reload loses what you typed in the page and did not save.
- If the chat and the page have less than 20rem each, you see only the page.

## Go on after an agent ended

A project shows **Ended** when its coordinator ended, and the window knows which session it had.

- To go on with that session, press **Resume**.
- To start a new coordinator, press **+**. Only the kit [tenant-pi](https://github.com/ryg40/tenant-pi-core) gives the new agent its role. Without the kit, the project stays **Ended** as long as `hc` lists the old coordinator.

At a handoff, the project can go away for a moment. The chat stays open. The chat plugin says [what happens to your text](../../hc-chat/docs/what-stays.md#at-a-handoff).

## Change the order

Drag a project by its handle, or give the handle the focus and press the up or down arrow. The order changes in the window and in the Herdr app too. Projects stay on their computer. One without a live tab cannot be moved.

## What the marks mean

A project shows the first of these that is true:

| Mark | Meaning |
| --- | --- |
| **Needs you** | An agent of the project waits for you |
| **Failed** | An agent of the project reported an error |
| **Working** | The agent in charge works |
| **Done, not seen** | The agent in charge finished, and nobody looked yet |
| **Waiting for an agent** | The agent in charge rests while another one works |
| None | The project rests |

Without a link to `hc`, the list stays as it was, and its states count as old. When another computer goes offline, its projects go away, but an open chat stays.

## Who is in charge

| The space has | In charge |
| --- | --- |
| A role on a terminal, or a coordinator that ended and that `hc` still lists | The coordinator. Without one, the space is no project |
| No role | The agent in the oldest terminal. A shell does not count, and neither does a terminal that another one started |

A role is the label `skill.role` of a terminal. The kit sets it, or you do.

Without roles, an agent that you start later in an older shell takes over. When the agent in charge ends, the one in the next oldest terminal takes over. When none is left, the project goes away. The rest of the window does not treat such an agent as a coordinator.

The project of [the space Commandr](reference.md#which-space-is-commandr) stands first. **Commandr** in the title bar opens it when it is the only live one on this computer and has no second coordinator. Else the button opens the list of the chats.

The address of a project stays when another agent takes over. [The addresses](reference.md#addresses) are in the reference.
