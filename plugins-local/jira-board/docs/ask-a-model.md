# Ask a model about tickets

A model can answer questions about the board, propose changes, and write three kinds of text for a ticket. An agent can work on a ticket in a session.

## Before you begin

Each of these ways sends text of your tickets to the service that runs the model, its provider. Read [what the provider gets](reference.md#what-goes-to-the-provider) first. Do not use them for a ticket whose text the provider must not have.

Everybody who can open a ticket can read what you put into it. Read each text before you send it to Jira.

In a service project of Jira Service Management, a comment from the chat or a prompt is always an internal note. To answer a customer, [write the reply yourself](work-with-tickets.md#answer-a-customer).

Warning: **First prompt** and **Rewrite** can also change the description. The board cannot hide a description from your customers.

## Ask in the chat

1. Type what you want into the line under the columns, for example "Show only what is late" or "Move the scanner tickets to Done".
2. Press **Ask**.
3. If the answer proposes changes, compare the old and the new value of each ticket. Press the button of the ticket to change it, or **Skip**.

The chat changes what the board shows at once. It changes a ticket only when you press its button.

## Let a model write a text

Open a ticket. The buttons are under **Let an agent help**. You can also type the command into the chat, for example `/rewrite TIDE-12` with your own ticket key. Without a ticket key, the command uses the open ticket.

| Button | Command | What you get |
| --- | --- | --- |
| **Rewrite** | `/rewrite` | The title and the description in clearer words |
| **First prompt** | `/sharpen` | What the agent of a teammate needs to start on the ticket |
| **Architecture** | `/architecture` | One design from up to 20 tickets |

If you close the window, the model stops.

Warning: If somebody saves the same description in the same second as you, their change can be lost. This can happen with **Rewrite** and **First prompt**.

### Rewrite a ticket

**Rewrite** sends the ticket to the model as soon as you press it.

1. Press **Rewrite**.
2. Compare the new text with the old one beside it. The window also lists what the new text lost, and what the ticket does not say.
3. To correct the new text, press **Change the text**.
4. Press **Change TIDE-12**. The button has the key of your ticket. The title and the description change in Jira.
5. To ask the open questions in Jira, press **Add the questions as a comment**.

Pictures, tables, panels, and task lists stay as they are, below the new text.

### Write a first prompt

A first prompt says what the task is, where to begin, what is known, and what is not confirmed. Each quote has its source.

1. Press **First prompt**. If you see an earlier result, press **Start again**.
2. Choose where the model looks:
	- For the ticket and a repository, choose the repository under **Repository**. The Pi remembers it for this Jira project, and **Architecture** uses it too.
	- For the ticket alone, leave **Repository** empty. If a repository is there, **Use only the ticket** removes it, for all owners of the Pi and for **Architecture** too.
3. Choose the model.
4. Press **Look and write**. Without a repository, the button is **Write from the ticket**.
5. Read each quote. If the readers of the ticket must not see one, remove its tick, and press **Write it again without 1 quote**. Then read the new text.
6. Press **Put it into TIDE-12**. If the text is too long for the description, the button is **Add it to TIDE-12 as a comment**. In the description, the text goes to the end, and takes the place of an older first prompt.

Some documents are in the repository of your team with the same words. The prompt names such a document and does not quote it.

### Make a design from several tickets

The design has requirements in the words of their tickets, decisions, steps, and open questions. It can also use what a repository says. To choose the repository, first open **First prompt** in a ticket of the project that the board shows.

1. Press **Architecture**. If you see an earlier result, press **Choose tickets**.
2. Tick the tickets, and choose the model.
3. Press **Write it**. The model works for three minutes at most.
4. Read each quote under **Requirements**. These quotes come from the tickets. If the readers must not see one, press **Choose tickets**, and make the design again without that ticket.
5. Read each quote under **What is known already**. If the readers must not see one, remove its tick, and press **Write it again without 1 quote**. Then read the new text.
6. If you ticked several tickets, choose the one that gets the comment.
7. When its readers may see all of the text, press **Add it to TIDE-12 as a comment**. If the design has more than 30,000 characters, or if you want it in another place, press **Copy** instead.

If only the connection to Pi Roam is lost, for example because your phone sleeps, the work goes on. The board keeps your last design, and **Show the last one** opens it.

## Start a session for a ticket

Warning: **Start session** sends the ticket without the filter for keys, passwords, and email addresses.

Open the ticket, and press **Start session**. The agent gets the ticket, and its first task is a short summary for you. A ticket has one session, so later the button is **Open session**.
