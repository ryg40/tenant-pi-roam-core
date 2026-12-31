## [Unreleased]

### Added

- "Rewrite" in an open ticket, and `/rewrite TIDE-12` in the line under the board, write its title and text again in clear words. You see the old and the new text beside each other, what the new one lost, and what the ticket does not say. One press changes the ticket, another one adds the questions as a comment. Pictures, tables, panels and task lists stay in Jira below the new text. When the ticket changed in Jira meanwhile, nothing is sent.
- "First prompt" in a ticket, or `/sharpen ABC-12` in the chat, writes what the agent of a teammate needs to start: the task, where to begin, what is known and what is not confirmed. It searches the documents of the repository that you choose for the project, and in the full edition also the notes and sessions of agents there. You see each quote with its source and can take it out. One press puts the text at the end of the description, and all other text there stays as it is.
- "Architecture" in an open ticket, or `/architecture` in the chat, makes one design from the tickets that you tick: requirements with the key and the exact words of their ticket, the design, decisions and open questions. It also searches the repository that you chose for the project under "First prompt". A quote that is not in its ticket or its passage is left out, and the page says so. The model of your new sessions writes it, or another one that you choose. You copy the text, or add it to one ticket as a comment with one press.
- "First prompt" and "Architecture" add one comment for each text to a ticket, also when it is open on two pages. When it is not known whether Jira got the comment, the window says so, and only "Send it again" sends it once more.
- A text of a ticket for a model also goes without the passwords in tables and columns: "…" or a name such as HIDDEN_1 stands in the place of what is below, beside or behind a word such as "Password". This does not find every password.
- Under the columns there is a line to ask in. A light model answers: it can show only some tickets, set the filters and the lanes, hide columns, and find tickets. "Back to the view before" brings back what you saw. The model gets no tools, and its answer is checked against the board before any of it shows.
- The chat proposes changes of tickets: a move, a new title, priority, person, points, due day or label, a comment, or a new ticket in the form "New ticket". You see the old and the new value and press once for each ticket. Nothing goes to Jira without that press. A value that changed in Jira meanwhile does not go: you see both values first, and which of the other values went.
- A mark under the toolbar says when the board shows only some tickets or hides columns, and brings them back.
- The settings have the line "Model of the chat". It names the provider that gets the texts of the tickets. Without a choice of yours the chat takes Claude Haiku 5.5, Gemini 3.5 Flash-Lite or GPT-6 Luna, the first that you are signed in for, else the model of new sessions.
- The page "Savings", behind a button in the settings, says what these steps would have cost if an AI assistant had done them over the MCP server of Atlassian: for this month, the last month, this quarter or all. It shows a low and a high estimate, and each price with its date and source. You choose the AI model and your price in percent of the list price, and can take the report along as Markdown or CSV.
- Pi Roam counts what people and agents do in Jira from here: how often each kind of step was done on a day, and how large the answers were. It does not keep who did it, which ticket it was or any text. A search counts one time, however many words you try. What the pages read by themselves does not count, nor does a step that failed, nor the demo. After 400 days a count is deleted.
- "Savings" also counts what a person opens in another plugin that uses this Jira: one time for each form, search or ticket, not for each read of that plugin.
- Another plugin can show a part of its own in an open ticket, below the status, and can read the words of a ticket of a ticked project: the title, the description, the labels, and how many pictures and comments there are. A mention of a person becomes "[a person]", an email address becomes "…", and no picture, no file and no comment goes along.
- In a service project of Jira Service Management, each comment from the board is now an internal note, which customers do not read. Before, it had no mark, so customers could probably read it. To answer a customer, press "Reply to customer" below the field for a comment. The list shows at each comment who reads it. When Jira Cloud refuses an internal note, nothing is sent, and you can write the note in Jira. The page warns you when the customer can read an internal note, or when your text did not go out as a reply.
- An open ticket shows its resolution, when it was resolved and updated, all its sprints, its request type, and each time limit of a service project: the time left or how long it is over, with the time when Jira was read, or whether it was kept. The settings also offer fields that you can only read, and say so. Teams, lists of persons, and the request language now show too. A long text keeps its tables, also in Jira Data Center.
- In an open ticket you can change the epic and each field of your administrator that the settings show and that Jira lets you change: a line, a long text, a number, a date, a date with a time, choices, words, a person, components, and versions. You can also empty a field that is not required. When somebody changed the field in Jira or on another page meanwhile, nothing is written. A long text that has more than Markdown can hold, such as a table or an indented line, stays as it is: the ticket says that you can change it only in Jira.

