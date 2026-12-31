# Send a message to an agent

This page shows how you write to an agent from its chat, what to do when a message does not go, and how you stop the agent.

## Before you send

You can send only while the chat has its link to the agent. Without the link, the page says so, and the table in [When you see no live chat](read-and-answer.md#when-you-see-no-live-chat) says what to do. If the box says **Read only**, go to [When the box is read only](#when-the-box-is-read-only).

Warning: A text that begins with `/` or `!` goes to the program of the agent unchanged. It can run a command there, such as `/clear`, or start the shell mode.

Check that nobody left a text in the terminal of the agent:

- **In the window of hc and in its team,** press **Show the terminal**, the icon in the line above the chat.
- **On the page of a chat and in Coding,** press **Screen** in the head of the chat. In a narrow chat, this button is only an icon.

By default, `hc` waits only until 60 seconds after the last key there. Then both texts can go to the agent together.

## Send it now

1. Type the message.
2. Press Enter or **Send**. For a new line, press Shift+Enter. On a touch screen, Enter makes a new line, and only the button sends.

**Delivered.** below the box says that the message went in. You can also send while the agent works. Your message then shows in the chat when the program of the agent takes it up.

## Send it after this turn

A turn is the work of the agent on one message. While a turn runs, you can hold one message until it ends. This needs a page with https or on `localhost`.

1. Type the message.
2. Press **Send after this turn**. The message now waits above the box.
3. Keep the chat open. If you close it, the message waits until you open the chat again in this browser.

When the agent rests, the chat sends the message once, also when two tabs are open. If a new turn begins first, the message waits for that turn too. It never goes to another session by itself, for example after `/clear`. To change it before it goes, press **Edit**.

The chat sends it only when the terminal shows an empty input. Even a dim suggestion of the program there looks like a text. The message then stays above the box and says **Not sent**.

1. Look at the terminal.
2. Press **Put it in the box**.
3. Send it yourself.

## Add a picture

A message takes one picture, and only for an agent on this computer. It can be a PNG, a JPEG, a WebP, or a GIF of at most 5 MB.

1. Press **Add a picture**, or paste a picture into the box.
2. If the plugin `tenant.mark-up` is on, you can press **Mark up** beside the picture to draw on it.
3. Wait until the picture shows above the box. The message cannot go before.
4. Send the message.

The agent gets your text, then a note from **Mark up** if there is one, then the path of the picture. It can ask for the permission to read that file, because the file is outside its folder.

| The page says | Do this |
| --- | --- |
| The picture did not reach Pi, and the box still has it | Press **Send the picture again** before you close the page |
| The message waits for your changed picture | Press **Send the picture again** |
| A picture did not reach Pi before this page opened | Add the picture again |
| This picture cannot be shown | Take it away. Pictures are deleted after 7 days |

To send without the picture, press **Take the picture away**.

## Change the model

This works for a Pi agent when the plugin `tenant.hc-start` is on. For another program, change the model in its terminal.

1. Wait until Pi rests, and check that the input of its terminal is empty.
2. Press the name of the model beside **Send**, and choose another one.
3. Wait for the result. You can type meanwhile, but not send. When the change went in, the new name shows.

If Pi opens its own list of models instead, the chat closes that list and says that the change was refused. If Pi confirms nothing in about 16 seconds, look at the terminal before you send again.

## Stop the agent

1. Press **Stop**, the button with the square, while the agent works.
2. Read what the page says.
3. Look at the terminal before you send the next message. An agent that had not answered yet can have your last message in its input again. The next one is then added to it.

If the turn ends at the same moment, the stop can end the next turn.

## When a message does not go

Warning: **Drop it** deletes the message from this browser. Copy its text first if you want to keep it.

| The page says | What happened | Do this |
| --- | --- | --- |
| **Not sent.** and a reason | Nothing reached the agent | Repair the reason, and send the text again. If the text is above the box, press **Put it in the box** first |
| **It is not known if this message went in.** | The answer was lost. The message can have reached the agent | Look in the chat or in the terminal. If the message is there, press **Drop it**. Else press **Send again** |
| **The agent waits for you. Answer that first.** | A question or a permission is open | [Answer it](read-and-answer.md#answer-a-question), then send |
| **The browser has no room to keep this message.** | The storage of the browser is full | In [the inbox](read-and-answer.md#find-the-chat), drop texts under **Not sent, chat ended**. Then send again |

While a message is "not known", you can send another text, but not the same one. **Send again** is off while a command to this agent waits for its answer, and for up to 5 seconds after the send.

## When the box is read only

| The box says | Do this |
| --- | --- |
| This Pi does not name its chat | Write in the terminal. [What brings the name back](what-stays.md#when-no-agent-runs-in-the-terminal) depends on the Pi. Start the next Pi with **+** in the title bar, or by hand [with the extension](../../hc-start/README.md#the-chat-of-an-agent) |
| Send the first prompt in the terminal | Do that. After it, the chat takes text |
| The terminal is on another machine | Write in the terminal on that machine. The chat never sends text to a Pi on another machine |
| The agent in the terminal does not name this chat now | Write in the terminal. [What brings the name back](what-stays.md#when-no-agent-runs-in-the-terminal) depends on the agent |
| The bridge could not confirm the session | Write in the terminal. The chat cannot prove that it belongs to this agent |

The engine page says [when a Pi takes its first message here](engine.md#the-first-message-of-a-pi).
