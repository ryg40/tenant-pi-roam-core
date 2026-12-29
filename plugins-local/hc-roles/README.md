# Role models

The harness, model and thinking level of the coordinator, researcher, worker and reviewers of each hc space, and the start of its agents with them: the panel "Role models" of Herdr, in Pi Roam. Only an owner of the Pi can read it and start. An owner opens it with the people icon in the title bar; in the menu "More" of the bar it has its name. The address is `/?app=tenant.hc-roles.roles`, and `/-/<space id>?app=tenant.hc-roles.roles` for one space. A space of another machine has the machine before its id: `/-/<machine>/<space id>`.

## What it needs

- `herdr-role-set`, a program of tenant-pi, in the `PATH` of the Pi or in `~/.local/bin`. Without it, the page shows the spaces and says that there is no answer.
- For the spaces of another machine: a machine that hc knows and that is connected (`hc machine ls`), with the helper in `~/.local/bin` there. The plugin runs it there through hc.
- hc on this machine, with a running core. The plugin opens the socket of the core itself and never starts one. `HC_SOCKET` names another socket. Without `XDG_RUNTIME_DIR` and without the folder `/run/user/<uid>`, as on macOS, the socket is `<state>/herdr-core/<session>/<session>.sock`, where `<state>` is `$XDG_STATE_HOME`, else `~/.local/state`. This is hc's own rule. Without `XDG_RUNTIME_DIR`, an hc that started there is found there also after `/run/user/<uid>` appeared, by its `core.lock` in that state folder. When the page says that hc does not run, set `HC_SOCKET` for the Pi's server.
- The plugin `tenant.hc-terminal` for the links to a terminal. Without it, there is no link.

The plugin has no rule of a role set. Which models there are, which level a model takes, the account, the text of a handoff and what a start does all come from the helper. The plugin checks each field of an answer. An answer with one field that it cannot read gives no preview, and then no start is possible. `harnesses.ts` holds what is special about a harness.

## Sets

- A set belongs to a space and is kept in the store of this Pi. All owners of the Pi share it.
- Herdr keeps its own sets in the storage of its window. The server of the Pi cannot read them, and a change here does not go there.
- "Fill from a role models line" takes the text of "Copy All" or "Copy Subagents" of Herdr. It replaces the set of the space.
- The choices are the models of the model table and those that the helper lists for Copilot. The number after a model is the account that is active now.
- "This set is a favorite" keeps the whole set for all spaces, at most 20. "Use a favorite" puts one into the space. Herdr has its own favorites, which this page cannot read.
- The core edition of the plugin can find a set that a full edition kept, with a model of a harness that the core does not have. The role then counts as "Any", and the page names it. A favorite with such a model does not show. Both stay in the store: the full edition shows them as before, until an owner changes the set in the core.
- When two pages change one set, the second change is refused and that page shows the newer set.

## What "Start" does

The helper decides, and the preview shows its decision:

1. A terminal with an empty shell in a role tab gets the agent of its role. This is how a coordinator starts: the space must have an empty terminal in the tab of its coordinator. Without one, the button is off and the page says why.
2. A coordinator that has too many tokens gets the handoff command in its input line. The helper does not press Enter.
3. Otherwise a running coordinator gets a message with the models of the other roles.

The helper also finds a coordinator that has no label `skill.role=coordinator`, but its answer does not say which terminal that is. The page then gives no preview when a handoff or a message is due, because it could not name the terminal. `herdr-role-set --coordinator <space> <tab>` gives the label.

The preview names the coordinator with the label. The helper puts its own record of a coordinator before the label, and its dry run does not name the terminal. So when the two do not agree, for example after a failed `hc label`, the message or the handoff command goes to another terminal than the preview named. "Last start" then names both terminals. The plugin cannot prevent it.

The bar shows the tokens of a coordinator: it changes its color at 240,000 and at 300,000. The limit for a handoff is a rule of the helper and can be lower.

## Accounts

A family with more than one account shows the active one. Another account counts for all spaces of that machine, also for agents that Herdr starts. Running agents, sets and favorites stay as they are. The question before a change names the family, both accounts and the machine.

