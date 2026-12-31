# Answer in Walkr

This page shows how you answer a session of Walkr in Pi Roam, and what happens to your text when an answer does not arrive.

## See that a session waits

The link **Walkr** in the title bar shows how many sessions wait for you. `?` means that nobody knows the number, because the last read failed or the page has no connection to Pi. No number means that none waits, or that Walkr is not on the computer with the data.

With the plugin `tenant.toasts`, a new session also shows a notice with **Open**, at most three at a time. No notice comes for these:

- a session that waited already at the first full read, or at the first one after a failed or incomplete read
- a session that came back from the archive
- a session that starts to wait while the tab is hidden, or while the list of Walkr is on the screen

## Send an answer

Warning: the first answer to a Compare session is final. In a Feedback session, it is final for that item and round.

Warning: these texts get lost when you leave, reload, or close the page:

- the text in an open Pickr editor. Save it first.
- drafts, requests without an answer, and words in **Not in Walkr**, while the storage of the browser is full or blocked. If Walkr says "Browser storage did not save your draft", stay on the page until it confirms your answer, and copy the words in **Not in Walkr**.

Warning: edit a session in one tab only. Of two tabs, only the draft of the last one that wrote stays.

1. Open the session, and choose or write your answer.
2. Send it. A box at the bottom left shows the result.

| The box says | What you do |
| --- | --- |
| **Working…** | Wait. If the storage of the browser works, you can go to another page |
| **Answer sent** or **Request sent** | Nothing. The box goes away after 6 seconds. It does not show if the page was hidden then |
| **Not confirmed** | Press **Retry**. Walkr may have the answer already. **Retry** sends the same request with the same ID, so it does not count two times |
| A reason, or **Could not send answer** | Press **Retry** if it is there. Else open the session again, and look at its state |

Pi Roam sends each answer one time and never again by itself. Without a connection, it sends nothing.

## What happens to your text

- This browser keeps a draft of Compare and Feedback, also after a reload, until Walkr confirms it. It keeps a draft of Splice only as long as the tab is open.
- Text that Walkr does not have moves to **Not in Walkr** above the page, for example when somebody else answered first or a new round came. Press **Copy** to use it again. **Discard** deletes it at once.

## When it looks different from Walkr

- The keys of Pi Roam do not work while you are in the page of Walkr. Press beside it to get them back.
- If a line says that the protocol of Walkr does not match, the plugin and Walkr are of different versions. [Build the page again](develop.md#build-the-page-of-walkr).
