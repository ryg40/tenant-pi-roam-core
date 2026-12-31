# Read a chat and answer a question

This page shows how you find the chat of an agent, read it, and answer what the agent asks.

## Find the chat

1. Open the inbox. On the page of a chat, press **Back to inbox**, the arrow in its head. A chat in the window of hc, in its team, or in Coding has no such arrow. There, open [the address of the inbox](../README.md#open-a-chat).
2. Look at the top first: a space with an agent that waits for you comes first. **Oldest waiting** opens the agent that has waited longest.
3. To search, type a part of a name, a space, a machine, or an address into **Filter conversations**.
4. Press the name of the agent.

On a phone or in a narrow window, the list and the chat do not stand side by side. Press **Open conversations** to see the list.

The inbox shows other machines too, but only the coordinators there. A coordinator is an agent that leads others. The page reads the list again every 30 seconds.

## Read the chat

The newest message is at the end, and the view follows it. When you scroll up, the view stays, and older messages load. **Go to the end** brings you back.

- Your messages stand on the right, and the answers fill the column.
- A long message of yours and each message of another agent start folded. Press **Show full message**, or the line of the other agent, to read the rest.
- The steps between two texts are one line, such as "Changed 2 files, ran 1 command". Press the line to see each step, and a step to see its output. A step that failed stays visible.
- Below a message are its time, a button to copy it, and a link to the terminal. With a mouse, they show when you point at the message.

## Look at a page that the agent wrote

When an agent writes a whole page in HTML, the chat draws it. Chrome on a computer draws it at once. In another browser, on a phone, and on a tablet, press **Draw the page**.

The page runs no scripts and loads nothing from the network. **Code** shows its text, and **Larger** opens it in a window.

## Answer a question

A question that waits shows above the message box. For an agent on this computer, the inbox can show it too.

1. Choose an option. Some questions take more than one.
2. If there is a field for another answer, you can type your own words. They take the place of the option, but not when the question takes more than one.
3. Press **Send answer**.
4. Wait for **The agent took the answer.**

In the full edition, some programs take an answer as keys in their terminal. Do not type in that terminal until the answer went in. The chat checks the screen before each key, but a cursor that moves right after the check can choose another option. A Pi never takes keys.

When you cannot answer in the chat, the card has no **Send answer**. Press **Open the terminal**, and answer there. That is so for:

- A question of a Pi that does not name its chat, for example one that you started by hand [without the extension](../../hc-start/README.md#the-chat-of-an-agent).
- A question of an agent whose program writes it down only after the answer. The page then only says that a question waits.
- A login.
- A permission. In the full edition, some permissions have the buttons **Allow** and **Deny** on the card.
- A choice that the program offers beside these, such as "Always allow".

If the page says that it is not known if the answer went in, look in the terminal. The card sends an answer only once.

An answer that you typed stays on this device when its question is gone. It then shows with **Copy** and **Drop it**.

## When you see no live chat

| The page says | What it means | Do this |
| --- | --- | --- |
| **No chat to show.** | You see the screen of the terminal at one moment | Press **Read again** for a new look, or open the terminal |
| **The link to this chat is lost.** | What you see is from before. You cannot send | Wait. The page tries again by itself, at the latest every 10 seconds |
| **The chat cannot be read.** and a reason | The page does not try again by itself | Repair the reason, then press **Read again** |
| **No agent with a chat runs in this terminal now.** | The agent ended, or somebody stopped it with Ctrl+Z. You see the chat until then | Look in the terminal. For your text, read [When no agent runs in the terminal](what-stays.md#when-no-agent-runs-in-the-terminal) |
| **Read only: this Pi does not name its chat.** | The page cannot know which chat this Pi has | Use the terminal |
| **Read only: the agent in the terminal does not name this chat now.** | The agent started without naming its session, or the terminal forgot the name. What you see can be of the agent before it | Read [When no agent runs in the terminal](what-stays.md#when-no-agent-runs-in-the-terminal) |
| **The terminal ended.** | You see the end of the chat | For text that you did not send, read [After the terminal ended](what-stays.md#after-the-terminal-ended) |
| **The terminal does not name its session.** | The chat is a guess, and can be of another agent | Trust only the terminal |
| **Two chats of other machines are open already.** | At most two are read at once, with those of the Herdr app | Close one of them. The page tries again by itself |
