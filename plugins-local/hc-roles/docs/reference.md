# Reference

Look up what stops a start, how often the page reads its numbers, and what the plugin stores.

## What stops a start

The helper decides what a start does, and the page shows its preview. The plugin has no rule of its own about models, accounts, or handoffs. If it cannot read one field of the preview, no start is possible.

The server asks the helper again after you answer the question. Nothing starts in these cases:

- The set, a terminal, its folder, a model, an account, or the coordinator changed after the preview.
- Another start ran in the space after the preview.
- Another start or a change of an account runs on the same machine.
- An earlier start on the machine has an unknown end, and less than 620 seconds passed.

The server runs each preview at most once. A double click, a lost link, a reload, or a restart of Pi Roam starts nothing again. The same is true for the question about an account. The server refuses that change if another account became active after the question, or while a start or another change runs on the machine.

## What the page cannot prevent

- **A change in the last moment.** The helper looks at each terminal again before it starts an agent. It leaves out a terminal that changed, and **Last start** names it.
- **Another terminal for a message.** The preview names the coordinator with the label `skill.role=coordinator`. The helper prefers its own record, so a message or a handoff command can go to another terminal. **Last start** then names both.
- **An agent without permission questions.** The helper reads this setting once more at the launch. **Last start** says when such an agent started.
- **A start or a change by the Herdr app.** The page does not see one that runs at the same moment.
- **A break during a start.** If Pi Roam stops during a start or loses the answer of the helper, the end of the start is not known. On another machine, `hc` ends the helper after 10 minutes.

## How often the page reads

These reads happen only while a page shows the plugin. **Read again** reads the spaces, the tokens, and the models at once.

| What | When |
| --- | --- |
| The spaces | Every 5 seconds |
| The tokens | Every minute |
| The models and the accounts | Every 5 minutes, and after a change of an account on this page |
| The preview | Every 5 minutes, and after a change of the set, the coordinator, an account, or a start. **Check again** reads it at once |

## What it stores

The store of this Pi has the set and the last start of each space, and the favorites. If two pages change one set, the second change is refused, and that page shows the newer set.

The core edition can find a set of a full edition, with a model that the core does not have. The role then counts as **Any**, and the page names it. A favorite with such a model does not show. The store keeps both for the full edition, until an owner changes the set in the core.
