## [Unreleased]

### Added

- The page starts with "What has no ticket yet": the issues of all your repositories that were finished in the last 14 days. Filters for the ticket, the state, the time and the repository show the others.
- "To Jira…" brings the chosen issues to Jira one after the other. One press makes one ticket, moves it to a status for finished work and links it to its issue. The project, the epic, the sprint and the answer to a field that Jira asks for stay for the next ones.
- A ticket that Jira already has for an issue is proposed. "To Jira" makes no new ticket before Jira has said what it has now, or before you choose "New" yourself when it can't say it.
- After a lost answer for a draft, no other draft of the same issue goes out until its ticket is found or you remove it. "To Jira" leads to that draft in "Drafts" once its dialog is closed.
- "Send to Jira…" says when Jira is asked to put a new ticket into the chosen sprint.
- When Jira does not put a new ticket into the sprint, the page says why.
- "By work" lists the issues by the initiatives and workstreams of Travelr, when the plugin "Travelr and Walkr" is on and has data. "One story…" makes one ticket for a finished workstream, with a web link to each of its finished issues. An issue that is still open or has a ticket stays out, and the dialog says which.
- The list says when the ticket of an issue is in a project without a tick, or when Jira does not show it. A ticket that moved is linked under its present key.
- "Not the same state" shows finished issues whose ticket is not done, and done tickets whose issue is open. "Move ticket to Done" moves the ticket.
- An open ticket of the Jira board shows its issues under "In the repository", with "Make an issue…". One press makes one issue, links it to the ticket, and puts a link to it into Jira. The dialog proposes the repository and says why. Only a private repository can be chosen, and it is checked again right before the issue goes out.
- When the answer for a new issue is lost, or the tracker reports a problem of its own, the dialog says "Not known" and makes no second one. "Look in …" finds the issue in the list of its repository. Only a look ten minutes or more after the loss can say that there is none. All this holds also when the ticket moved to another key.
- "Write a document…" in an open ticket of the Jira board writes a document about work around the code, such as a certificate or a server. One press saves one file in a repository of its own on the computer of the Pi, commits only this file, and puts a link to its page into Jira. Nothing is pushed. The repository must be private: when it has a remote, the tracker of the remote must say so. "Write on…" opens the document again, and a file that changed meanwhile is not overwritten. When Git refuses the commit, the file stays, and the page shows the words of Git with "Commit again". This needs the plugin "Docsite-Internal" with its setting `operations`; without them the dialog says what is missing.
- The panel of a ticket says when the ticket is done and its document still has empty parts. When all parts are written and the ticket is not done, "Move ticket to Done" stands there.

### Changed

- When a new try for a move, a web link or a comment fails, the page says what that try did not do. It no longer says that the thing is missing, because an earlier try with a lost answer can have done it.
- The page has the look of the Jira board, and on a phone everything to press is large enough for a finger.
- Tickets go through the plugin "Jira board" (`tenant.jira-board`), which this plugin now requires. It has the one key and the one way to Jira, and only projects with a tick there get tickets.
- A draft begins with the text of its type from the settings of the Jira board. Below it stands "From the issue", with the address and the text of the issue. The fields of the form have the values of those settings.
- One press makes one ticket, and the ticket gets a web link to its issue at once.
- Pairs, drafts and drafts with a lost answer stay. Version 0.1.1 can't read the drafts after the update: make a backup if you may want to go back.
- The page is in German too.

### Removed

- The ways to Jira of this plugin's own, by REST and through an MCP server: the part `jira` of `tenant.issues-to-jira.json` is not used any more. Set up Jira in the Jira board.
- The templates with their `write` and `{{...}}`: the part `templates` is not used any more. The page names both parts while they are in the file, and the trackers in it go on.

### Fixed

- A choice in an old draft shows its value also when its letters differ from Jira's in upper and lower case.
- When the Pi starts the program of a session, or the program that runs the terminals of This device, that program no
  longer gets the variables with the keys of Jira and of the trackers. One that runs already keeps them: restart the Pi
  after the update. This needs a Pi Roam of the same build.
- The list of spaces uses version 3 of `window`. Install `tenant.hc-window` from the same build.
- With Torch colours in light mode, the project mark and the preview of a draft are pale again on its white card.

## [0.1.1]

### Fixed

- The spaces of the window can be chosen again. The page needs `tenant.hc-window` with version 2 of its object `window`.

## [0.1.0]

### Added

- The page "Issues to Jira" for owners: the open issues of the space that is open in the window, or of another folder or
  repository, from Forgejo, Gitea or GitHub, with a filter, a choice of several and the ticket of each.
- Linking an issue to a ticket, with the likely tickets first, and unlinking. A web link in Jira and a comment in the
  tracker are separate presses.
- Drafts from templates, shown as a ticket card that is edited in place and checked against what Jira says of the
  project. An agent without tools can write the fields that ask for words.
- Submitting several drafts on a press, to Jira Cloud, to Jira Data Center or through an MCP server. After a lost answer
  the plugin looks for the ticket before anything is sent again.
- The ticket card as a component for other plugins, and the issues beside a session.

### Fixed

- A late look, a restart or another account no longer leads to a second ticket of a draft. Only a look by the same
  account that begins ten minutes or more after a lost answer opens the draft again, and the next submit looks once
  more. Another account, site or way does not send such a draft again. When it can't be known, the page says so.
- A submit sends no draft that is not open, also when a look opens it meanwhile. At Cloud the `cloudId` belongs to the
  account that a draft remembers, so another one does not send it again. "Not known" names "Remove" as the way out.
- The sample templates give `priority` no value, because a team-managed project can lack the field.
- An error of Jira, an MCP server or a tracker shows no key and no email, also when the other side repeats them.
- No text of an issue can stop the Pi.
- An address with a name of a user in it is refused, so `http` goes to this computer only.
- One bad project in a template holds no other draft back.
- One link or a few drafts read their issues by the numbers, and what was read goes away after its time.
- A required field that Jira can fill by itself does not hold a draft back.
- A picture in an issue does not load in the card.