### Changed

- The session of a ticket gets the description as Markdown, with its links, tables and marks.
- In a ticket of Jira Data Center, a mention of a person and the name of a picture show as such, not as the signs of Jira around them.
- "New ticket" has a description, which begins with the text for its type. The lines in brackets are hints: Jira does not get them. When you change the type, the text of the old type gives way, but a text that you changed stays, and a button offers the new one.
- "New ticket" shows the fields that the settings name for the type and each one that Jira needs, so a ticket that Jira refused before for an empty field can be made here. For a field that this page cannot fill in, it says so and links to Jira.
- "What Jira gets" in "New ticket" shows the text without its hints, and the values that the settings fill in where the dialog has no field for them.
- "Close" in "New ticket" keeps the title, the text and the fields until you open it again. Only "Discard" deletes them, and it asks first.
- Only projects that are ticked in the settings are shown and changed: another board, a ticket opened by its address and a write to one are refused. The projects of the demo are ticked from the start.
- `project` is no longer a part of `tenant.jira-board.json`: the ticks take its place. A file that still has that line does not count until you take the line out.
- In the demo, a new bug needs its "Affected pier", as a field that a real Jira wants, and a new ticket keeps its text.
- A new ticket is not sent while a field that Jira requires for its type is empty. The dialog names the field.
- A board offers the priorities that new tickets of its project can have, not all of the site.
- The page looks like a Jira board, in light and in dark, with every colour choice of Pi Roam: grey columns, white cards, blue for the first action. All menus and dialogs of the page have the same colours.
- A card shows its title first, then its epic, labels, subtasks and due day as marks, and at its foot the type, key, comments, points, priority and person. In lanes by epic the card leaves out the epic, which the lane shows.
- While you drag a card, a blue line shows its new place, and the card stays pale in its old one.
- In an open ticket the status is one button below the title, in the colour of its kind. The fields stand below each other.
- The line for a limit shows only in columns that have one.
- With the focus of the keyboard, a button, a link, a field or a card shows a clear blue ring, in light and in dark. A row of a menu is filled instead.
- A long name of an epic, a person, a status, a sprint or a board gives way: the key, the count and the marks beside it stay in view.
- Without a configuration file, the page starts at the first step and names the demo, which needs no Jira.
- The gear in the head of the board opens its settings. There you tick the projects that this Pi may use, and each tick is saved at once. Where no project is ticked, the board opens this page.
- For each ticked project you choose which fields a card and the open ticket show, which fields "New ticket" has for each type, and what a field is filled in with. A field that Jira requires stays on, and its button says why. A project with several finished statuses also asks where finished work goes.
- The three texts of a new ticket can be changed, and the first ones brought back. What you type stays in the browser until you save it, also when somebody else saves the text first.
- An open ticket shows the other fields that you choose in the settings.
- The settings say how the server signs in to Jira: the name of the variable with the key, never the key, and that every change has the name of the account of that key. When Jira refuses the key, they name both causes.
- When the configuration file still has the line `project`, the page says that this line has to go and what replaces it. For another wrong part it names the part.

### Fixed

