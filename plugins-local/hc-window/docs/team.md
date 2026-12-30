# See the team of a space

This page shows how you watch and use all agents of one space at one time, in a tab for each role.

## Open the team

Press **Team of** and the name of the space, the button beside **Team** in the right rail. The team opens at the tab of the terminal that you used. **Window** leads back, and `Alt+Shift+T` does both. To see another space, choose it in the head.

| Tab | Shows the terminals with the role |
| --- | --- |
| **Coordinator** | `coordinator`, `retired-coordinator` |
| **Scouts and researchers** | `scout`, `researcher` |
| **Workers** | `worker` |
| **Reviewers** | `reviewer` |
| **Other** | Another role or none, also a shell. This tab shows only while it has a terminal |

The role is the label `skill.role`. The skill `herdr` of the kit [tenant-pi](https://github.com/ryg40/tenant-pi-core) sets it.

## Use an agent

1. If the head shows, for example, **2 need you**, press it. Each press goes to the next agent that waits, also in another tab.
2. Press in the terminal, then type.
3. To see one agent large, press **Make … large**. The same button makes it small again.

Tiles move when an agent starts or ends. So a press less than half a second after such a move does nothing, and then no terminal has the keyboard. The same is true for a file that you drop. Press again.

You cannot swap views here, because their order is that of their starts. A shell that you start here with a split shows under **Other**.

## The coordinators

The coordinators stand below each other, in the order of their starts. The **Active** one is open: the newest one with the role `coordinator` that runs an agent. Press another one to open it. One that you type in stays open when a new one starts.

The last three that ended show while `hc` lists them. Their screens are gone.

**Started by** names the coordinator that started this one. After a handoff with the skill `herdr`, the lines say **Took over from** and **Handed over to**.

To hand the work over to a new coordinator:

1. Press **Handoff…** at the active one. This needs the plugin `tenant.hc-roles`.
2. Read the preview, and press its start. The command goes into the input line of the coordinator.
3. Come back to the team, and press Enter in that terminal.

The helper of the kit decides whether a handoff is due. Below its limit of tokens, it only sends the models of the roles.

## What the Herdr app sees

While you use the team, each terminal that shows takes the size of its tile. A Herdr app that shows the same terminal sees that size too, until somebody uses the terminal there. Then the tile shows it scaled down.
