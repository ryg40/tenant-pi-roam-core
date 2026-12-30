# Window of hc

The spaces, tabs and splits of Herdr in one page of Pi Roam, with the live terminals and chats in them. Only an owner of the Pi gets it. Open it with the columns icon in the title bar.

- **Full edition:** Pi Roam starts on Home. "Coding" there and "Continue" at the end of the first run open the coding app.
- **Pi Roam Core:** for an owner both open the window at the terminal used last. After the first run `/` opens it too. Each other person starts on Home and gets the coding app from "Coding". An owner can choose another **Start app** in Preferences for everyone. While the window shows, the house in the title bar opens Home. On Home, "Window" leads back. To open the coding app from the window, choose "Switch app…" and then "Coding" in the command menu.

This plugin writes **only the layout** to hc ("The shared layout"), and no key and no label. To close a view ends no terminal. What the person types goes through the page of `tenant.hc-terminal`, and what a menu changes goes through `tenant.hc-start`.

## Projects in Coding

Each project has one agent in charge. `projects.ts` finds it from the terminals of the space, and writes nothing to hc:

- **With a role in the space** (any value of the label `skill.role`, also on an ended coordinator that hc still lists): the coordinator. Without one, the space is no project. The kit [tenant-pi](https://github.com/ryg40/tenant-pi-core) gives the roles, or a person sets the label.
- **Without a role in the space**, as without the kit: the agent in the oldest terminal. So an agent that starts later in an older shell takes over. A plain shell and a terminal that another one started do not count. When that agent ends, the one in the next oldest terminal is in charge. With none left, the project goes away.

An agent in charge without a role is no coordinator for the rest of the window. The project of a space with the name `commandr` stands first. The button **Commandr** opens it when it is the only live one on this computer and has no second coordinator. Otherwise the button opens the list of chats. The page of `tenant.hc-agents` and the list of chats call only a coordinator Commandr.

In Coding, open a project above the sessions to chat with the agent in charge. The number shows the other agents. **Terminal** below the chat opens the agent's terminal or a shell without leaving the project. On another computer, an agent without a role has a read-only chat or, as Pi, none: then its terminal opens. Other computers appear by name. Drag the handle or focus it and press the up or down arrow to reorder live spaces on one computer, also in the window and in Herdr.

**New** above the projects opens the folder chooser. The **+** on a project opens a first message in that space, at `/-/~hc/n/s1?app=pi.coding.app` for space `s1`. It starts a plain agent if an agent is in charge. On an **Ended** project it asks for a coordinator, but only the kit gives it that role. Without the kit the project stays **Ended** while hc lists the former coordinator. Back leaves the form; reloading keeps the draft.

A [handoff](../hc-chat/README.md#in-coding) can briefly hide the row, but the chat stays open. **Ended** shows only while hc lists the former coordinator or its shell and the window knows which session to **Resume**. You can copy a kept draft there. Projects without a live tab don’t take part in reordering.

A mark means, in order: someone needs you, an agent failed, the agent in charge is working, it finished and nobody looked yet, or it waits while another agent works. A project at rest has no mark. Without a link to hc the rows show their last state as old. If another computer goes offline, its rows go away but an open chat stays.

A project address such as `/-/~hc/p/laptop/s1?app=pi.coding.app` stays the same when another agent takes over. A terminal link such as `/-/~hc/t/laptop/t7?app=pi.coding.app` goes to the project if that agent is in charge, including after **New** or a notice. Back returns to the page you came from. Other agents keep their terminal links. Without `tenant.hc-chat` the terminal itself opens. Coding never starts hc.

### A page beside the chat

While a chat is open in Coding, a page opens beside it and not in its place. `coding-page.tsx` does this with the panel and the divider of the window.

| Press on an entry of the title bar or of "Pages" | What shows |
| --- | --- |
| A click, or `Enter` | The chat, and the page at half of the screen |
| Shift and a click, or `Shift+Enter` | The page over the chat and its terminal |
| "Fold" in the head of the page, or `Alt+Shift+F` | The chat alone |
| Ctrl (Cmd) and a click, or the middle button | The entry in a new browser tab, as anywhere |

- **Which pages:** the same ones as in "A page from the right rail". The other entries work as anywhere: the window, the terminals, and Commandr, which opens its chat in Coding.
- **What stays:** the text in the box, the scroll place and an open question, whatever opens, changes, folds or closes beside the chat. A folded page stays mounted, also while you look at another project, and opens again where it was. **Notes** opens the note of the project, or the list of projects while the agent of the chat is not known.
- **Address:** the page stands behind the chat, for example `/-/~hc/p/laptop/s1/~half/tenant.memory.memory?app=pi.coding.app`, or `~full`. So a reload, Back and a copied link bring it back, also when a terminal link goes on to its project. An address that names no page for this place leads to the chat alone. A page whose plugin is not there shows the name of that plugin, with "Fold". A project in the rail opens without a page.
- **Links in the page:** one to a page that opens here stays in the panel, also a chat that you open from the page Agents. Only a link to the terminal of an agent or to a chat of Coding changes the chat on the left, and the page stays. Each other link works as anywhere, also Shift and a click on a stored page of `tenant.artifacts`, which goes to the window. Links in the chat work as before.
- **The terminal below the chat** stays under the chat and keeps its height.
- **Width:** as for a page from the right rail, but kept apart. When the chat and the page do not have 20rem each, the page takes the whole place. A phone shows one view at a time.
- **The same chat twice:** a chat that you open in the page Commandr can be the one beside it. Both show the same draft.

## Address

`/-/t7?app=tenant.hc-window.window`, on another machine `/-/laptop/t7?app=tenant.hc-window.window`. The address names the terminal in use; its tab and space show with it. Without a terminal, or with one that is not live, the page takes one of the same tab, the same space, or the one used last. `windowPath` in `hold.ts` makes the address.

A page beside the coordinator follows the terminal: `/-/t7/~beside/tenant.memory.memory/~in/x/y?app=tenant.hc-window.window`, with the id of the page's app and that page's own piece ("The page beside the coordinator"). A page from the right rail has `~half` or `~full` in the place of `~beside` ("A page from the right rail"). An artifact beside it is `/-/t7/~artifact/<slug>?app=tenant.hc-window.window` ("An artifact beside the coordinator").

## What it shows

- **Left rail:** the spaces below their machines, with their states, and blocks of other plugins ("The left rail").
- **Tabs and splits** of the space, as Herdr has them. Views can be dragged, resized, stacked, split and closed here, for every screen (see "The shared layout"). A tab without a name shows "coordinator" while a live terminal in it has the role `coordinator`, else its number. Only this page shows that word: nothing is written. The titles of "Rename the tab" and "Close the tab" say it too, and the other forms of `tenant.hc-start` go on to show the number.
- **Terminal or chat:** each view is the page of `tenant.hc-terminal` or of `tenant.hc-chat`. Without the chat plugin there is no switch; without the terminal plugin the view says so. The page fills its view: only the line of the view stands above a terminal or a chat. This line has the state, the title, the switch and the menu. The tooltip of the title has the whole title and the address. Notices and "Copy" still show in the terminal, and what waits or is wrong at the end of a chat. The model of an agent is not in this line, because the window does not know it: the chat on its own page has it. On a phone the chat keeps its head.
- **Right rail:** the team of the chosen space and all pages of this fork ("The right rail").
- **Phone:** one view, and each rail in a drawer. Nothing there changes the splits of a tab.
- **Lost link:** the views stay where they are, with a notice, and no state shows as current. A core that is there but does not answer counts as lost after about 12 seconds.

## The left rail

It is 288 px wide at first ("The widths") and follows the left rail of Herdr, with text of 12 px. `rail-common.tsx` has what both rails share, so that they look like one pair. From top to bottom:

- **Colours:** in dark mode the rail, the tabs above the views and the terminals keep Pi's own grey, also with the dark colours of `tenant.torch-light`. The mark `data-tenant-pi-dark` says so, and the README of that plugin has the rule. A page beside the terminals and what a menu opens have the colours of the page.
- **Head:** the search, which is the command menu of Pi Roam, and the fold. The button at the left end of the tabs brings the rail back, and it gets the focus when the rail folds under it.
- **Overview:** the number is that of the agents that need the person. A press goes to the first one, a pinned one before the others, and the next press to the one after it. Without such an agent it opens the page of `tenant.hc-agents`.
- **Switches:** Prompts, Quota, Hosts and Agents show or hide their blocks. Prompts, Quota and Hosts are on at first; Herdr has no Prompts. In the core edition Agents is on at first too (`first-look.core.ts`), because no plugin there has Prompts and Quota is not one of the plugins of the window. A person who pressed a switch before "Prompts" came has to switch it on.
- **Spaces:** each machine that is connected has a "+" with a menu: "Terminal" starts a shell at once in the home folder of that machine, and "Space with an agent…" opens a sheet over the page for the folder and the agent. Both make a new space, and the window shows it. The "+" beside "Spaces" does the same on the machine of the terminal in use; the title of its menu names that machine. This computer comes first, then the machines in the order of hc, so the keys that count the spaces go from top to bottom. A machine without a link says why. Terminals that are in no space stand at the end, under "In no space".
- **Commandr:** the coordinator session that directs all others. Its space stands first, above the machines, with a star as its sign, the word "Commandr" and the name of its machine. A line sets it apart from the machines. `commandr.ts` has the rule, and the team page follows the same order.
  - **Which space it is:** one whose shown name is `commandr`. Upper and lower case, spaces around the name and an emoji before it do not count. There is no setting and no id, because a new start of Commandr gets a new space id. The shown name is the space's own name in the layout. Without one, it is the space part of the label `where` of its first terminal (before the last ` / `), and without that label the name of its folder (`nameOf` in `layout.ts`). So a start in a folder `commandr` is enough when neither of the first two gives another name. It can be on any machine, because this Pi and Commandr can run on two different ones.
  - **Its place:** it is the first space for the keys (`Alt+1`), for "Overview" and in the menu of the team page, and the others move down by one. Only the page does this: nothing is written to hc, and a Herdr window keeps its order. The space is not in the list of its machine, so folding the machine does not hide it. The machine still shows, also when it has no other space. The row cannot be dragged, and no other space can be dropped on it.
  - **Two of them** both stand at the top, that of this computer first. The page cannot know which one the person means, so it hides none.
  - **None:** a row "Commandr" stays and says "not found". That is true for the connected machines only: Commandr can run on a machine that is away. With `tenant.hc-start` the row opens its page with a new space chosen, on the machine that the person chose last. The agent has to start in a folder with the name `commandr`. This row has no number of the keys.
- **A space:** a press goes to it. The tile has a colour that stays with the space, and a framed "C" when the space has a coordinator. The mark is the most urgent state among its terminals, in the colours and shapes of Herdr: a red square needs the person, a yellow ring that turns works, a blue dot is done, a grey ring is idle. The number counts them, and a press on it shows each one with its state and time, also the shells and the closed views.
- **Order of spaces:** when at least two spaces are in the list of a machine, each has a handle there. Commandr is not in that list and does not count. Drag a space among the spaces of that machine with the mouse: either on the row itself (the press opens the space at once, and the drag starts after moving up or down by at least half the row height, leaving the count, role buttons and expanded terminals untouched) or on its grip handle (after 6 px, without opening the space). On desktop the grip keeps its place and shows on hover, on focus and during a drag; on touch it stays visible and starts a drag so a finger on the rest of the row still scrolls. A line shows where the space lands (none when dropping changes nothing), the list scrolls near its edges, and `Escape` (without reaching a terminal) or losing window focus ends the drag. On the handle, the up and down arrow keys move the space, keep focus on the handle (also on rollback), and a screen reader says the new place. The new order shows at once, `Alt+1` to `Alt+9` follow it, and it is written to the shared layout of that machine ("The shared layout"); if the write is refused, the list goes back and a notice says why. Machines, "In no space", and spaces while the link to hc is lost cannot be dragged.
- **Git:** the repository and the branch stand there only when they say more than the name of the space: not `main`, not `master`, not that name again. `↑` counts the commits that the upstream does not have, `↓` those that only it has.
- **At the bottom:** the role models of the chosen space, and the quota. On a low window the spaces keep 200 px, and this part scrolls by itself.

Every tooltip has the whole name and the state in words. While the link to hc is lost, no state, no number and no Git fact shows as current.

**Parts of other plugins:** the rail draws them by the names of their components (`rail-contracts.ts`, `rail-parts.tsx`). Without the plugin its part and its switch are not there.

| Component | Props | Where |
| --- | --- | --- |
| `tenant.hc-roles`, `rail-panel` | `space` | at the bottom |
| `tenant.hc-roles`, `rail-start` | `space` | the chosen space: the element with `data-hc-roles-rail="buttons"` stands at the end of the row, and the one with `"line"` below the bar; what is around them in the component has `display: contents` |
| `tenant.hc-roles`, `rail-tokens` | `space` | below each space |
| `tenant.hc-window`, `rail-prompts`: a place of this plugin, which another one can fill | none | at the bottom above the quota, switch "Prompts". Its search keeps its own keys, and a press or a Tab leaves it: no copy gives the keyboard to a terminal |
| `tenant.quota`, `rail-panel` | none | at the bottom, switch "Quota" |
| `tenant.hc-machines`, `rail-panel` | none | below the spaces, switch "Hosts" |
| `tenant.hc-agents`, `rail-panel` | `onUse(address)` | below the spaces, switch "Agents" |

`space` is the id of the space, with the machine before it for another machine (`laptop/s1`). While the person uses such a part, no terminal gets the focus by itself, as with the page beside the coordinator. A part that throws takes only itself away.

**How Git is read:** hc does not know the branch. While a page shows the rail, the server asks hc every 30 seconds to run one short program on each machine (`machine.exec`, `space-git.ts`), one for all pages. It reads the folder where the first terminal of each space is now. It takes no lock, fetches nothing and does not look at the files, so it changes nothing and says nothing about changed files. A folder that is in no repository, that is missing or that Git refuses shows nothing. The same is true for a machine that gives no answer within 8 seconds. All folders of a machine are read at one time and each has these 8 seconds, so a folder on a dead mount hides no other one. A machine whose read ran out of time is read again only after 5 minutes, because Git programs on a dead mount can stay there and no signal ends them. Until then it shows what that read found, but nothing for a space whose first terminal is in another folder now. A machine that gives no answer at all is asked again after the usual 30 seconds, and rests when it is silent two times in a row. It needs Git 2.31 or newer.

## The right rail

It stands at the right edge over the full height, 260 px wide at first ("The widths"). Its button folds it to a strip with that button, and the terminals take the room. `right-rail.tsx` draws it.

- **Team:** the terminals of the chosen space by role, by the rules of the team page (`team.ts`), each with its title, its time and the mark of its state. The tooltip has the state in words. A press goes to that terminal. A coordinator that ended is only on the team page, which the button beside the heading opens. The number at the heading, in the colour of "needs you", counts the agents of this space that need the person.
- **Pages:** links to the pages of all installed `tenant.*` plugins in three sections — "Roam", "Servr" and "Other" — in the order that the owner saved ("Edit Pages"), else in each section's default order (`page-lists.ts`; Commandr is in "Servr", in the core edition in "Roam", by `first-look.ts`; pages not named in "Roam" or "Servr" fall into "Other" in the order of the menu of `tenant.bar`). A section with no installed page does not show. The window and the team are not in the list. A page opens in the window ("A page from the right rail"). The one that shows beside the coordinator is marked.
- **Page counts:** other plugins can write `{ count, label }` entries for their page id (`data-hc-page`) into the page slot `page-counts`. Each row with a positive integer count shows a coloured pill after its name ("99+" above 99) with `label` as its spoken text, and nothing at 0. While a section is folded, its heading shows the sum of its pages; while the right rail is folded, its toggle button shows the sum of all active pages. Pages under "Inactive" count nowhere. Updating one count redraws only the row, folded heading, or folded button whose number changed.
- **Notes:** pressing "Notes" in the rail opens the note for the project of the space in use (`~folder/<path>` of `tenant.notes`), `~remote/<machine>[/<path>]` for a space on another computer, or `~choose` (the project list without jumping to the last note) for a local space without a usable folder. While Notes stands beside the terminals (also while hidden below 48rem), pressing a space, tab or agent (or its key), or starting a new tab or split in a live space, switches Notes to that space's project whenever the open note does not belong to that space (also after a fallback or Back); a terminal ending, a machine dropping, the fallback address timer, entering a shown terminal with the keyboard, Notes covering all terminals, or overview updates never move Notes (Notes saves unsaved text on leave). Picks inside Notes belong to the space that shows for that visit only: entering another space always opens that space's project and drops earlier picks for it (while picks of the space being left stay for Back), and after a reload the address stays as it is until the next press on a tab, space, or folded "Notes" link, which uses the space's project. Reopening Notes restores the last open note when it was picked in this visit (also after Back or Forward) or still matches that space's project, else the space's current project.
- **Folds:** a press on a heading folds its section.
- **Without room:** the left rail, the page beside the coordinator and the terminals (20rem each for the last two) come first. When the window has no room for the right rail beside what shows, the rail starts folded and opens over the content. With the first widths and the text size of 100 % this is below 1188 px with a page beside the coordinator and below 868 px without one, and 288 px less while the left rail is hidden. A rail that is set narrower needs less, and one that is set wider needs no more. A press outside, also inside an artifact, `Escape` in the rail, or a press on an agent or on a page that opens on its own folds it again. While the menu of the Theme is open, the first press outside or `Escape` closes only that menu. A page that opens in the window takes its place, and after the fold the rail is there as before. A `Tab` into an artifact does not fold it, and after such a `Tab` the page does not see a press inside that artifact. It is the same at every width while an artifact shows beside the coordinator. What the person chose for a window with room does not change.
- **Phone:** a drawer from the right, with one button in the head.
- **Keyboard:** a press on the button or a heading leaves the focus there. A press on an agent gives that terminal the keyboard. A held `Enter` types nothing there (the README of `tenant.hc-terminal`).
- **The title bar:** while this rail is on the page, also folded, the page slot `pages-in-rail` is `true`, and `tenant.bar` shows no button "Pages".

- **Look:** each section is a card, as on the pages of servr, also with Pi's own colours. "Hotkeys" and "Edit Pages" use the same cards.
- **Colours:** the dark blue of the band of `tenant.bar`, in light and dark mode and with each choice of Light colours and Dark colours. This holds for the open rail, the strip, the rail over the content and the drawer. `right-rail.module.css` sets the color tokens on the rail, with the values of `plugins-local/bar/web.module.css`: when they change there, change them here too. A part of the rail that reads another token keeps the colour of the page for it: add the token there. "Needs you" is light red here, "done" light blue, and the counts of the pages are yellow. What the rail opens, such as the menu of the Theme, has the colours of the page.
- **Theme:** the button at the bottom left shows Pi's own setting `Theme` (System, Light or Dark), the same as under Preferences, and its menu changes it at once for all pages of the person. Until the setting has answered, the button shows the last Theme that this browser knows, and the menu opens but its choices are disabled, as without a connection. A refusal shows above the button. In a rail narrower than at first this button and "Hotkeys" have only their icons. It goes while the hotkeys or the edit of the pages show, and the strip has none. `theme-picker.tsx` draws it.

### Hotkeys

The button between the Theme and "Edit Pages". The hotkeys take the place of the pages: each command that has a key, with the keys that work on this device. The window comes first, then the other plugins by name. "Changed" marks a command whose keys you changed, and your own keys have a yellow edge. "Back to Pages" shows the pages again.

**Edit** changes the keys. Nothing counts before **Save Changes**, and **Discard Changes** drops all changes.

- **Take a key away:** press the key.
- **Add a key:** press "+", then the new key with Ctrl, Alt or Cmd, or F1 to F12. For a key of two steps, press the second one within a second. `Enter`, `Tab` or a press elsewhere keeps the key in the edit, also a press on the button that folds the rail: the edit shows it when the rail is open again. `Escape` drops it. Meanwhile no command runs and no terminal gets a key, also not one that you still hold afterwards. A key that the browser keeps for itself cannot be added ("Keys").
- **Go back to the defaults:** press "Reset" at the command.
- **"… is also on: …"** names the other commands on the same key. You can save it all the same: the key runs the command that fits where you are.
- **Where the keys are:** they are your own keys of Pi Roam, the same as under Preferences, "Keyboard shortcuts". They count on all your devices, and a change in one place shows in the other without a reload. A save changes only the commands that you edited. When you changed the same command in another tab meanwhile, the later save wins. When two tabs save in the same moment, the later save can undo all changes of the other one. Without a change, "Save Changes" writes nothing.
- **Only in Pi Roam's own editor:** a key for a command that has none, and a key without Ctrl, Alt or Cmd.
- **On a phone** you can take keys away and go back to the defaults. A new key needs a keyboard.
- An edit that is not saved stays in this browser tab, as that of the pages.

`hotkeys.tsx` draws it, and `hotkeys-draft.ts` holds the edit and saves it. Pi Roam's own editor and this one read a pressed key with the same code (`recordPress` of `/v1/web/commands`).

### Edit Pages

The button at the bottom right of the open rail, and of the drawer on a phone. The list becomes four parts — "Roam", "Servr", "Other" and "Inactive" — each shown even when empty so it can take a drop. "-" takes a page out of the menu, and "+" puts it back at the end of its default section. A press on a row opens nothing now.

- **Order:** drag a row with the mouse, or with a finger on its handle; a finger on the rest of the row scrolls. A line shows where the row lands, also in another part. The list scrolls near its edges, and `Escape` ends the drag. On the handle, the up and down arrows move the row in its part, and at its first or last row on into the section above or below (never into or out of "Inactive"), and a screen reader says the new part and place.
- **"Save" and "Discard Changes"** take the place of the button. The menu changes only with "Save". When a save does not work, the edit stays, and a line says why.
- **An edit that is not saved** stays in this browser tab when the rail folds or the person goes to the team or another page, and shows again with the rail. A reload of the browser tab drops it.
- **Where it is:** in the config file `tenant.hc-window.json` of this Pi, so it counts for all its owners and devices. Open pages show a save, or a change by hand, without a reload. Of two edits at the same time, the later save wins.
- **An inactive page** is only out of this list. Its address, its links and the search open it, and the button "Pages" of `tenant.bar` on other pages keeps its own list.

```jsonc
{
	"pages": {
		"roam": ["tenant.todos.todos"],
		"servr": ["tenant.memory.memory"],
		"other": [],
		"inactive": ["tenant.quota.quota"]
	}
}
```

| In the file | What the menu shows |
| --- | --- |
| no file, or no `pages` | all pages, in their default sections ("Roam", "Servr" and "Other") |
| the earlier form (`active` and `inactive`) | each page of `active` in its default section in the saved order, and `inactive` as before; a read writes nothing, and the next "Save" writes the four lists |
| a page that is in no list, as of a new plugin | at the end of its default section |
| the id of a page that is not there now | nothing; it keeps its place for when the plugin is back |
| a page in more than one list | its first list, in the order `roam`, `servr`, `other`, `inactive` |
| a fault | the last good order, or all pages after a restart, and a line that names the fault |
| `pages` in the file of the administrator (`/etc/pi/tenant.hc-window.json` on Linux) | that order (in either form). Nobody can edit it here |

A save changes only `pages`. Other keys and the `//` comments stay. It writes a new file with the owner, the group and the mode of the old one, and then puts it in the place of the old one. A link stays a link; a second hard link keeps the old text, and extended rights (ACL) go. A save is refused, and the old file stays, when Pi reports a fault of the file (also when it belongs to another user, or when others may write it), when a comment stands inside `pages`, when the file is read only, when the new file cannot get the old owner or group, and for everyone who is no owner. Do not edit the file at the moment of a save: the save wins.

## The widths

Three dividers change the widths: between the left rail and the terminals, between the terminals and the page beside them, and before the right rail. `panel-width.ts` has the rule for all three, and `divider.tsx` draws them.

- **How:** drag the line, or give it the focus and press the left and right arrows. A double click puts the first width back. The pointer changes over the line and the line gets blue. During a drag only the line moves. The terminals get one new size at its end. A drag that the browser takes away changes nothing.
- **Where the pointer finds it:** 9 px. Before the page and the right rail this is the line and the 8 px after it, where no text starts, so the scroll bar and the buttons before the line stay free. At the left rail it is the line and 4 px on each side: the first column of a terminal starts after them, and the scroll bars of the rail end before them.
- **Limits:** each rail 12rem to 30rem. The terminals and the page keep 20rem each.
- **In a narrower window** a rail that is set wider than at first gives way down to its first width, before the terminals or the page get less than 20rem and before the right rail folds. The left rail gives way first. The width that is set stays, and shows again with the room. A drag of one rail leaves the other as wide as it is, so the terminals get the room. This holds until the window, its text size or what stands beside the terminals changes.
- **Where it is kept:** for each person in this browser, one width for each rail, the page beside the coordinator, an artifact, a page from the right rail and a page beside a chat in Coding.
- **No divider:** at a right rail that is folded or open over the content, at a page over all terminals, and on a phone.

## A page from the right rail

A press on a page of the right rail opens it in this window, in each space and tab, with or without a coordinator.

| Press | What shows |
| --- | --- |
| A click, or `Enter` | The left rail, one column of terminals, and the page at half of the screen. The page has the place of the right rail and covers the other columns |
| Shift and a click, or `Shift+Enter` | The left rail, and the page over all terminals up to the right edge |
| "Fold" in the head of the page, or `Alt+Shift+F` | The window as before, with the right rail |
| Ctrl (Cmd) and a click, or the middle button | The first view, in a new browser tab |

- **What stays at half:** the first column. Of views side by side the first one stays, and views below each other all stay. A view that fills the tab stays alone. The person can go to a covered terminal, for example with `Alt+L`: then its column shows and the other one is covered. A swap and the zoom do nothing while a view is covered, and a notice says so.
- **A covered terminal** runs on. Its view stays mounted, and nothing is written to the shared layout. It gets no key, and this page claims no size for it: it keeps the size that it had until another viewer, such as a Herdr window, gives it one. When it shows again, it takes the size of its view. The terminal that stays gets the size of its narrower view, and the old one after the fold.
- **The keyboard:** at half, the terminal that had it keeps it after a press, when it still shows. When another one shows, no terminal has it until the person chooses one. A page over all terminals takes the focus, and no terminal gets a key. After "Fold" with a press the terminal has the keyboard again. With the keys, the focus is in the page after it opens, and at the tab of the space after the fold.
- **To choose a terminal under a page over all of them,** in the left rail or with a key, folds the page.
- **The left rail** always shows beside such a page, also when the person hid it. It cannot be hidden then. After the fold it is as the person had it.
- **The text in a page** stays when the page is folded and opened again, also with other pages in between: a page that was open stays mounted, and the right rail opens it where it was. This ends with a reload, with the way to another page or to the team, and when the last terminal ends while the page is folded.
- **Width:** the page has half of the screen at first, down to a window of 1216 px. Below that the terminal keeps 320 px (20rem) and the page gets the rest. Its divider changes the width, which is kept apart from that of a page beside the coordinator. Below 928 px, or less with a narrower left rail, a click shows the page over all terminals too, because there is no room for both. After the fold the person is at the terminal that was in use. This works down to 768 px, where the phone's form starts. A page over all terminals has no divider.
- **On its own:** the page of `tenant.hc-terminal` and the page for recordings open at their own addresses, because they hold a terminal themselves, and two views of one terminal would take its keys and its size from each other. On a phone each page opens at its own address, also from an address with `~half` or `~full`. It is the same when there is no list of terminals.
- **Links in it:** as in the page beside the coordinator, but each page that opens here stays in the panel. A step that a page makes by itself, such as the one to a terminal that `tenant.hc-start` started, leaves the window. A page makes it only while it shows and is what the person used last. Else the person stays where they are: the start page names the new terminal, and a page that gives work to an agent has the link to its chat.
- **The title bar:** Commandr opens Coding. The six links in the next section open their pages beside the coordinator. In a space without a coordinator, a link to one of those pages keeps it where it is, with its text, if it is already open.

## The page beside the coordinator

The title bar opens Artifactr, Walkr, Configuratr, Travelr, Memory and Docsite-Internal here. To open Commandr in the window, choose it in the right rail. `beside.ts` lists the seven apps. An address with any other app in this place opens the window without it.

- **Where it shows:** in a tab with a live terminal of the role `coordinator`. In another tab it is away. The page stays mounted and in the address, and it comes back with the coordinator, with what was typed in it. So it also stays through a handoff in the tab.
- **Which terminal:** a link of the title bar names none. In a tab with a coordinator the window stays at the terminal in use. Else it goes to the active coordinator of the space, by the rule of the team. From another page, the space is that of the terminal used last.
- **On its own:** when the space has no coordinator, when the list of terminals is not there, and on a small screen, such a link opens the page at its own address, but not a page of the right rail that is open already. It never goes to another space.
- **When the window becomes narrow:** the page is hidden and stays mounted, so its text is there when the window is wide again. It is the same while the link to hc is lost. A sheet that the page opened stays in view. A window that starts narrow has no page beside the terminals.
- **When the last terminal ends:** the page stays mounted beside the ended terminals, with a notice, and shows by its usual rule: in a tab with a coordinator. No terminal has the keyboard, and a press on an ended one does not give it. A new list replaces the ended terminals.
- **What takes it away:** its close button, Back, and a link to the window without it. The page stays mounted as in the section above, so its text is there when it opens again. A second press on the same link of the title bar makes no second step for Back. Each step in the window keeps the page: another terminal, tab or space, and the address that follows the terminal. The way to the team and back does not keep it.
- **Links in it:** one to one of the seven pages stays in the panel, so a link to a chat opens Commandr there. One to a live terminal goes to that terminal. Each other link works as anywhere.
- **Width:** half at first, and its divider changes it ("The widths"). The terminals and the panel both keep 20rem while there is room for both; without it, the panel keeps them.
- **A page that throws** leaves a line in its place. The terminals, the head and the close button stay, and another address of the page draws it again.

Measured in Chrome with the panel at half, a text size of 16 px, and one terminal in the tab:

| Window | Left rail | Right rail | Terminal | Panel |
| --- | --- | --- | --- | --- |
| 1440 px | shown | open | 446 px, 54 columns | 446 px |
| 1440 px | shown | folded | 556 px, 68 columns | 556 px |
| 1024 px | shown | folded | 348 px, 42 columns | 348 px |
| 1024 px | hidden | open | 382 px, 46 columns | 382 px |
| 800 px | shown | folded | 152 px, 18 columns | 320 px |
| 800 px | hidden | folded | 380 px, 46 columns | 380 px |

At 800 px, hide the left rail (`Ctrl+Shift+B`): 18 columns are too few for most programs, and a Herdr window that shows the same terminal gets them too.

### An artifact beside the coordinator

Shift and a click on a stored page of `tenant.artifacts` shows two parts: the coordinator on the left, and the page on the right with the place of all other views. `tenant.artifacts` draws the right part with its component `split-page`: a line with the title, "Back to the list", "Open in a new tab" and "Close", and below it the page in its frame.

- **Which coordinator:** the terminal in use when it is one, else the active coordinator of its tab, else that of its space. A shared link names its terminal. When that one is not live, the same rule finds another one.
- **On its own:** without a coordinator, on a small screen, and while the list of terminals is not there, the link opens the page at its own address.
- **The other views of the tab** are only hidden, on this page alone. They stay mounted with what was typed in them, and nothing is written to the shared layout. The view that was made large and the front of each stack come back too.
- **"Close"** shows the tab as it was, without a page beside it. "Back to the list" shows the tab with the list of the stored pages beside it. Back goes one step back.
- **Another terminal:** a move to one in a tab with a coordinator shows that one in the left part. In a tab without a coordinator the artifact is hidden, as each page beside.
- **Keyboard:** to open an artifact chooses no terminal. When the coordinator was not in use before, no terminal has the keyboard until the person chooses one. It is the same when "Close" shows another terminal than the one in the left part. A frame that takes the focus by itself loses it, as in each page beside ("Which terminal has the keyboard").
- **Swap and zoom** do nothing while an artifact is open, and a notice says so.
- **Width:** two thirds for the artifact at first. It has a width of its own, with the same divider.

## The team

The second page: all agents of one space at one time, in a tab for each role. The button at "Team" in the right rail opens it at the tab of the terminal in use, "Window" goes back, and `Alt+Shift+T` does both. Its address names the space and the tab: `/-/<space>/workers?app=tenant.hc-window.team`, with `coordinator`, `scouts`, `workers`, `reviewers` or `other` at the end. The menu in the head chooses another space.

| Tab | The label `skill.role` |
| --- | --- |
| Coordinator | `coordinator`, `retired-coordinator` |
| Scouts and researchers | `scout`, `researcher` |
| Workers | `worker` |
| Reviewers | `reviewer` |
| Other | another one or none, also a shell; the tab shows only while it has a terminal |

Each tab has the number of its live terminals and the mark of the most urgent state among them. "2 need you" goes to the next one, also in another tab. Only the tab that shows holds attached terminals.

- **Coordinator:** below each other in the order of their starts, so the new one of a handoff is below the old one. The active one is open and has the most room. It is the newest one with the role that runs an agent, as in Herdr. The others are one line each, and a press opens them. A coordinator that the person types in stays open when a new one starts, until it ends or the person folds it. The last three that ended show as long as hc lists them, with the labels that they have now; hc has no screen of them any more.
- **Who followed whom:** hc names the terminal that started another one. While both coordinators are listed here, the lines say "Started by". They say "Took over from" and "Handed over to" only when the older one has the role `retired-coordinator`, which the handoff of the herdr skill sets.
- **Handoff:** the button at the active coordinator opens the page of the space in `tenant.hc-roles`. That page shows a preview, and its start puts the command into the input line of the coordinator. The person comes back and presses Enter there. The helper behind that page decides whether a handoff is due: below its limit of tokens it sends the models of the roles instead. Without that plugin there is no button.
- **The other tabs:** all agents are tiled and visible. The number of columns is that of the smallest square that holds them: 1 for one agent, 2 for up to four, 3 for up to nine. A cell of a terminal is twice as high as wide and the page is wider than high, so equal numbers of columns and rows leave each terminal the best of both. The tiles of the last row share its width. The order is that of the starts, so the others keep their order when an agent comes or goes. One press makes a tile large, and one makes it small again.
- **Phone:** the same tabs, each a list with one open agent.
- A terminal that "Split" starts here has no role. It shows under "Other", and the page stays where it is.

**Keyboard:** the rules below count here too, and they are stricter, because the tiles move by themselves. No terminal has the keyboard until the person chooses one with a press, `Tab`, `Alt+Down`, a dropped file or "2 need you". It stays with that terminal when tiles move. No terminal has it after a change of the tab or the space, when the terminal ends or gets another role, or when a plugin changes. A press on a tile, a tab or a button that came or moved by itself less than half a second before reaches nothing, and then no terminal has the keyboard: the press was meant for what was there before. The page looks at where these parts are, so the reason does not matter: an agent that starts or ends, another active coordinator, "2 need you" that comes before the tabs, or a change of a plugin, which also makes a large tile small. A file or text that is dropped there in that time goes nowhere too, and the browser does not open it. What the person moves (a tab, a fold, a large tile, the scroll) stops no press. "Window" goes to the terminal used last. When that one ended, the window says so, and no terminal has the keyboard.

**Size:** a tile attaches as each view does (`tenant.hc-terminal`, "Size").

- While the person uses this page, each terminal that it shows gets the size of its tile, so its program uses the tile. The window gives it the size of the view again.
- A Herdr window or another page takes the size of a terminal when the person uses it there. The tile then draws the terminal scaled down. A page in the background takes nothing.
- Limit: a look at the team changes the size of the terminals that a Herdr window shows at the same time. The Herdr window takes its size back with the next key or the next focus there.

## The menus

| Where | Entries |
| --- | --- |
| The arrow at the tab of a view | Mark as seen (for an agent that is done), Split right, Split down, Move, rename or pin, Files of its folder, To-do list of its folder, Notes, Close the terminal |
| A right click in a terminal | Copy (with a selection) and Paste, then the entries of its view |
| A right click or a long press on a tab, or `Shift+F10` on it | Rename the tab, New tab in the space, Close the tab |
| "+" beside "Spaces" or a machine in the left rail | Terminal, Space with an agent…: a new space on that machine |
| "+" after the tabs | the form for a new tab in the space, at once |
| A double click on a tab | the form for the name of the tab, at once |
| The ⋯ in the head, or `Alt+Shift+M` | both, for the terminal in use and its tab; on a phone the only one |

Three entries go to another page: "Files of its folder" to the terminal in `tenant.hc-files`, "To-do list of its folder" to the list of `tenant.todos` for the folder in which the terminal is now, and "Notes" to the project note of `tenant.notes` for that folder. Each shows only while its plugin is installed, and only for a terminal of this machine, because these pages know no other folders. The to-do list and Notes have no entry while the path of the folder has a `.` or `..` in it (hc names the folder of a new terminal as the start gave it, for a moment) and when the folder is deleted. Back leads to the terminal that was in use. For its chat there is the switch at the view.

Every other entry belongs to `tenant.hc-start`: its form, its sheet and its questions open over this page, with the terminal, the tab, the space and the side filled in. "Mark as seen" is one press without a question. Without that plugin the menus have only those links, and a tab has none; there is no "+", and a double click does nothing. While the link is lost, no entry can be chosen but Copy and Paste.

- The keys that split start a shell at once, without the form (see "Keys").
- A split puts the new terminal beside the view of the menu, and Herdr shows it there too. The "split" command of the pane layout is another thing: it starts nothing, and arranges the views that are there.
- The new terminal comes a moment after its start. It gets the keyboard then, unless the person pressed a key before.
- A terminal in no space has no split, and "In no space" is no tab.
- From the choice of an entry until its dialog closed, no key and no focus goes to a terminal. A key that is pressed before the dialog shows goes nowhere. "Mark as seen" shows no dialog and holds nothing back.
- When the dialog cannot show, the terminal in use has the keyboard again. A press in a view also ends the wait.
- Pi Roam draws the page anew when any plugin is changed, installed or switched off, and an open dialog goes with it. No terminal has the keyboard then, so the rest of a typed name and its Enter go nowhere until the person chooses a terminal. It is the same when `tenant.hc-start` goes away, or when a plugin changes the shared sheets.

## Keys

| Keys | What they do |
| --- | --- |
| `Alt+Down`, `Alt+Up` | next, previous agent |
| `Alt+Shift+Down` | next agent that needs you |
| `Ctrl+1` to `Ctrl+9`, also with `Shift` | tab of the space by its number |
| `Alt+]`, `Alt+[` | next, previous tab |
| `Alt+1` to `Alt+9` | space by its number |
| `Ctrl+Shift+D`, `Ctrl+B` `V` | split right: a shell beside the terminal with the keyboard |
| `Ctrl+Shift+E`, `Ctrl+Alt+Shift+D`, `Ctrl+B` `-` | split down |
| `Ctrl+Shift+W`, `Ctrl+Shift+X`, `Ctrl+B` `X` | close the terminal with the keyboard |
| `Alt+H`, `J`, `K`, `L`; `Alt+Left`, `Alt+Right`; `Ctrl+Alt+Shift` with an arrow | go to the terminal on the left, below, above, on the right |
| `Alt+Shift+H`, `J`, `K`, `L` | swap the terminal with the one on the left, below, above, on the right |
| `Ctrl+Shift+Z`, `Ctrl+Shift+Enter` | make the terminal large in its tab, and show all again |
| `Ctrl+Shift+T`, `Ctrl+B` `C` | a new tab with a shell |
| `Ctrl+B` `Ctrl+B` | a `Ctrl+B` for the program |
| `Ctrl+Shift+M` | terminal or chat |
| `Ctrl+Shift+B` | rail |
| `Alt+Shift+F` | fold the page that is open beside or over the terminals, or the chat in Coding |
| `Alt+Shift+M` | the menu of the terminal in use and its tab |
| `Alt+Shift+T` | from the window to the team, and back |

In the team, a tab is one of its tabs and the next agent is that of the tab. The rail and its key are only in the window.

They are commands of Pi Roam. Change them with "Hotkeys" at the bottom of the right rail ("Hotkeys" above), or in Pi Roam's own keys editor. On a Mac `Ctrl` is `Cmd`. They work while a terminal has the keyboard, so a program in the terminal does not get them. The commands of Pi Roam's pane layout (split, zoom, move, close) work on the views too.

### Split and close

These are the keys of Herdr. `tenant.hc-start` does the work: this plugin only asks its component `dialog`.

**Split** starts a shell on the machine of the terminal with the keyboard, in the folder where that terminal is at this moment. No form shows. A terminal in no space has no split.

What the person types from the key to the new terminal belongs to this one start:

- Text waits, and the new terminal gets all of it in order. Text is each character, also one with AltGr (Option on a Mac) that is no command, `Enter` and `Backspace`. A held character repeats.
- A key that is still held counts as text only with the same modifiers as at its press: Shift+Enter does not go on as Enter.
- Everything else ends the wait: a paste or a drop, which goes nowhere itself, a command, a second split, a key with Ctrl, Alt or Cmd, a press, a way to another terminal, a composition of an input method, a window that loses the focus, a refusal of hc, a terminal that ends or loses its link before it takes keys, or 10 seconds from the key to a terminal that takes keys.
- Then the whole text is dropped, never only a part of it, and a notice says so. The new terminal shows when it comes, but it does not take the keyboard. A second split starts nothing. A start that was not sent to the server yet is not sent any more.

**New tab** (`Ctrl+Shift+T`, or `Ctrl+B` `C`) does the same in a tab of its own: a shell in the folder where the terminal with the keyboard is at this moment, without a form. The tab comes just after the tab of that terminal and has no name, so it shows its number ("What it shows"). When that terminal ends or goes to another tab before the start, nothing starts. All rules for the typed text above count here too.

**Close** ends a plain shell at once. A terminal with an agent, a running program or a helper gets the same question as in the menu. The server of `tenant.hc-start` decides this at the moment of the close from what hc says then, and it asks when hc does not say enough (its README, "For other pages"). The menu always asks. A held key closes one terminal, and the next keys reach none, also while the page still shows the closed one.

- When a split, a new tab or a close can do nothing, a notice says why, and no terminal has the keyboard until the person chooses one. This is so with an old list, without `tenant.hc-start`, and for a split or a new tab in no space.
- The program and the browser do not get these keys, also when they can do nothing now. During a composition this counts only for a key with Ctrl, Alt or Cmd: a plain character that a person bound stays text.
- On a Mac, Cmd takes the place of Ctrl in `Ctrl+Shift+…` and `Ctrl+Alt+Shift+D`. `Ctrl+B` stays `Ctrl+B`.
- **`Ctrl+B`** waits for the next key, without a time limit, and a hint shows. It waits for the one terminal that has the keyboard: `Escape`, a press, another window, and each move of the keyboard end the wait. When the next key completes nothing, the program gets both keys.
- `Ctrl+B` waits only while a two-step key of this plugin starts with it. A person who wants it for the program takes these keys away in the keys editor. A two-step key of their own must start with Ctrl and a key: a first step without Ctrl goes to the program.

### Move, swap and zoom

These are the keys of Herdr too, with its rules. They act on the terminal with the keyboard. The program gets none of them, also when nothing can move. On a phone they do nothing.

- **Move** goes to the nearest view in that direction. When two are equally near, it takes the one that was used last. The keyboard is there at once, so the next key goes to the new terminal. At the edge nothing happens. A held key goes on. `Alt+Up` and `Alt+Down` are the previous and the next agent, as in Herdr.
- **A terminal that takes no keys yet** can have the keyboard: a tile that was not drawn while another one was large, or a view in another tab. While it attaches for the first time in its view, the text waits for it by the rules of the split key above: it comes whole and in order, or not at all with a notice, and no terminal has the keyboard then. A paste before any text ends this wait too, and so does a file: on this terminal it goes nowhere, on another one it is taken. A chat that turns into a terminal counts as a new view. Another move before any text is no loss.
- **A terminal that attached before and lost its link** gets nothing later. With the first key, paste or file that goes nowhere, or when the link is lost within 8.5 seconds after typing, no terminal has the keyboard any more, also when the link is back, and the terminal says that the text may not have arrived (the README of `tenant.hc-terminal`, "A lost link"). Choose a terminal to go on: with a press, a move, `Tab`, or a file dropped on it when it takes input. `Ctrl+B` is such a key too. A loss without any input in that time changes nothing. It is the same when the terminal connects anew after the page was hidden, and after a move into a terminal without its link.
- **A held key** does only what its first press did. When `Shift`, `Alt` or `Ctrl` comes or goes while it is held, its repeats do nothing: a swap does not go on as a move, a move types no letter, and a letter for the program does not become a move. A tap of another key meanwhile changes nothing. This counts for every key and in every field of the page, and also while a terminal is waited for.
- **Swap** changes the places of two views in the shared layout, so Herdr and each other screen show it. The sizes stay with the places, and the keyboard stays with its terminal. Which view was used last does not count. A held key swaps one time. While one view is large, nothing is swapped and a notice says so. It is the same when one of the two terminals has ended, or has two panes in the tab: the page shows only the first of them. One thing is not as in Herdr: a stack goes on to show the same place, where Herdr shows its first view.
- **Zoom** makes the view fill its tab. The shared layout does not have it: each page and each Herdr window has its own, for each tab. While a view is large, a move makes the neighbour large, a split and the close of the large view show all again, and another tab changes nothing. A tab with one view has no zoom.
- **In the team**, a move goes between the tiles, or between the open coordinators. The zoom makes a tile large and small. The coordinators have no zoom, and the team has no swap, because its order is that of the starts: a notice says so. A new tab shows under "Other", and the page stays where it is.

**In a chat**, a move gives the focus to the message field when the field takes text. Without one (an agent that takes no text here, or that asks a question) the view has the focus, and typed text goes nowhere. When the chat is still being read, the field gets the focus as soon as it comes, unless a key or a press came before. Then the view has the focus until the person goes to the field.

- The key of the move types nothing in the field, and no text for a terminal goes there.
- From the field, all keys of this page work as from a terminal, also `Alt+Left` and `Alt+Right`. So these keys do not edit the message: on a Mac, `Option+Left` and `Option+Right` move to the other view and not by a word, and `Ctrl+Shift+Z` (`Cmd+Shift+Z`) makes the view large and does not redo.
- Every other key belongs to the field: `Enter` sends the message, and the arrows alone move the cursor.

A browser keeps some keys. Measured with real key presses in Chrome on Linux:

| Keys | In a browser tab | In an app window (`--app`) |
| --- | --- | --- |
| `Ctrl+Shift+D`, `Ctrl+Shift+E`, `Ctrl+Alt+Shift+D` | reach the page | reach the page |
| `Ctrl+Shift+X` | reaches the page | reaches the page |
| `Ctrl+B` and its second key | reach the page | reach the page |
| `Ctrl+Shift+W` | **closes the browser window with all its tabs** | reaches the page |
| `Alt+H`, `J`, `K`, `L`, also with `Shift` | reach the page | reach the page |
| `Alt+Left`, `Alt+Right`: the browser does not go back or forward | reach the page | reach the page |
| `Ctrl+Alt+Shift` with an arrow | reach the page | reach the page |
| `Ctrl+Shift+Z`, `Ctrl+Shift+Enter` | reach the page | reach the page |
| `Ctrl+Shift+T` | **opens the last closed tab of the browser** | reaches the page |

In a tab use `Ctrl+Shift+X` or `Ctrl+B` `X` to close a terminal, and `Ctrl+B` `C` for a new tab. A window manager can take `Ctrl+Alt+Shift` with an arrow before the browser gets it.

### Which terminal has the keyboard

The keyboard goes to another terminal only when the person moves it: with a press, `Tab`, a key above, a file dropped on a terminal, Back or a link. A file on a terminal that takes no input goes nowhere, and then no terminal has the keyboard. A dropped text moves nothing. When the terminal in use ends, or its machine goes away, the page shows another one, but no terminal has the keyboard. A note says so, and typed text goes nowhere until the person chooses a terminal. A machine that is back within 10 seconds shows its terminal again, also without the keyboard, unless the person chose another one in the meantime. A change of a plugin does not end this. A return from another page gives the keyboard back, except when a change of a plugin took a dialog away.

- A terminal that the address names but that comes late, for example after Back, shows when it comes. It gets the keyboard only when no terminal has it then, no key was pressed while none had it, and no plugin changed while none had it. A press or a typed key in the terminal that has the keyboard ends the wait: the page stays there.
- After the terminal in use ended, `Tab` does nothing until no key was pressed for one second, and a held `Tab` does nothing. Such a `Tab` was meant for the shell that is gone. After the use of the panel beside the terminals, `Tab` moves at once.
- **What is outside of the terminals** can go while it has the focus: the row of an agent that ended, a tab, a button that folds or closes its own part, a block of another plugin. A terminal takes the focus back by itself only when it had the focus last. Else the next key goes nowhere, and no terminal has the keyboard until the person chooses one. `Tab` goes on from the place of the part that went. This counts for both rails, the head, a drawer, the title bar and a change of a plugin.
- **After a menu or a dialog** the person types on in the terminal when it was opened from there or with a press. Whoever went to its button with the keys is back at the button. A button that only the dialog itself gave the focus to does not count. It is the same for the close of a view or of the page beside the coordinator: after a press the terminal has the keyboard, and with the keys the focus goes to the tab of the space. There the `Enter` that is still held does nothing, and a new one gives the terminal of the tab the keyboard.
- **A press on the tab that shows already,** also with `Enter`, gives the keyboard to its terminal, as a press on another tab does. It opens no closed view.
- **A dialog, a menu or a field that goes by itself,** for example when its machine goes or an answer comes while the person types on: the next keys go nowhere, with the note, until a press in a terminal or until no key was pressed for one second. Then the keyboard is where it was before the dialog. A press elsewhere ends that second too, but then no terminal has the keyboard until the person chooses one. The person closed it when it goes within one second after `Escape`, `Enter`, `Space`, a command, a press or the end of a press. When a change of a plugin takes it, the page is drawn anew, and no terminal has the keyboard until the person chooses one, also after that second. This counts too for the message field of a chat, when its plugin goes and a terminal takes its place.
- **The page beside the coordinator** takes no keyboard by itself. While the last thing that the person used is in the panel, no terminal gets the focus by itself. This counts for a press, `Tab`, a field, a frame, and a sheet or menu that the page opened. A press on the divider or on a scroll bar leaves the focus where it was, and with it the keyboard.
- **A frame in the panel,** such as a stored page with its scripts, keeps the focus only after a press in it or `Tab`. When a script takes the focus, the frame loses it at once, also while the panel is hidden. The next key goes to the terminal that had the keyboard. When the person was typing in the panel, it goes nowhere. Two limits, because the page cannot see a press inside a frame and takes a pointer over the frame for one: a script can take the focus while the pointer is over its frame, and on a touch screen a tap in a frame can give it no focus. Open the page on its own to type in it there.
- What had the focus in the panel can go: a field that the page draws anew, a button, a frame, the page itself. Then the next key goes nowhere, and no terminal has the keyboard until the person chooses one. It is the same when the person types after a press on a text of the panel, when the window becomes narrow, and after a change of a plugin.
- A press or a `Tab` that leaves the panel ends this, and so do each move to a terminal and a file dropped on one: the text typed next goes to that terminal. Until then the keys that act on the terminal with the keyboard (split, close, new tab, move, swap, zoom, chat, menu) do nothing.
- The terminal in use always shows. When it is behind another one of its stack, the page brings it to the front, and when another screen closes its view, that view stays here until the person goes to another terminal. When the person closes the last view of a tab, no terminal has the keyboard.

## What the page keeps

For each person and device, in the slots of Pi Roam: which terminals show as a chat; the terminals used last, and with them the view in front of each stack; the view made large in each tab; the spaces whose terminals show in the left rail, the folded machines and the switches; the width of the page and of the artifact beside the coordinator; whether each rail shows; the folded sections of the right rail.

## The shared layout

The order of spaces, the splits, their sizes, the stacks and the closed views are in the document `herdr-app` of the core of each machine, which a Herdr window reads and writes too. So a reload, a second screen and the Herdr window show the same.

- **What writes:** a move of a space in the left rail, and a drag, a swap, a resize, a stack, a split, a close or an opening of a view by the person. A move of a space sends "this space before that space" (or at the end), so a space that came or moved at the same time stays. A space that only labels name so far gets its panes when a move names it or moves another space past it (including to the end), unless its document is unknown, its terminal floats, or a Herdr window took its panes out (then the move is refused with a notice rather than jumping back). To open the page, to go to a terminal that is not closed, and the zoom write nothing. A small screen shows one view at a time and writes no tab layout.
- **Two writers:** each change is made on the newest document and is written only over the version that it was made from. When another writer was faster, the plugin makes the change again on the new document, up to 5 times. Members that the plugin does not know stay. A row, column or stack that is left with one part or none gives way as in Herdr, but it stays when it has a `floating` list or a member that Herdr does not know: Herdr has no rule that keeps them.
- **A change that was not made** (no link to hc, a view that is gone, a refusal) shows as a notice, and the page then shows the layout of hc. When the link ends during the write, the notice says that the change may not be saved: nobody knows. While the link is lost, no change goes out.
- **What it never writes:** a document whose `spaces` is no list, or a tab with a part of an unknown type, as a newer Herdr can write it. A change of the person then shows the reason. With one unknown part anywhere, the server places and removes nothing in the whole document. A terminal that a `floating` list names gets no pane beside it. The page shows such terminals by their labels. No document at all is a new layout. As Herdr, the plugin writes nothing on a machine that hc calls temporary.
- **A closed view** keeps its place. The member `roam.closed` of the tab names its terminal. Herdr keeps that member and does not read it: its window goes on to show the pane. The rail opens the view again.
- **A split** gives the split view and the new one equal parts of the room that the split one had, and each other view keeps its size. In a row or column of the same direction the new pane takes half of the share, as in Herdr. The room of a closed or ended view goes to the view before it, so beside such a view the two get a row or column of their own in the old place. They get one too when the split view has a size in pixels. A view with tabs is split as a whole: its tabs stay together, and the same one stays in front. A drag beside a view follows the same rule. A split that a Herdr window writes does not, beside a closed view, which Herdr shows, or in a view with tabs, where Herdr puts the new one into the tab that it splits.
- **A new terminal** with the label `herdr.space` gets a pane in the tab that its labels name, with the ids of a Herdr window and by its rules, except that it is split off as "A split" above says, and that a view that does not show is split only when a label names it or the tab has no other one. hc does not tell whether a window runs. So the server of this plugin waits 5 seconds: a running window places a new terminal within a second or two, and then nothing is left to do. If both write at the same moment, one write loses its version and sees the pane of the other one. The plugin tells hc to keep the terminal, as Herdr does, so after a crash it comes back as a shell. It does this without an open page, for each connected machine. A change of the person places only the terminals that it names, and at once.
- **A terminal that Herdr closes** gets no pane again while the window ends it. A window takes all panes of a closed tab or space out at once and then ends one terminal after the other, which can take much longer than 5 seconds. So for 10 minutes the server places no terminal whose pane it saw leave the document. When it sees other labels on the terminal, as after most moves of `tenant.hc-start`, it places the terminal without that wait. A move back to the labels that the terminal had before looks like a close, so the pane comes after the 10 minutes. A program that still runs 10 minutes after the close of its tab gets a pane again. The server forgets all this when the plugin starts anew. Until such a terminal ends, the page still shows it where its labels put it.
- **An ended terminal** loses its pane in the same way, by Herdr's rule: only when its program ended or was killed, or when hc has no record of it. The pane stays while a new terminal waits its 5 seconds for a pane in the same space or tab, so both keep their names when an agent is replaced. When hc gives no answer about that new terminal, the pane stays too, and the next round asks again; when hc says that the new one ended or refuses to keep it, the pane goes. A pane with a `floating` list or a member that Herdr does not know stays, and so does a tab with something floating in it, also without a tiled pane. The other members of a tab or space go with it, as in Herdr.

## Where the layout comes from

The labels of the terminals are only half of it. Herdr keeps the spaces, tabs and splits in the document `herdr-app` of each machine's core (`doc.get`), with order, names and nested splits. The labels (`herdr.space`, `herdr.tab`, `herdr.split`) only place a terminal that no document names. So `layout.ts` takes the document first, and then the labels with Herdr's own rules. Each live terminal is in exactly one tab, also when a document or a label is missing, doubled or odd: the first place counts.

## How pages of other plugins show here

A plugin cannot import a view of another one. The page takes the other plugin's app from Pi Roam's registry `Apps` and draws its component with a route of its own. This is what Pi Roam does with an app, so the views share the connection, the sign-in and the commands. A frame would start the whole page once for each view, and would keep the keys of this page out. The splits are Pi Roam's `PaneLayout`.

The page beside the coordinator is drawn in the same way, with `useHostedRoute` over its piece of the window's address and marked as hosted (`InHostedView`). Its box has a height, scrolls by itself and is a container for queries of its width (`container-type: inline-size`): the page must fit from 320 px of that box.

These things follow, and a change of those plugins can break them:

- `pane-view.module.css` hides what the line of the view or the rail has already: in a chat the inbox (`data-hc-inbox`), the link to the list of all chats and the button to the terminal (`data-hc-terminal-link=""`), from 48rem of the browser window also its head (`data-hc-thread-head`, with `--head-size` set to 0), and in a terminal its head (`data-hc-terminal-head`) and the padding around it. The strip about a link in a terminal has a value in `data-hc-terminal-link`, and stays.
- `pane-view.tsx` knows the address `~list` of the chat page: it names the list of all chats, and no terminal. The page beside the coordinator can show this list.
- `desk.module.css` and `desk.tsx` use the marks of Pi Roam's pane layout (`data-pane-solo`, `data-pane-tab`, `data-pane-group-menu`). In a line with one view the title gets all the room that the buttons leave. The ⋯ of that line is hidden, because it has only the "Close" that the tab has too. A stack keeps it.
- `keyboard.ts` knows the message field of a chat (`data-hc-message`), the field of a terminal page (`data-hc-terminal`) and when it takes keys (`data-hc-terminal-state`: `live`, or for the first time soon with `connecting`), and its event `hc-terminal-cut-off`, when input may be missing. Alone on its page, a terminal takes the focus when it starts, types a key that is pressed while nothing has the focus, and keeps the keys of commands. Inside an element with `data-hc-pane` it does none of this, because with several terminals a key could reach the wrong agent. `keyboard.ts` gives the keyboard to the pane that the person chose, and to no other. The element around a view can take the focus, so a press beside the terminal leaves the focus there, and `keyboard.ts` brings the next key back to the terminal. For that it listens on the window, before the terminals.
- `pane-menu.tsx` takes the event `hc-terminal-menu` of a terminal page, with the point, `copy` and `paste` (`terminal-menu.tsx` there): change both together.
- `beside.ts` names the seven pages by the ids of their apps, and the pages that open only on their own by the ends of their ids.
- `desk.tsx` and `desk.module.css` hide the covered views at half: Pi Roam's pane layout hides only what is behind a zoomed view. They use its marks `data-share` and `data-direction`.
- `worker-route.ts` of `tenant.owner-tasks` reads the segments `~beside`, `~half` and `~artifact`: change them together.
- The panel has the attribute `data-hc-beside`, and `data-hc-beside-used` while it shows and what the person used last is in it: not in a terminal, in the left rail or in a dialog of the window. A page that does something by itself (a step after an answer, a key without a field) must look at the second one: `isInUse` in `hold.ts` of `tenant.hc-start` and of each other plugin with such a page. A folded page stays mounted, so "mounted" does not say that it shows.
- The page slot `beside-shown` (`hold.ts`) has the id of the app whose page shows in the panel, or `null`. The plugins of the seven pages read it to mark their link in the title bar as the current page. The address alone does not tell it: it keeps the page while the panel is away.
- The named context `head-place` (`head-place.ts`) gives the page in the panel an element in the head of the panel, for a button of its own. The pages of servr put "Open in the browser" there (`pop-out.tsx` of `tenant.servr` and the others): change the name and the shape together, no test compares them.
- The window reports a terminal error as `failed` in `window` (version 3) and `followed` (version 2). It still counts as a request for help in the window. Replace plugins that read the list of spaces with copies from the same build.
- The page slot `pages-in-rail` (`hold.ts`) is read by `tenant.bar`.
- The page slot `page-counts` (`hold.ts`, `{ initial: {} }`) holds `{ count, label }` entries keyed by page app id (`data-hc-page`). Other plugins declare the same slot under `tenant.hc-window` and update only their own key with a functional updater.
- `pages.ts` knows the `~folder/<path>`, `~remote/<machine>[/<path>]` and `~choose` routes of `tenant.notes` (and `~folder/<path>` of `tenant.todos`) for the right-rail Notes link, space switching beside the terminals, and the terminal menu.
- `stored-page.ts` is a copy of the contract of the component `split-page` of `tenant.artifacts`: change both together. `beside.ts` knows the address of a stored page there (`~page/<slug>`), and `hold.ts` of that plugin knows `~artifact/<slug>` here.
- `start-dialog.ts` is a copy of the contract of the component `dialog` of `tenant.hc-start`, and of its page slot `last-choice` with the word for a new space: change both together.

## Limits

- A view attaches to its terminal with the size of the view. While Herdr shows the same terminal, the rules of `tenant.hc-terminal` say whose size counts ("Size").
- This plugin marks an agent as seen only by "Mark as seen". With the plugin `tenant.hc-agents`, a look at a done agent here marks it too.
- In the team, a tile does not show the address of its terminal.
- The view of a terminal in no space cannot be closed or arranged: no document names it.
- A view cannot be dragged to another tab. "Move, rename or pin" moves its terminal.
- After a resize, split or move, sizes can jump a little when hc answers: in a row inside a row, in a column inside a column, and with closed views. The page and hc share out the room there by different steps. The sizes of hc count.
- The layout of a machine that is not reachable does not show until it is back. After a lost link, the page changes when the layout of each connected machine was read again, or after 10 seconds: a machine that did not answer by then shows by the labels of its terminals until its layout comes. A machine that comes back later shows when its layout was read, by the same rule, and this computer does not wait for it.

## The core

The page finds the local core as hc does: `HC_SOCKET`, else `$XDG_RUNTIME_DIR/herdr-core/<HC_SESSION or default>.sock`, with `/run/user/<uid>` when that variable is not set. Without `XDG_RUNTIME_DIR` and without the folder `/run/user/<uid>`, as on macOS, the socket is `<state>/herdr-core/<session>/<session>.sock`, where `<state>` is `$XDG_STATE_HOME`, else `~/.local/state`. This is hc's own rule. Without `XDG_RUNTIME_DIR`, an hc that started there is found there also after `/run/user/<uid>` appeared, by its `core.lock` in that state folder. When the page says that hc does not run, set `HC_SOCKET` for the Pi's server.

### The start of hc

When no core listens, the page has the button "Start hc". When hc stops while terminals show, they stay in view, and the notice above them has the button. After the press the server runs `hc server start`, and the page connects by itself. `core-start.ts` does this, and nothing else here starts hc.

- **One start for all.** All pages show the same start, and a press during it starts nothing more. When it fails, the page says why, and the button comes back.
- **hc outlives Pi Roam.** hc puts its core and the holder of its terminals into systemd units of their own, on macOS into a job of `launchd`. A stop, an update or a restart of Pi Roam ends no terminal. Where hc gets none, for example on a Linux without a systemd user manager, it only has a session of its own: there, a service manager that ends all processes of Pi Roam's service ends hc too.
- **What hc gets.** Only the variables of a login and those of hc (`PASSED` in `core-start.ts`): no key, and nothing of Pi Roam. So a `pi-roam` in a terminal of hc means the usual Pis, also when a page of the core edition opened that terminal.
- **Without the program.** The server looks for `hc` on its `PATH`, which has `~/.local/bin` at its end. When it finds none, the page shows the command that installs it from a build of Pi Roam Core on that computer, else the address of the page that says how to install it. It looks again at least every 10 seconds.

When hc runs and has no terminal, the page has the buttons "Terminal" and, when Pi is installed, "Pi". When the last terminal ended beside an open page, the notice there has them. `tenant.hc-start` draws them and starts what they say in the home folder.

**In the core edition** the page does the first of each without a press (`first-look.core.ts`):

- An owner who opens the window starts hc, once in a run of the server. When the server saw hc running before, somebody stopped it: then only the button starts it. A page that saw hc run never starts it by itself. A reload of this plugin counts as a new run.
- When hc never had a terminal, a shell opens. hc never had one when it lists none, also no ended one, and its shared layout was never written. Two Pis that open for the first time at the same moment, or a restart of Pi Roam in that second, can give one shell more.

## Develop

`docs/branches.md`, "Local plugins", has the commands to check and to install it. `npm test` runs the server tests against `test/stand-in-core.ts` (who may read the window and the Git facts, that opening a page only reads, odd layouts, two writers at the same time, unknown members), and with real config files (what a save of the pages keeps in the file, and who may save), tests of the writer of the layout with a core in memory (the place of a new terminal, a closed tab, a replaced agent, floating blocks, unknown documents), and the page tests with a stand-in for the terminal page (where typed keys go in the window, after a fold of a rail and after a row with the focus went away, and in the team while its tiles move; the keys that split, close, move, swap and open a tab; that a small screen writes no layout; a page from the right rail: no key for a covered terminal, and its text and that of the terminal after a fold; the page beside the coordinator: its fields and buttons, its links, where a link to it leads, a handoff, a window that becomes narrow, and a page that throws; the views that an artifact covers).