- When "Read again" on an old board or ticket gets no answer, a later read by the page itself no longer counts as one more step in "Savings".
- When the Pi starts the program of a session, or the program that runs the terminals of This device, that program no longer gets the variable with the key of Jira. One that runs already keeps it: restart the Pi after the update. This needs a Pi Roam of the same build.
- A card that you move twice in a row stays at its last place, also when Jira answers late to the first move.
- A label that somebody else gave a ticket meanwhile stays when you change its labels.
- A board of Jira Data Center shows also when Jira does not say its project with the board. A board with tickets of several projects is still left out then.
- The board of a Jira Cloud still reads its tickets after 30 January 2027, when Atlassian ends the two calls that it used. On a Jira Cloud, a page of tickets that cannot be read keeps the board of before.
- The page has the same ground as the board also when it is not available and when the list of boards cannot be read.
- When the settings name another Jira while a page is open, a move, a change, a comment or a new ticket from that page does not go to the new one. The same holds for a session or an item of Commandr from a ticket that is still open from the Jira of before, and that ticket shows the state of its own item of Commandr, not of one with the same key in the new Jira. A new ticket also stays unsent when the board belongs to another project than when its dialog was opened, however often you press; close the dialog and open it again, what you typed stays.
- When a variable of the server is missing, the setup page shows only that variable and what to do with it, not the steps and a new file to copy.
- The demo says that it contacts no Jira, not that nothing leaves the computer.
- With Torch colours in light mode, the marks on white cards show again: the count of a ticket's tab, its status and labels, the points on a card, the bar of the sprint and the count of more people. They have the pale surface colour.
- A card shows the priority of its ticket also when a new ticket of the project cannot have one, and points of 0. A priority that Jira does not list for new tickets stands there with its name.
- In a ticket of Jira Data Center, a sign behind a `\` begins no bold and no other mark: `\*` stays a star.
- In a ticket of Jira Data Center, a table shows its cells as Jira does when a cell has `\|` in it or a value stands behind a head, as in `||Password|abc12|`.
- A text of a ticket for a model goes without what stands below the name of a password in a table, also when other rows stand above that name. When a later row has fewer cells than the row with the name, its first cell with a `|` of its own and all cells behind it stay out too. This can also hide a word that is no password.
- A password that is a plain word in a table stays out of a text for a model also below or beside merged cells of Jira Cloud, behind a `||` in the middle of a row, as in `|ada||abc12|`, and in a table of only heads, as in `||Live||Password||abc12||`. When rows with values stand below such a first row, a password in it still goes to the model, since it looks like a head. A table of Jira Cloud with more than 20,000 places, where a merged cell counts once for each place it covers, is read as before.
- When the settings change to another Jira while you ask the chat, the answer no longer shows under the new one.
- Without a repository, "First prompt" says that nothing was searched, not that nothing was found.
- When it is not known whether Jira got the questions of "Rewrite", the button says "Send it again".
- An answer of the chat stays while Pi Roam waits for Jira to answer a change of it: "Close", a new question, "Skip" and "Send it again" on another page then say that the change is still on its way.
- When the chat asks for a way to move a ticket, a screen reader says that last.
- The setup page names the file before the token, so that a session that starts in between does not get the token. Its example address belongs to nobody.
- A day on the page is the day where you are. In New York, a card that is due today no longer says "1 d late" from 7 pm on. "yesterday" in an open ticket is only the day before today, and "Ends today" shows only on the day when the sprint ends.

## [0.1.0]

### Added

- The page "Jira board" for owners: the columns, cards, limits and the sprint of a board in Jira Cloud or Data Center, and a demo without Jira.
- Moving cards by hand, by keyboard, by a menu and by touch, with the reason on a card that Jira does not take.
- A layout for a phone, one column at a time.
- Search, filters and lanes by epic or person.
- The ticket beside the board: fields to change in place, comments, history, subtasks and links.
- New tickets, which go into the shown sprint, and one private session for a ticket.

### Fixed

- Beside the terminals of `tenant.hc-window`, `c` opens the dialog and a new session opens by itself only while the board shows and is what you used last.
- Jira gets what the person saw and meant, one time, by a clear press: a move carries the status that the card had when it was taken, a release outside of the columns moves nothing, and nothing waits for a lost connection. A text that was typed stays until Jira has it, also beside a change by somebody else.
- An incomplete date does not take a due day away. All tabs of a browser have one draft and send it one time. A new ticket goes only into the sprint that the page showed, and a move only into the column that it showed. The board keeps a pause of Jira that gets longer.
