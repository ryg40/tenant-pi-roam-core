# The shared layout

This page describes where the spaces, tabs, and splits of the window come from, and what the plugin writes for them. It is for a person who works on the window, or who asks why a view stands where it does.

`hc` holds the terminals, but not their arrangement. The Herdr app keeps that in the document `herdr-app` in the core of each machine. The window reads and writes the same document. It writes nothing else there: no label, and no key. So a reload, a second screen, and the Herdr app show the same spaces.

## Where a terminal stands

`layout.ts` puts each live terminal into exactly one tab:

1. The document comes first. The first place in it counts.
2. A terminal that no document names stands where its labels `herdr.space`, `herdr.tab`, and `herdr.split` put it, by the rules of the Herdr app.
3. Each other terminal stands under **In no space**.

A tab without a name shows "coordinator" while a live coordinator is in it, else its number. Neither word is written.

## What a person writes

A drag, a swap, a new size, a stack, a split, and the closing or opening of a view write the tab. A move of a space writes "this space before that space". To open the page, to go to an open view, and to make a view large write nothing. A phone writes no tab.

- **Two writers.** Each change is made on the newest document, and written only over the version that it was made from. If another writer was faster, the plugin makes the change again, at most 5 times.
- **A change that failed.** A notice says why, and the page shows the layout of `hc`. If the link ended during the write, nobody knows whether the change is saved.
- **A closed view.** It keeps its place. The member `roam.closed` of the tab names its terminal. The Herdr app keeps this member and goes on to show the view.
- **A split.** The view that was split and the new one share its room, and each other view keeps its size. In a stack, the whole stack is split.

A split differs from the Herdr app in two cases. Beside a closed view, the two get a row or column of their own. In a stack, the Herdr app puts the new view inside the tab that it splits.

## What the plugin never writes

- A document whose `spaces` is no list.
- A tab with a part of an unknown type. With one such part anywhere, the server also places and removes no terminal in the whole document.
- A machine that `hc` calls temporary.
- A second place for a terminal that a `floating` list names.

Members that the plugin does not know stay. A row, column, or stack that has only one part left goes away, but not when it has a `floating` list or an unknown member.

## What the server writes by itself

The server does this for each connected machine, also while no page is open.

**A new terminal gets a place.** A Herdr app places a new terminal within 1 or 2 seconds, and `hc` does not say whether one runs. So the server waits 5 seconds, and then places a terminal with the label `herdr.space` itself. It also tells `hc` to keep the terminal, so after a crash it comes back as a shell.

**A terminal that the Herdr app closes gets no new place.** The app takes all views of a closed tab out at once, and then ends the terminals one by one. So the server places no terminal for 10 minutes after its view left the document. New labels end this wait, as after a move.

- A program that still runs after these 10 minutes gets a view again.
- After a move back to its old labels, a terminal also waits 10 minutes.
- A restart of the plugin forgets the wait.

**An ended terminal loses its place.** This happens only when its program ended or was killed, or when `hc` has no record of it. The place stays while a new terminal waits for one in the same space or tab. So both keep their names when an agent is replaced. A view with a `floating` list or an unknown member stays, and so does a tab with something floating in it.
