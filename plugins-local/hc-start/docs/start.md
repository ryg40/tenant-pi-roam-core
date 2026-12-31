# Start a terminal or an agent

Start a shell or an agent in a terminal of `hc`, also with a first message. The last section says what to do when a start gets no answer.

A space holds the tabs for one piece of work. A coordinator is an agent that leads a space and gives work to other agents.

## Start from the form

1. Press **+** in the title bar.
2. Choose the **Space**, or **New space**.
3. In a space that exists, choose **New tab** or a tab under **Place**. In a tab, **Side** says where the terminal goes.
4. Choose the **Folder**. For one that is not in the list, choose **Another folder…** and type its whole path. `~` is the home folder on the machine of the start.
5. Choose the **Program**. For Pi, you can also choose a **Model** and a **Thinking level**.
6. If you want the agent to lead a new space, leave **Name of the tab** empty. A name such as `review` gives it no role. Only the kit [tenant-pi](https://github.com/ryg40/tenant-pi-core) gives this role, and [the label `where`](reference.md#the-label-where) says which names do.
7. Press **Start**.

The page of the new terminal opens. If you went elsewhere before the start ended, the form names the terminal instead.

If a program that you installed is not in the list, wait one minute and open the form again. An alias of your shell does not count as a program. The reference says [how you add a program](reference.md#the-programs).

A start never goes to another place than the one you chose. If the space, the tab, or the program is gone, the start is refused.

### On another machine

If `hc` knows more machines, the form has the field **Machine**. You cannot choose a machine that is not connected. The other machine needs `sh`, else nothing can start there.

## Start with a first message

These steps are for Coding, with the plugin `tenant.hc-window`.

Warning: Other programs on that computer can read the message, because it is an argument of the agent's command. Write no password or key into it.

1. Press **+** beside a project.
2. Write the first message.
3. Choose the program and the model.
4. Press Enter, or **Start a thread**. Shift+Enter adds a line. On a touch screen, Enter adds a line too.

If the project has no coordinator, the new agent gets the tab `coordinator`, and with the kit also that role. Otherwise it gets the tab `agent`, without a role.

The box keeps your message until the agent starts to work. Then its chat opens. If the agent started to work while you were away, the box is empty when you come back, and no chat opens. This browser remembers the program and the model for the project.

The wait ends without a chat when you press **Stop waiting**, when the program or its terminal ends, or when the agent stays idle for 5 seconds. The agent can still run, and it may have your message. Open its terminal before you send the message again.

To go on with the session of a coordinator that ended, press [**Resume** in the project](../../hc-window/docs/coding.md#go-on-after-an-agent-ended). The program is then fixed. You cannot resume a session that starts or runs already on the same machine.

## When a start gets no answer

The page says **An earlier start had no answer**. The terminal may be there.

1. Look for it in the list of the terminals. On a slow machine, a start can take 20 seconds.
2. If it is not there, press **Send again**. If hc lists the terminal of the first start, no second one starts.
3. To give the start up, press **Leave it**.

After a restart of Pi Roam or a reload of the page, look at the list first. A reload forgets the start without an answer, and keeps only the text of a first message.
