# Work on the plugin

This page says how to test a change of the plugin, and how the plugin works inside.

## Check and test it

1. [Make a local release](../../../docs/check-a-plugin.md#make-a-local-release). Read the warning there first, because the commands write over the release that all your checkouts share.
2. Follow [Check and test](../../../docs/check-a-plugin.md#check-and-test), with `hc-terminal` in place of `hc-agents`.

The check uses a copy of the plugin. The tests use a core of their own (`test/stand-in-core.ts`), never a real one.

`engine/` has copies of files of Pi Roam. Before you change one, read [where the engine comes from](../engine/README.md). It holds the only runtime dependency.

In the core edition, `harnesses.core.ts` takes the place of `harnesses.ts`.

## How it attaches to hc

The server opens two attachments for each terminal, both at the same time (`terminal-link.ts`):

- The viewer types, and has a size. It gets no credit, so `hc` sends it no output.
- The observer reads the output. Only an observer hears of a new size at its place in the output.

The page gets the first line when both answers name the same start of the terminal (`created_ms`). With an `hc` that names none, no terminal opens. The page says so, and asks again after 1 second each time.

An opening counts as lost in these cases:

- At least one answer is missing 10 seconds after `hc` answered `hello`.
- More than 1 MiB waits before both are there. Output counts with its bytes, and each new size with 256.
- `hc` closes one of the two, and the program did not end.
- The page closes.

## Where hc 0.1.24 differs from its documents

- **`size_control`.** The client of Herdr uses it, but this `hc` does not have it.
- **`resumed`.** With no other viewer, the size changes at once, and not only after a use. A viewer that attached so and did nothing loses the size to the next one that attaches so. So a page in use gives its size when it attaches, and again after the first screen. A page that is not in use, or does not know its size, attaches with `resumed` and the size from `terminal.get`.
- **Mode 2048.** `hc` answers the questions of a program, except the report of the size inside the input, which Neovim uses. It leaves this one to the viewer whose size the terminal has. The plugin sends it as `AUTOMATIC_INPUT`.
- **A machine that goes away.** `hc` does not close the stream of its terminal. It writes a notice into the output when it knows of the loss.

## How it knows that input arrived

`hc` confirms no key. But it reads a connection in order, so its answer to a question proves that it has all input from before the question. The server asks every 0.5 seconds, and waits 1 second for the answer.

- The question must not wait for the disk of `hc`. It is `server.status` for a terminal of this machine, and `doc.get` for one of another machine.
- For another machine, the answer counts only when `hc` could send its output all the time. Otherwise, the notice of a lost line can still wait.
- Output counts as a sign of life, so a flood on a slow network is no loss.

One second covers one lost packet in a home or phone network: a round trip of up to 0.25 seconds, and a wait of about 0.5 seconds. Two lost packets for one question count as a lost link. A longer limit would let more old input run after a freeze.

`FRESH_MS` is 8.5 seconds, the longest time in which a dead link takes input unnoticed: 3 on the way to Pi, 1.5 until Pi sees that `hc` is silent, 3 for the news to come back, and 1 as a margin.

After the server dropped typed input, it takes none until the page says that the person chose the terminal. The page itself hears of the loss too late.

## The waiting connection

While its tab is visible, the page of an owner keeps one signed-in connection to Pi without a terminal (`spare.ts`). The next terminal that is not kept takes it, and opens in one trip to Pi instead of three. The page also loads the engine before the first terminal shows.

The server closes it after 2 minutes without use, and the page opens the next one at a press or a key. One sign-in can have 4. Without one, a terminal opens a connection of its own.

## Kept terminals

A terminal that you leave on the same page stays attached (`kept.ts`), up to [a limit](reference.md#limits). One with an upload or a paste under way is not kept. Terminals that show side by side do not count.

- A kept terminal takes no keys, sets no size, and draws nothing. It reads its output on a slow timer. Its selection stays.
- When it shows again, the page reads the waiting output before the first paint. After 50 ms it finishes the current slice and stops. If more waits, the terminal shows as connecting and takes no keys until the rest is read. If the link is no longer fresh then, the terminal connects anew.
- It lets go when its link drops, its program ends, another terminal takes its address, the person signs out or loses the right, the tab hides, or the person leaves the page.

## Output and floods

The page confirms what it has read, and the server gives `hc` exactly this as credit. `hc` sends at most 256 KiB ahead. A page that falls behind gets a fresh paint of the screen.

- **Small output** of up to 4 KiB is read at once when nothing else waits, at most every 12 ms. The rest is read in animation frames. After 8 ms in a frame, the page finishes the current slice and stops.
- **In a flood** that nobody touches, the page draws every 150 ms (`engine/draw-pace.ts`). The server collects output for 10 ms or 16 KiB (`page-socket.ts`).
- **Input goes first,** before a waiting draw and before held output. Keys, scrolls, clicks, and a selection bring back the full speed.
- **While an agent asks a question,** the page draws at full speed. `hc` reports `blocked`, which the server reads every 0.5 seconds.
- **After a flood,** the page draws the rest when all output is read and no byte came for 30 ms.
