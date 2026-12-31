# Write a document from a ticket

Write down work around the code, such as a server, an account, or a certificate, from an open ticket of the Jira board. The documents are files in one private repository on the computer of the Pi. The plugin `tenant.docsite` (Docsite-Internal) shows them.

## Before you begin

1. Switch `tenant.docsite` on, if it is off. The core has it built in. In the full edition, [install it](../../../docs/check-a-plugin.md#install-it-on-your-pi) first.
2. Make the repository beside your others, for example with `git init ~/git/ops-docs`. Git needs your name and email there. Otherwise it refuses each commit.
3. [Name the repository](../../docsite/docs/operations-repository.md#name-the-repository) in `tenant.docsite.json`.
4. If it has remotes, add the tracker of each one to [your file](set-up.md#write-the-file), with a key that may read the repository. Each tracker must say that the repository is private. Remove a remote that is a folder or has no tracker.

While the plugin, the repository, its name, or a tracker is missing, the dialog names it, and saves nothing.

## Write the document

Warning: Write no password and no key into a document. Say where it is kept.

Warning: Everyone who sees the ticket sees the title and the address of the document. Only an owner of the Pi can open it.

1. In the ticket, under **In the repository**, press **Write a document…**.
2. Under **Belongs to**, choose the repository that the document is about, or **It belongs to no repository**.
3. Fill in the parts. You can leave one for later. The headings are English in each language.
4. Press **Save document**.

The plugin writes one file, for example `docs/shop/harb-36-renew-the-certificate.md`, and commits only this file. The hooks of the repository run. Nothing is pushed, so push it yourself if you want a copy elsewhere.

Then the ticket gets a link to the page of the document. It begins with the public address of the Pi, or without one, with the address of your page.

## Go on with it later

Press **Write on…** at the ticket. If the file changed since you opened the form, nothing is saved.

When all parts are written, the ticket is not done, and it has no issue, **Move ticket to Done** shows there.

The key at the start of the file name pairs the file with its ticket. So a file that you or an agent put there shows at its ticket too. This plugin makes only one document for each ticket. If the ticket gets another key, put the new one at the start of the file name.

## When something is missing

| What you see | What to do |
| --- | --- |
| **Not committed** | Read the words of Git, solve the problem, and press **Commit again**. This also sets the link |
| The ticket has no link to the document | Press **Write on…**, and save without a change. This makes no commit |
| Git has another version of the file staged | Commit it or unstage it. Until then, nothing is written |
| A repository is not in the list | Its folder below `docs` would begin with a dot, and Docsite-Internal shows no hidden folder |

Nothing is written through a link in the file system, or into a repository of its own below `docs`.
