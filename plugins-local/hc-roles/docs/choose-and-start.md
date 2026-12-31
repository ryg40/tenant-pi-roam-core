# Choose the role models and start the agents

This page shows how you choose the models for the roles of a space, start its agents with them, and change the active account.

## Choose the models

1. Open **Role models**, and choose a space.
2. Choose a **Model** and a **Thinking level** for each role that you need. **Any** means that you choose none, and then no agent starts for that role. The researcher and the scout share one choice.
3. To add another reviewer, choose a model under **Add a reviewer**. A space has at most 4 reviewers.

The page saves each choice at once, for all owners of this Pi. The number after a model is its active account.

The Herdr app has its own sets and favorites. This page cannot read them, and a change here does not go there. To copy a set from the app:

1. Press **Copy All** or **Copy Subagents** in the app.
2. Paste the text under **Fill from a role models line**.
3. Press **Use this line**. It replaces the set of the space. The page names what it could not take over.
4. Check the model of the coordinator. A text from **Copy Subagents** keeps the current one if it has no replacement that this page can use.

This page has the same two buttons. **Copy All** gives the command for a handoff, and you can write a note after it. **Copy Subagents** gives the models of the other roles as one line, and the next coordinator if you chose one.

### Use a set in other spaces

Switch on **This set is a favorite**. In another space, choose the set under **Use a favorite**. You can keep 20 favorites.

## Start the agents

What a start does depends on the space:

| The space has | A start |
| --- | --- |
| An empty shell in the tab of a role with a chosen model | Starts the agent of that role there. A new coordinator needs such a shell in its tab too |
| A coordinator with too many tokens, and a chosen model for the next one | Puts the command for a handoff into its input line |
| Another coordinator that runs | Sends it the chosen models of the other roles, if it does not have them yet |

1. Read the **Preview**. If **Start** is off, the page says why.
2. Press **Start**. The question shows a new preview, with the terminal, the model, and the account of each agent.
3. If the question says that an agent starts without permission questions, decide whether you want that. Such an agent runs commands and changes files without asking you.
4. Press **Start** in the question.
5. Look at **Last start**. It names each agent that did not start, or did not get its first message.
6. After a handoff command, open the terminal of the coordinator, and press Enter there.

You can close the page during a start.

### When the end is not known

Look at the terminals first, because some agents can run already. No start is possible on that machine until 620 seconds after the one with the unknown end began. The page shows the time.

### When the coordinator has no label

The page gives no preview if a message or a handoff is due, but no agent there has the label of a coordinator. Give the label on the machine of the space. `hc get <terminal> --json` shows the two IDs, as `herdr.space` and `herdr.tab`.

The command picks the newest terminal in the tab that runs an agent without another role. The agents of the coordinators in `cleared` go to that terminal.

1. Preview the changes with `--dry-run`:

	```sh
	herdr-role-set --coordinator <space> <tab> --dry-run
	```

2. Check `coordinator`, the terminal that gets the role, and `cleared`, those that lose it.
3. If both are right, run the command without `--dry-run`.

## Change the active account

Another account counts for all spaces of that machine, also for agents that the Herdr app starts. Agents that run, sets, and favorites stay as they are.

If a family of models has more than one account, choose another one under **Accounts**, and press **Use it**. If the page says that the result is not known, wait until it shows the active account again.

## In the window of hc

The left rail of the window has the same sets and starts:

- **Set** shows or hides the panel **Role models** at the bottom. At first, the panel shows in a window that is at least 896 px high.
- Press a tile in the panel to choose the model of that role. Press the star to keep the set as a favorite.
- **Start** asks the same question as the page. The line below it says what a start does, and for 10 minutes how the last one ended.
- The bar below each space shows the tokens of its coordinator. It is yellow from 240,000 tokens and red from 300,000. A handoff can be due before that.
