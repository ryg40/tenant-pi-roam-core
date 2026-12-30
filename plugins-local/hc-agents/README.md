# Agents of hc

One page that lists the agents in the terminals of `hc` (herdr-core), on the Pi's machine and on each machine that its core knows. It is live. Its only write to hc is the mark that you looked at an agent. Only an owner of the Pi can read it. An owner opens it with the robot icon in the title bar. The number at the icon counts the agents that need you.

## What it shows

Commandr comes first, then the groups. The groups are: needs you, done (not seen), working, idle. Pinned agents come first in a group, then the newest change. A row has the title, the program, the space and tab, the machine, the folder, and how long the status lasts. A text that hc does not give stays empty. The title opens the terminal (`tenant.hc-terminal`), and the icon beside it the chat (`tenant.hc-chat`). Without that plugin, the link opens the home page. Terminals with no status are plain shells and are not in the list.

The status is the one of Herdr:

| hc word | Group |
| --- | --- |
| `working` | Working |
| `blocked`, `error` | Needs you |
| another word, and the turn is higher than the label `herdr.seen` | Done, not seen |
| another word | Idle |

- Without the label `herdr.seen`, an agent is done when the plugin saw it work and then stop. An agent that had stopped before the plugin started is idle. After a restart of the Pi, such an agent is idle again.
- A sub-agent without a pane of its own is never done, because nobody can look at it. Herdr shows it inside its parent. This page gives it a row of its own.

A machine that does not answer has a line below Commandr, and its agents are not in the list. After a new connection, the plugin reads the agents again before it shows them. When the link to the local core or the connection of the page is lost, the page shows no agents at all.

## Commandr

Commandr is the coordinator session that directs all others. It has a part of its own at the top of the page, whatever its state, and is in no group. So you can open it with one press also while it is idle. Its row says the state in words, where another row has the space.

- **Which agent it is:** one with the role coordinator (the label `skill.role`) in the space with the name `commandr`, on any machine. Upper and lower case, spaces around the name and an emoji before it do not count. The name is the part of the label `where` before the last ` / `. Without that label, it is the last part of the folder in which the terminal started: a start in a folder `commandr` is enough. A terminal in no space (no label `herdr.space`) is not Commandr. The server decides this (`commandr.ts`).
- **In `tenant.hc-window`:** it normalizes a name in the same way, but it decides for a space, by the name that it shows, also one given in the layout. This page decides for one coordinator, by its own label or folder. So a space that has the name Commandr only in the layout stands first in the window and not here.
- **More than one:** each has a row with its machine. The page cannot know which one you mean.
- **None:** the part says that it was not found on a connected machine. It can still run on a machine that is away. With `tenant.hc-start`, a link opens the page that starts a terminal.
- The number in the title bar, the sound and the notices count Commandr like each other agent. The block "Agents" in the window ("In the window") has no part for Commandr: it stands in the group of its state, and an idle one can be behind the button that shows the others.

## In the window

`tenant.hc-window` shows the block "Agents" in its left rail: the component `rail-panel` of this plugin. Its only prop is `onUse(address)`, called when the person presses an agent. It has the groups and the order of the page. A row has the title, the pin, the time, the space, and the machine when it is another one. The tooltip has the rest. Of the idle agents 5 show, and a button shows the others. The block writes nothing to hc, and a look at it is no look at an agent.

## A look clears "done"

An agent stays done until a person looked at it. When its terminal (`tenant.hc-terminal`) or its chat (`tenant.hc-chat`) is on the screen of an owner, the plugin writes `herdr.seen` with the turn that ended, as Herdr does. Then it is idle in each window of Roam and Herdr.

- A look needs a window with the focus, and a part of the agent's terminal or chat visible in it: a part that you must scroll to first does not count. This is also so inside `tenant.hc-window`. A hidden tab, a window in the background and a page with a lost link are no look. A chat is one only while it shows rows that are surely those of this agent: not a guess, not the screen of the terminal, not an empty chat.
- Each turn is written one time while the agent stays in sight. So "Mark unread" in Herdr holds until you go away and come back.
- When hc does not take the write, the page tries it again after 5 seconds. It does not when you went away before that: your next look is a new one.
- The list of this page is no look.

No plugin of Roam hears what another one draws. So `looks.tsx` reads the marks that the two pages set in the document. It does so only while an agent is done or was just marked seen, and only on a change: of the focus, of the marks, of the page around them, or by a scroll or a new size:

| Page | Mark |
| --- | --- |
| Terminal | `data-hc-terminal="<address>"` with `data-hc-terminal-state="live"` |
| Chat | `data-hc-thread="<address>"`, and in it an element with `data-hc-current` |

A page that loses its mark clears nothing any more. Change the mark and `looks.tsx` together.

## Sound and notices

