# Whose size a terminal has

This page explains which window sets the size of a terminal. `hc` gives a terminal one size. Every page, phone, and Herdr window that shows it is a viewer. The size is that of the viewer that attached, changed its size, got the focus, or typed last. When this viewer goes away, the size of one that is still there comes back.

If the text is small, another viewer set a larger size, and the page draws the terminal scaled down. If a notice says that your text may not have arrived, first [check the input line](lost-link.md#go-on-after-a-lost-link). Then press in the terminal, and it fits the page.

## When the page sets the size

The page sets the size only while its browser window has the focus. Without the focus, it shows the size that the terminal has. It sets the size at these moments:

- when the terminal opens or shows again
- when its place on the page gets another size, or the text size or the zoom changes
- when the browser window gets the focus
- when you press or type in the terminal

On a page with several terminals, this counts for each one that shows. A covered terminal and a hidden tab set no size. Neither does a mouse that only moves over the terminal. A hidden tab lets go of all its terminals. If it was the last viewer of one, that terminal gets the size that it had before.

## After you used another viewer

To take the size back, press or type in the terminal, or give the browser window the focus. A new size of the terminal's place on the page takes it back only after you used the page again.

## While a Herdr window shows the same layout

After a split, a close, or a drag on the page, the Herdr window attaches or resizes terminals by itself. Nobody used it, so the page takes the size back:

- A size of another viewer that comes at most 3 seconds after your last key or press counts as such an answer.
- The page waits until no other size came for 0.4 seconds. If you use the page again meanwhile, it waits once more, 0.4 seconds from that use.
- It does so one time for all that you did so far. A held key counts as one use.
- It takes nothing back on a device whose main pointer is a finger.

This rule has two limits:

- If you go to another device within these 3 seconds, the page takes the size back one time. The next key there gives it back.
- If a split takes longer than 3 seconds, the text can stay small until you use the page again.

## While a font loads

The size counts the cells of the terminal's font. On your first visit, the terminal waits up to 1 second for this font before it sets its size. If the font comes later, the terminal corrects its size. Without the font, it uses that of the system.

A place smaller than 10 columns or 3 rows shows the terminal scaled down.