The server gives each question one run. Before it, the server reads the active account again, and refuses the change when it is not the one of the question. After it, each open page shows the models as "reading" until there is a table that was read after the change, also when the page that asked was closed or loaded again meanwhile. When the answer is lost, the page says that the result is not known and shows the account that the table names at the next read.

## One click, one run

- The question before a start names the space, the folder and, for each agent, its terminal, harness, model, level and account. It says when an agent starts without permission questions. For a message it names the terminal of the coordinator and each model in the message.
- A press on "Start" asks the helper again. The question then shows that new preview, and the start names it. The server runs each preview at most once. A double click, a lost link, a reload and a restart of the Pi run nothing again.
- Before the run, the server asks the helper again. When the set, a terminal, its folder, a model, an account or the coordinator differs from the preview, the start is refused and nothing runs.
- When another start ran in the space after the preview was made, for example from a second page, the start is refused too. The page then shows a new preview, and you decide.
- The run belongs to the server, so it goes on when the page is closed. "Last start" shows its end also later. The helper leaves out a terminal that changed and still ends well: then "Last start" names what was not done. It also names an agent that did not get its first message, and one that the helper started without permission questions: the helper reads that switch once more at the launch, after the last check here.
- When the Pi ends during a run, or the helper ends without its last line, the page says that the end is not known. The helper can then have started some of the agents. Look at the terminals first. That helper can also still run, so no start is possible on this machine until 620 seconds after that start; the page shows the time.

Limits:

- Between the second question to the helper and its run is a short moment. A change in this moment is not seen here. The helper itself looks at each terminal again before it starts an agent there.
- A machine makes one preview at a time. All pages that show a space share its preview, also the rail. It is read again after a change of the set, the coordinator, an account or a start, and each 5 minutes. No page shows the space: no preview is read.
- While a page is open, the tokens are read each minute, and the models with their accounts each 5 minutes and after each change of an account on this page. A change that Herdr makes shows after the next read, or with "Read again". A start looks at the accounts anew in any case.
- One start or change of an account runs at a time on each machine. One that Herdr does at the same moment is not seen.
- hc ends a program on another machine after 10 minutes. The link to that machine can break during a run: then the end is not known.

## In the rail of the terminals page

`tenant.hc-window` shows three parts of this plugin in its rail, by their names. Without this plugin, they are not there. Each one takes `space`, the id of a space as in the address of this page, and shows nothing to a person who is not an owner.

| Component | What it shows |
| --- | --- |
| `rail-panel` | "Role models" of the space: the star, "Copy All" and "Copy Subagents", the favorites, the active accounts, a tile for each role, and the colors of the families |
| `rail-start` | "Set", "Start" and one line that says what Start would do |
| `rail-tokens` | the tokens of the coordinator as a bar and a number; nothing while the count is not known |

- They use the sets, favorites, accounts and starts of this page. A change in one place shows in the other.
- "Set" shows or hides the panel, for you on this device. Until your first press, the panel shows when the window is at least 896 px (56rem) high. The title of the panel opens this page, which also has "Fill from a role models line" and the terminals of the last start.
- The star keeps the set of the space as a favorite, or takes it away.
- A press on a tile opens the choice of the role over the rail, or in a sheet on a phone.
- The line below "Start" also says why no start is possible, and for 10 minutes what became of the last one. When the preview refuses or fails, a small "Check" there asks the helper again, as "Check again" does on this page.
- The bar of the tokens is green, yellow from 240,000 and red from 300,000, where it is full. Its tooltip says the same in words.
- `rail-start` has no box of its own. The page that shows it can place its two pieces apart: `data-hc-roles-rail="buttons"` and `data-hc-roles-rail="line"`.

## Copy

"Copy All" gives the handoff command of the helper with a space behind it, for a note. "Copy Subagents" gives the line with the models of the other roles, and with that of the next coordinator when the set has one. "Fill from a role models line" reads both back. A page without https has no clipboard, so it shows the text.

## Tests

`npm test` needs a local release, see `plugins-local/check.sh`. The tests use a stand-in of hc and of the helper from `test/stand-ins.ts`. They start no agent and read no file of the owner.
