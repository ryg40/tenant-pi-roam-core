# Make an issue from a ticket

Make an issue in a private repository from an open ticket of the Jira board.

## Before you begin

- The tracker needs [a key](set-up.md#make-the-keys) that may write issues and read the repository.
- The repository must have an issue with a linked ticket, or be open in a space of the plugin `tenant.hc-window` on the computer of the Pi.

## Make the issue

Warning: Everyone who can open the repository can read the issue. A name that somebody typed as plain text goes along. Read the title and the text before you make the issue.

1. In the ticket, under **In the repository**, press **Make an issue…**. If the ticket has an issue already, the button is **Another issue…**.
2. Choose the repository. The dialog can propose one, and says why.
3. Check the title and the text.
4. Press **Make this issue**.

The server asks the tracker again directly before it sends. If it does not say that the repository is private, nothing is sent.

The issue has the address of the ticket, and the ticket gets a web link to the issue. Mentions of people, email addresses, labels, pictures, files, and comments stay in Jira. When all issues of the ticket are finished, **Move ticket to Done** shows there.

## When it is not known whether the issue is there

The answer of the tracker was lost, was an error 5xx, or could not be read. This ticket gets no other issue until you know more.

1. Press **Look for it…**, then **Look in** with the name of the repository.
2. If the look finds nothing, look again after the time that the page shows. Only a look ten minutes or more after the loss can say that there is no issue.
