# Changelog

## [0.1.0]

- The role models of each space of this machine, the preview of `herdr-role-set`, and its start.
- Favorites, the active account of a family, and the spaces of other machines.
- A start is refused when another start ran in the space after its preview was made.
- The question names the terminal of the coordinator, the models in a message, and an agent that starts without permission questions.
- "Last start" names what a start left out. No start is possible while one with an unknown end can still run.
- After a change of the active account, each page reads the model table again, also when the page that asked is gone. Else it is read each 5 minutes.
- "Last start" names an agent that the helper started without permission questions, and a message or a handoff that went to another terminal than the preview named.
- On macOS, the core of hc is found in hc's state folder.
- The link to a terminal shows only while that plugin is installed.
- Three parts for the rail of `tenant.hc-window`: the panel "Role models", "Set" and "Start" with the line of what Start would do, and the tokens of the coordinator.
- A "Check" in the rail when the preview refuses or fails: it asks the helper again at once.
- A press on "Start" reads the preview again before the question. All pages that show a space share one preview.
- "Fill from a role models line" also takes over the coordinator that a line of "Copy Subagents" names.
- What you type into "Fill from a role models line" while the line before it is saved stays.
- Memoized the Role models rail panel and its subcomponents so unchanged window updates skip re-rendering it.
