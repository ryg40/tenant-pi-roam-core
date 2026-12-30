# Issues to Jira

The issues of your repositories with their Jira tickets. The page first shows what was finished in the last 14 days and has
no ticket yet, and you bring these issues to Jira one after the other. Only owners see it. They open it with "Issues to Jira" in the title bar
(behind "Pages" with the plugin `tenant.bar`), or at `/?app=tenant.issues-to-jira.issues`. The panel "Issues to Jira"
beside a session shows the issues of the folder in which the session works.

The plugin has no way to Jira of its own. It reads and sends through the plugin `tenant.jira-board`, which has the key.
While that plugin is off, has no Jira or has no project with a tick, you can still make drafts, and "Copy" gives a draft as
text. The page says in one sentence what is missing, with a link to the place where you change it.

**The first real try:** send one draft to a test project that nobody works in, and look in Jira that there is one ticket,
that its fields and the form of its description are right, and that "Link" finds it a minute later.

## Set it up

If you start Pi Roam with `--pi` or `--dir`, add that option to each `pi-roam` command here.

1. In the core edition, switch both plugins on: `pi-roam plugin on tenant.jira-board tenant.issues-to-jira`. In the full
   edition, install both from the same build. Then set up Jira as the [README of the Jira board](../jira-board/README.md#set-up-a-real-jira) says.
2. In the settings of the Jira board, tick the projects that may get tickets. A project without a tick gets nothing.
3. Write the trackers with the issues into `tenant.issues-to-jira.json`, in the configuration folder of the Pi
   (`pi-roam paths` shows it).

A change of the file counts at once. While the file has a mistake, its trackers are not used (`pi-roam config check` names
the place). The file never holds a key, only the name of the variable that has it. Write the variable into the
environment of the service of the Pi, for example into a file for `EnvironmentFile=` of systemd that only the user of the
service can read, and start the service again.

### The trackers

The host is the one in the `origin` of the repository, also when it is an alias of SSH. Public repositories at
`github.com` work without a setting. A host that is not here is never asked.

```json
{
  "trackers": {
    "git.example.com": { "kind": "forgejo", "api": "https://git.example.com/api/v1", "key": "$GIT_TOKEN" },
    "github.com": { "kind": "github", "api": "https://api.github.com", "key": "$GITHUB_TOKEN" }
  }
}
```

`forgejo` is for Gitea too. The key is optional. It needs the right to read issues, and to write them for the comment with
the ticket and for an issue made from a ticket. For such an issue it also needs the right to read the repository
(`read:repository` at Forgejo and Gitea): without it the plugin can't see that the repository is private, and sends nothing.

## The list

"All repositories" are those of the spaces of the window and those that have an issue with a ticket. You can choose one of
them, or name another folder or repository. The filters: the ticket (none, has one, not the same state), the state
(finished, open, both), and the time in which an issue was finished (7, 14 or 30 days). The field below takes parts of the
number, the title, the labels and the repository. Enter goes from it to the first issue, the arrows go up and down, Space
chooses, and Tab goes to the title and to the ticket.

"Jira has DEMO-25 for it" stands at an issue when a ticket in Jira has a web link of this plugin to it, or when the issue
names the key of a ticket in a project with a tick. A ticket that moved to another project stands there with its present key.
When the ticket of an issue is in a project without a tick, or Jira does not show it any more, the row says so.

The page reads when you open it and when its connection to Pi is back, not from time to time. The arrow beside "Read"
reads the issues again, and what Jira has for them.

**Not the same state:** all issues of a ticket are finished and the ticket is not done, or the ticket is done and an issue
is open. "Move ticket to Done" moves the ticket by one press. Nothing moves by itself, and the plugin closes no
issue.

**By work:** when the plugin `tenant.servr` is on and has data of Travelr, "By work" stands beside "By repository". It lists
the initiatives, their workstreams and the issues of each, in the order of Travelr. A workstream shows when it is finished
(merged or released) or has an issue. An issue shows when Travelr has its address at a tracker. A finished workstream has
"One story…", which makes one ticket for all of its finished issues.

## To Jira, one after the other

"Ticket…" at an issue, or "To Jira…" for the chosen ones, opens a dialog with one issue at a time.

- On top stand the project, the epic, the sprint, "New tickets end as" and the comment. They stay for the next issues. The
  sprint is "None" at first, because finished work changes the numbers of a sprint that runs. When the settings of the Jira
  board have an epic that their form hides, each new ticket gets one, so there is no "None". A type without an epic gets none,
  and the dialog says so.
- Below stand the type, the title, the text and the fields that Jira needs. Instead of a new ticket you can link one
  that is there. A ticket that Jira has for the issue is chosen already. This dialog makes no new ticket before Jira has
  said what it has now. When it can't say it, the dialog offers "Try again", and makes a new ticket only after you
  choose "New" yourself. Tickets with at least half of the words of the title stand under "Perhaps the same", and only
  you choose one.
- "Make this ticket" makes one ticket, moves it to a status for finished work, and gives it a web link to the issue. With
  the tick it also writes the comment. Then the next issue shows. The ticket of an open issue is not moved.
- When the move asks for a field, the dialog asks you once and shows your answer at each further ticket of the same project.
  The answers are gone when you close the dialog, and "Move ticket to Done" in the list asks for its own.
- When the ticket is there but Jira does not put it into the sprint, the dialog says why. Put it there in Jira: no press here
  does it later.
- A move, a link or a comment that failed stands below "Before this one". "Try again" there makes no ticket.
- "One story…" opens the same dialog for a workstream. Its purpose, its milestone and its finished issues are the text, and
  the ticket gets a web link to each of these issues. The dialog names the issues that stay out: those that are still open,
  have a ticket, or have one in Jira. When you link the story to a ticket, the issues that have this ticket in Jira go in
  too. A workstream has no epic until you choose one, which then stays for its initiative, or for a workstream without one.
  Unlinking the story from the workstream leaves the ticket, and its issues keep it.
- After a lost answer, a refused key or a Jira that is too busy the row stops, and nothing more goes out. After a lost
  answer only "Look in Jira" leads on. When you close the dialog, that draft goes on in "Drafts" only, with all its
  fields: the next dialog says so and makes no other ticket for the issue.

## From a ticket to an issue

An open ticket of the Jira board has the part "In the repository" below its status. It shows the issues of the ticket and
whether they are open, and its documents. When all of its issues are finished and the ticket is not done, "Move ticket to
Done" stands there too.

"Make an issue…" opens a dialog with the title and the text of the ticket. You choose the repository; the dialog proposes
the one that a label, the title or the text of the ticket names, else the one with the most issues of the same Jira
project, and says why. **Only a private repository can be chosen.** The list says why another one can't. The server asks the
tracker again right before it sends, and sends nothing when the repository is public by then.

"Make this issue" makes one issue, links it to the ticket, and puts a link to it into Jira. The issue has the address of the
ticket. Mentions of people, email addresses, the labels, the pictures and the comments stay in Jira. A name that somebody
typed as plain text goes along: read the text before you press.

When the answer is lost, or the tracker answers with an error 5xx, the dialog says "Not known", and this ticket gets no other
issue until that is cleared up. "Look in …" reads the list of issues and finds the new one by a mark at the end of its text,
which no reader sees. Only a look that begins ten minutes or more after the loss can say that there is none.

## From a ticket to a document

An issue is for a change of the code. A document is for the work around it: a server, an account, a certificate. "Write a
document…" stands beside "Make an issue…". The documents are files in one private repository of their own on the computer of
the Pi, and the plugin `tenant.docsite` ("Docsite-Internal") shows them. Set it up one time:

1. Install `tenant.docsite` and switch it on.
2. Make the repository beside your others, for example `git init ~/git/ops-docs`. Git needs your name and email there, as for
   each commit.
3. Write `"operations": "ops-docs"` into `tenant.docsite.json`, in the configuration folder of the Pi.

While one of these is missing, the dialog says which one. Issues work without all of this.

- **The form** begins with the title and the text of the ticket. You choose the repository that the document belongs to, or
  "It belongs to no repository". Lines in brackets are hints, and those that you did not change are left out. A part without text gets the line "Not
  written yet." The headings are in English in each language.
- **"Save document"** writes one file, for example `docs/shop/harb-36-renew-the-certificate.md`, and commits this file alone.
  Other work that is staged there stays out. The hooks of the repository run. Nothing is pushed: to have a copy elsewhere,
  push it yourself. Then Jira gets a link to the page of the document. Everyone who sees the ticket sees this address, but
  only an owner of the Pi can open it.
- **When Git refuses the commit,** the file stays and shows as "Not committed", with the words of Git. "Commit again" tries it
  once more and then sets the link.
- **The key at the start of the file name** is the pair. So a document that you or an agent put there by hand shows at its
  ticket too. A ticket gets one document from here. When a ticket gets another key later, for example in another project,
  its document is not found any more, until you put the new key at the start of the file name.
- **"Write on…"** opens the same form with the whole text. When the file changed since then, nothing is saved, and the form
  says so.
- **The repository must be private.** Without a remote it stays on the computer, and nothing more is needed. With remotes, the
  tracker of each one must say that it is private: before a document is saved, and before "Commit again". For this,
  `trackers` in `tenant.issues-to-jira.json` needs the host of the remote, with a key that may read the repository
  (`read:repository` at Forgejo and Gitea). Add the port to the host only when the address begins with `https://` or
  `http://` and the port is not the usual one: `git.example.com:8443`. Leave out 443 for `https`, 80 for `http`, and each
  port of SSH. When one of these is missing, nothing is saved, and the form says which. A remote that is a folder or has
  no tracker can't be proven private: remove it from the repository.
- **A repository whose folder below `docs` would begin with a dot** is no choice: Docsite-Internal shows no hidden folder.
- **When the link in Jira is missing,** open "Write on…" and save without a change. That sets it again, without a commit.
- Nothing is written through a link or into a repository of its own below `docs`. When Git has a staged version of the
  document that is not the one on the disk, nothing is written or committed until you commit or unstage it.
- When the ticket is done and a part is not written yet, the panel says so. When all parts are written, the ticket is not done
  and has no issue, "Move ticket to Done" stands there. Nothing moves by itself.

The link begins with the public address of the Pi, or with the address of your page when the Pi has none.

Git runs with a limit of 60 seconds, and gets no variable of the Pi with a key.

## The draft

"Make drafts" is the way when you want to write first and send later. This way does not look first whether Jira has a
ticket for the issue: the list and "To Jira" do. A draft gets the project that you used last and its type for a story
(or its first type), and you can change both in its card. A draft begins with the title of the issue and the text of the
type from the settings of the Jira board. Below it stands the part "From the issue", with the address and the text of
the issue. When nobody fills in the text of the type, only the part from the issue goes to Jira.

The card shows the fields of the form that the Jira board has for the type, with the values of its settings. A value that
you change or empty in the card counts for this draft. "Let an agent write" fills in the text of the type; the part from
the issue stays as it is. The provider of the model of new sessions gets the title, the labels, the address and at most
60,000 characters of the text of the issue, and the text of the type. Keys and email addresses are not filtered out.

The text is Markdown, and the Jira board gives it to Jira in the form that it needs. The card shows a link for an image,
so that no picture loads from a host that the writer of the issue chose.

## After an update from version 0.1.1

- The pairs, the drafts and the drafts with a lost answer stay. A draft of a template keeps its text and its values.
- `jira` in `tenant.issues-to-jira.json` is not used any more, and the way over an MCP server is gone. Set up Jira in
  `tenant.jira-board.json` instead.
- `templates` is not used any more. Copy the text for each type, and the values that you want to keep, into the settings
  of the Jira board.
- The page names these parts until you take them out of the file. The trackers in the file go on.
- A lost answer of the way over an MCP server can't be cleared up by a look. Look in Jira yourself. If the
  ticket is there, note its key, press "Remove" at the draft, and then link the issue to that key.

Warning: version 0.1.1 can't read the drafts after the update. Make a backup of the data of the Pi if you may want to go
back.

## What it sends, and when

- **Nothing goes to Jira or to the tracker but by your press.** "Send to Jira…" shows the site, the project and each
  field first, and says when Jira is asked to put a new ticket into a sprint. The dialog "To Jira" shows the project and
  the fields, but not the site. One press makes one ticket. The ticket gets a web link to its issue. The issue gets a
  comment only when you tick it, or by a press of its own. An agent of a session has no access.
- **No ticket twice.** The server takes a draft once, and no other draft of an issue while one has a lost answer. The id
  of the draft goes along to Jira. When the answer is lost, the draft says "Not known", and nothing is sent again. "Look
  in Jira" searches the tickets that this account made since then. Only a look that begins ten minutes or more after the
  loss can say that there is none, because Atlassian writes that the search can be minutes behind. The page shows this
  time. Then you can send it again, with the same site and account only, and the plugin looks once more before it sends.
  **Limit:** a ticket that Jira makes or shows only after that last look would be a second one.
- **When it can't tell, it says "Not known"** and the draft stays as it is: the Jira board names another site or account
  than at the press, or the answer can't be read. Set the old one again, or look in Jira yourself: note the key of
  the ticket that you find, press "Remove" at the draft, and then link the issue to that key (for a story: "One story…",
  then "Another ticket"). If you remove the draft
  and do not link the ticket, a new draft makes a second one.
- An issue or a workstream with a ticket gets no second one from here. Unlink it first.
- A draft with a value that Jira does not take is not sent, and its card says why.
- **The key of a tracker** goes to the address of the configuration only, with `https`, or `http` to this computer. The
  plugin follows no redirect. No page, error text or log has the key: when the tracker repeats it in an error, it is cut
  out, also in Base64, and so is each email. A piece of the key without its start, or the key in another form such as
  hex, is not recognized. The program of a session, and the program that runs the terminals of This device, start without
  the variables of the keys while this plugin is on and its file can be read, also without the old one of `jira`. A
  program that runs already keeps them, and gives them to its new terminals too: restart the Pi after you name another
  variable. Give the plugin variables of its own, and set them for the service only, not in the profile of your shell. It
  is no hard border: a program of the same user can still read the environment of the server from `/proc`.
- **The agent** is a private session at Pi that is archived after the answer. It uses the default model in Settings,
  Session defaults. All its tools are blocked, and the issue
  goes to it as data. Its answer must have exactly the asked fields, or nothing changes. The model gets the text of the
  issue. It never sends anything to Jira.

## Limits

- The newest 1,000 open and 1,000 finished issues of a repository, and 200 drafts. When there are more, the oldest finished
  ones go. An epic can be chosen among the 50 that changed last.
- A text has at most 30,000 characters. A longer issue is cut, with a `…` at that place.
- The server keeps the issues that it read for one minute only. A link and up to five drafts read their issues by the numbers when the list is older.
- The folder of a space is the one of its terminal that you used last. A space on another computer needs the name of its
  repository. The spaces come from the plugin `tenant.hc-window`; without it, "Another folder or repository"
  does the same. It needs version 3 of the object `window` of that plugin (`own.ts` there). In the full
  edition, install both plugins from the same build, or the page does not know the repositories of your spaces.
- The pairs are only in this Pi. A ticket that someone deletes in Jira stays linked until you unlink it.

## The card for other plugins

A plugin can show a ticket with the same card and needs no import from here. Copy `contract.ts` and `contract.web.ts`,
then:

```tsx
const TicketCard = plugin("tenant.issues-to-jira").component<TicketCardProps>("ticket-card");
const Card = useComponent(TicketCard); // undefined while this plugin is not there
```

`ticket` is the data. With `editing` the parts can be pressed; the plugin that shows the card gives the editor. The two
files have no version: a field that comes later is optional.

## Documents

- How Jira is asked: the README of `tenant.jira-board`.
- Trackers: [GitHub](https://docs.github.com/en/rest/issues/issues), [Gitea and Forgejo](https://docs.gitea.com/api/)

## Development

`sh plugins-local/check.sh issues-to-jira <release folder>` formats, checks and tests it in a copy. The tests use a
stand-in for the tracker, one for the contract `Jira` of the Jira board, and one for the repositories of `tenant.docsite`
with a real Git repository (`test/stand-in-*.ts`). They need `git` on the `PATH`.

`jira-board.ts` is a copy of that contract: change both together (`scripts/plugin-contracts.test.mjs` compares them).
`travelr.ts` is a copy of the contract `work` of `tenant.servr` in the same way, and `docsite.ts` one of `places` of
`tenant.docsite`. `old-drafts.ts` is the table of version 0.1.1 and never changes.

Not tried with a real Jira: this version was tried with the stand-ins only.
