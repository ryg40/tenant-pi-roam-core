# Bring issues to Jira

Find the issues without a ticket, and make or link their tickets one after the other. This page also covers a ticket for a workstream, drafts, and a lost answer.

Warning: A new ticket gets the address and the text of its issue. Everyone who can open the ticket can read them.

## Find the issues

At first, the page shows what was finished in the last 14 days and has no ticket. Change **Ticket** and **State** to see the others. For finished issues, choose 7, 14, or 30 days. The field below them takes parts of the number, the title, the labels, and the repository.

**All repositories** are those of your spaces in the window of hc, and those that have an issue with a ticket. For another one, or for a space on another computer, choose **Another folder or repository…**.

The page reads the issues when you open it and when its connection to Pi returns. To read them again, press the arrow beside the time.

| The list says | What it means |
| --- | --- |
| **Jira has DEMO-25 for it** | The ticket has a web link of this plugin to the issue, or the issue names the key of this ticket in a ticked project |
| **The issue is finished, its ticket is not.** | All issues of the ticket are finished. **Move ticket to Done** moves it |
| **The ticket is done, its issue is open.** | Nothing closes the issue. You can do it at the tracker |

On the keyboard, Enter goes from the field to the first issue. The arrow keys go up and down, Space chooses, and Tab goes to the title and the ticket.

## Make the tickets

Warning: The comment at an issue shows the key and the address of the ticket. In a public repository, everyone on the internet can read it. **Write the ticket below the issue as a comment too** stays on for later tickets, links, and stories until you clear it or reload the page.

1. Choose the issues, and press **To Jira…**. For one issue, press its **Ticket…**.
2. Choose the project, the epic, and the sprint. They stay for the next tickets of the project. The sprint is **None** at first, because finished work changes the numbers of a sprint that runs.
3. If the tickets must not move, choose **Not moved** under **New tickets end as**. With **Done**, the ticket of a finished issue goes to a status for finished work. The ticket of an open issue never moves.
4. Tick **Write the ticket below the issue as a comment too** if you want the comment. Otherwise clear it.
5. Choose the type of a new ticket, or a ticket that is there. If Jira has a ticket for the issue, it is chosen already. **Perhaps the same** lists tickets with at least half of the words of the title.
6. Read the title, the text, and the fields.
7. Press **Make this ticket**, or **Link to** with the key.

The ticket gets a web link to its issue, and the next issue shows.

Warning: **Try again** also writes a comment that failed, even if you cleared the box since. For a story, each of its issues that lacks the comment gets it.

| What happens | What to do |
| --- | --- |
| Jira cannot say whether there is a ticket | Press **Try again**. Choose a **New** type only if you know that there is none |
| The move asks for a field | Answer it once. The answer counts for this project until you close the dialog |
| The ticket is not in the sprint | Put it there in Jira |
| A move, a link, or a comment failed | Press **Try again**. It makes no second ticket |
| **Not known** | [Look for the ticket](#when-the-answer-is-lost) |

## Make one ticket for a workstream

This needs the plugin `tenant.servr` with data of Travelr, the list of your initiatives and their workstreams.

Warning: The ticket shows the title and the address of each finished issue. [The comment](#make-the-tickets) can still be on. Then each issue gets it, also a public one.

1. Press **By work**. The list has each workstream that is merged or released, or that has an issue at a tracker.
2. At a merged or released one, press **One story…**.
3. Check the text. It has the purpose, the milestone, and the finished issues. The dialog names the issues that stay out, because they are open or have a ticket. Under **For all tickets**, check the tick for the comment.
4. Choose an epic if you want one. It stays for the initiative, or for a workstream without one.
5. Press **Make this ticket**. The ticket gets a web link to each of its issues.

If you link the story to a ticket that is there, the issues that have this ticket in Jira go in too. If you unlink the story, the ticket stays, and its issues keep it.

## Write drafts first

Warning: A draft does not look whether Jira has a ticket for the issue. Look at the list before you make one.

Warning: **Let an agent write** sends [the text of the issue](reference.md#what-a-model-gets) to the provider of your model. Nothing takes keys or email addresses out.

1. Choose the issues, and press **Make a draft**.
2. Check the project and the type of each draft. Press **Edit** to change them or a field. A value that you change or empty counts for this draft only.
3. Fill in the text of the type, or press **Let an agent write**. The part **From the issue** stays as it is.
4. Press **Send to Jira…**, and check the site, the project, and each field.
5. Press **Make this ticket**.

The ticket gets its web link, but no move and no comment. **Copy** gives you a draft as text, also without Jira.

## Unlink an issue, or write the link later

Under **Ticket**, choose **Has a ticket**. Under **State**, choose **Finished and open**. Then press the key of the ticket at the issue.

- **Unlink** removes the link in this Pi. The web link in Jira stays. Before you unlink, the issue gets no other ticket.
- **Write** puts the web link into Jira, or [the comment](#make-the-tickets) at the issue. In a public repository, everyone can read the comment.

## When the answer is lost

The ticket may be there, so nothing is sent again.

1. Press **Look in Jira**. After you closed the dialog, the button is at the draft in **Drafts**.
2. If the look finds nothing yet, look again after the time that the page shows. Only a look ten minutes or more after the loss can say that there is no ticket.
3. If there is none, send again, with the same site and account.

### When the look cannot tell

This happens, for example, when the Jira board has another site or account now.

Warning: If you remove the draft and do not link a ticket that is there, a new draft makes a second one.

1. Set up the first site and account again, and press **Look in Jira**. If you cannot, look for the ticket in Jira yourself.
2. If the ticket is there, note its key.
3. Press **Remove** at the draft.
4. Press **Ticket…** at the issue, or **One story…** at the workstream. Choose **Another ticket…**, and link the key.