When an agent begins to need you, or is done, an open page of an owner plays a short sound and shows a system notice. The notice has the reason, the title of the agent, and its space and tab. A click depends on what the tab shows at that moment. In Coding with the hc screen, it opens the agent’s chat there. In the window of hc, it opens the terminal there. Otherwise it opens the terminal, or the chat without the terminal plugin, or the Agents page without either plugin. The switches are at the end of the Agents page and count for all tabs of this browser. At first the sound is on and the notice is off. The browser asks for its permission only when you turn the notice on.

The rule is the one of Herdr, with four differences:

| | Herdr | This plugin |
| --- | --- | --- |
| Wait | None | 3 seconds. An agent that goes on in this time makes no noise |
| An agent in front of you that needs you | A sound | Nothing |
| An agent with a parent | Quiet | Quiet, but not a coordinator (`skill.role=coordinator`). After a handoff it has a parent, and nobody else waits for it |
| A task agent of a coordinator (`skill.coordinator`) without a parent | Loud | Quiet |

- An agent in no space (no label `herdr.space`) is quiet, as in Herdr. Herdr has no switch for one agent or one space, so this page has none.
- An agent gives one notice for one turn. It gives a second one only when it needs you after it was done in the same turn, or when hc was lost between the two.
- What is so when the page opens, when hc or a machine comes back, or when the page gets its connection back gives nothing. What happens while no page is open gives nothing later. A tab that the browser froze drops what is older than 60 seconds. This compares the clock of the device with the clock of the Pi: a device that is more than a minute ahead gives nothing.
- An agent is in front of you by the rule of "A look clears done", in any tab of this browser. A look in a Herdr window or on another device stops only the notice for "done", because hc keeps no mark for the other one.
- Another browser or device gives its own sound and notice. While the Herdr window runs too, both make a sound.
- A browser lets a page make a sound only after a click or a key in it. Another tab with a click makes it then. Without one, only the notice comes.
- The page needs a secure address (https, or localhost). Chrome on Android shows no notice of an open page: the switch says so and stays off.
- For a phone or a closed page, use the switches of `tenant.owner-tasks`: it sends a push for a blocked and for a done agent. With both on in one browser, one event gives two notices.

`calls.ts` decides on the server what is news, so all windows agree, and sends one event that nobody keeps. In the browser, `tell.ts` takes a Web Lock for each turn: the tab that gets it makes the noise. A tab that shows the agent takes it first and is silent. The lock ends with its tab, so the tab also tells the others on a `BroadcastChannel`, and they keep that until the call is 60 seconds old. `sound.ts` makes the two sounds from sine tones.

## How it works

`core-link.ts` opens the Unix socket of the local core. `follow.ts` subscribes to its events, reads the machines each 2.5 seconds, and makes a new link after a lost one. `mirror.ts` keeps the terminals and makes the list. `status.ts` has the status rule. The plugin calls `hello`, `events.subscribe` and `machine.list`, and for a look `terminal.label` (`looked.ts`), and nothing else.

The socket is `$HC_SOCKET`, or else `$XDG_RUNTIME_DIR/herdr-core/<$HC_SESSION or default>.sock`. The variables are those of the Pi's server process. Without `XDG_RUNTIME_DIR` it uses `/run/user/<uid>`.

Without that folder too, as on macOS, the socket is `<state>/herdr-core/<session>/<session>.sock`, where `<state>` is `$XDG_STATE_HOME`, else `~/.local/state`. This is hc's own rule. Without `XDG_RUNTIME_DIR`, an hc that started there is found there also after `/run/user/<uid>` appeared, by its `core.lock` in that state folder. When the page says that hc does not run, set `HC_SOCKET` for the Pi's server.

## Where hc 0.1.24 differs from its guide

- `hc connect` and `hc server status` start a core when none runs, on Linux too. So the plugin does not use the `hc` program: a reader must not start a core.
- On a plain connection, the core answers no call after `events.subscribe`. In the framed form it does. There, an answer is one frame without a line end, and the events are lines that can go over frames.
- Nothing on the event stream tells that a machine went away. Only `machine.list` does. After a machine came back, the core sends `missed` with a full snapshot.
- A core can name the machine of a parent by its id or its host name, where the address of the parent has the name of the machine. The plugin changes it first, as Herdr does.
- The snapshot of `events.subscribe` also has the finished terminals, which can be many hundreds.
- Most `status` events of an hc 0.1.22 or older, also of one on another machine, have no `status_ms`. When such an event brings another status word, the plugin takes the time at which it got the event. Records of remote terminals can have `status_ms: null`. Then the page shows no time.
- A core that holds a kept terminal starts again by itself some seconds after its process ended.

## Develop

`docs/branches.md`, "Local plugins", has the commands to check and to install it.
