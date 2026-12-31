# Chat with the agent of a project

This page shows how you work with project chats in Pi Roam Core: open one, start more agents, and go on after an agent ends. A project is a space of hc, the program that holds the terminals, with an agent that leads it.

The chat needs `python3` on the `PATH` of Pi Roam. To chat with Pi, start it in Pi Roam, for example with **Pi** in the form for a new terminal, or type `pi` in a terminal of hc. If you have another `pi` on `PATH`, that one starts. When you type it, its chat takes text only [with the extension for the chat](../plugins-local/hc-start/README.md#the-chat-of-an-agent).

## Open a project

1. Open the command menu, choose **Switch app…**, and then choose **Coding**. Your live projects are above the sessions.
2. Choose a project. The chat with the agent that leads it opens. On another computer, a Pi without a role opens its terminal instead.
3. To see the agent's screen and the project's shells, press **Terminal** below the chat.

The project of a space with the name `commandr` stands first. **Commandr** in the title bar opens it when it is the only live project of that name on this computer and has no second coordinator. Otherwise the button opens the list of chats.

## Know which agent leads

- **Without roles,** the agent in the oldest terminal of the space leads. An agent that another terminal started cannot lead. An agent that you start later in an older shell takes over.
- **With the kit [tenant-pi](https://github.com/ryg40/tenant-pi-core),** agents have roles, and the coordinator leads. When a terminal in a space has a role, the space is a project only with a coordinator.

When a leader without a role ends, the agent in the next oldest terminal takes its place. When no agent is left that can lead, the project disappears from the list. [Who is in charge](../plugins-local/hc-window/docs/coding.md#who-is-in-charge) has the whole rule.

## Start another agent

The number beside a project shows its other agents.

- To start an agent in the project, press **+** on its row.
- To start one in another folder, press **New** above the projects, and then choose the folder.

## Send a message later

While Pi works, press **Send after this turn** to [hold a message](../plugins-local/hc-chat/docs/send.md#send-it-after-this-turn). If you close the chat, the message waits until you return.

## Change the model

When Pi is at rest and the input of its terminal is empty, [choose the model](../plugins-local/hc-chat/docs/send.md#change-the-model) in the row of **Send**.

## Go on after an agent ends

- **Read earlier chats.** When the kit names the previous coordinator at a [handoff](../plugins-local/hc-chat/docs/what-stays.md#at-a-handoff), scroll up.
- **Keep unsent text.** Press **Take it along** to move it into the new box without sending it. Without roles you get the same offer while the page stays open.
- **Continue the session.** When a coordinator ended and the window still knows its session, press **Resume**.
- **Ask for a new coordinator.** Press **+** on the ended project. Only the kit gives the new agent that role.
