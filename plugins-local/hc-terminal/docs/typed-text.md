# Show typed text at once

This page shows how you see typed letters and Backspace at once on a slow link, and says when they wait or can show too much. The page draws these letters itself, over the terminal. The program gets the same keys. **Show typed text at once** is on at first in each browser, and works when the average answer takes 20 ms or more. From 150 ms on, letters without an answer have a line under them.

Warning: In rare cases, [letters of a password can show](#when-it-can-show-too-much) on this page. If other people see your screen, turn **Show typed text at once** off.

## Turn it off or on

Choose **Show typed text at once: turn off** or **turn on** in the command menu. This tab changes at once. Each other tab changes after a reload.

## Where it works

- **In an agent:** in the input box with a border, while the agent does not wait for your answer to a question. The page knows Pi and the other agents in `harnesses.ts`.
- **In a shell:** at a prompt that ends with a mark, as the next section says.

## Set up a shell

The shell must print the mark `OSC 133;B` at the end of its prompt. Some prompts and other terminals do so already. A second mark does no harm. Bracketed paste must be on, as it is by default in zsh and in bash from version 5.1.

1. Add the line for your shell, after the line that sets the prompt:

	```sh
	PS1+='\[\e]133;B\a\]'        # bash: ~/.bashrc
	PS1+=$'%{\e]133;B\a%}'       # zsh: ~/.zshrc
	```

2. Start a new shell.

A prompt tool that sets `PS1` again before each prompt drops the line.

## When letters wait for the program

Letters show only after a visible letter of the line came back from the program. A mask such as `*` does not count. After a pause of more than 1 second between two keys, new letters wait for this again. Those that already showed stay.

If letters go away again without a notice, they can still be on their way. To avoid duplicates, wait for the program before you type them again.

These events also start this wait again. The page then asks the server for a **confirmation** that the program had at least 150 ms for all earlier input. The confirmation takes about 0.2 seconds and one trip over the link, and longer while output waits.

| What happened | When letters can show again |
| --- | --- |
| You used Enter, an arrow, Tab, a control key, a paste, or a composition | After the confirmation. In a shell, the page asks for it at the next prompt |
| The size changed, the link is new, or the hidden page shows again | The same, but that prompt must come in live output |
| The state of the agent changed, or a menu opened right below its box of one row that began empty | After the confirmation |
| The oldest key without an answer is 5 seconds old in an agent, or 1 second in a shell. Or you press another key while 64 have no answer | After the confirmation |
| Another viewer gave the terminal its size | When the terminal has the size of this page |

These also wait:

- a Backspace that takes a letter from the row above
- in a shell, letters on the alternate screen and in the last column
- in a shell, all letters while something stands after the cursor, such as a grey suggestion or a prompt at the right edge

In a shell, letters without an answer go away for one trip when you press Enter.

## What Enter hides

When you press Enter in an agent, the page hides a line of one row that began empty and shows in full. This is a guess that the agent takes it. If the agent keeps the line, you see it again within 5 seconds. Until then, do not type it again. Pi keeps it while it installs its tools at the first start.

The page does not hide the line in these cases:

- You pressed Enter together with Shift, Ctrl, Alt, or Cmd.
- A menu is open.
- The answer to a Backspace that emptied the line is still on its way.
- The line starts with `/` or `!`, has an `@`, or ends with `\`.

## When it can show too much

| Case | Which letters can show | For how long |
| --- | --- | --- |
| A shell asks a hidden question without a key press, for example from a trap of zsh, in the middle of a line | Those typed within 1 second of the key before them | At most 1 second from the first key without an answer, or 64 keys. Earlier when the prompt is gone or the line editor stops |
| A raw log prints the mark and the paste mode before a hidden question without text | The same | The same |
| An agent was killed by force, so its box and its cursor stay, and a program asks for a password | The same | At most 5 seconds from the first key without an answer, or 64 keys. Earlier when the box is gone or the state changes |
| An agent takes hidden input itself, and keeps its box | The same | The same as after a killed agent |

The 1 second counts from the last key, not from the last answer.

Two cases can take a late answer for the answer to a new key:

- Two viewers have the same size, and somebody types in the other one.
- A program answers later than 150 ms after it got the input, and ends in the same moment.
