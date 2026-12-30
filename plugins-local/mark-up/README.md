# Markup

Marks up a picture before it goes to an agent. Paste a screenshot into the chat of `tenant.hc-chat` and press **Mark up** (Ctrl+M) beside it. **Done** puts the marked picture in its place. When a part was moved, copied, changed or crossed out, one line that says what the marks mean stands at the picture. The line is for the agent: it goes with the picture, is taken away with it, and cannot be changed in the message box. Your text stays as you typed it. When its upload fails, the message waits, and the page keeps the marked picture until you close it: press "Send the picture again", or open it once more. The same button puts it in when another tab of the browser changed or removed the picture of the message, such as by sending it, while you were at work. You then send the message as always.

The editor stays open when the chat below it ends or takes no more text, and when another agent takes over. **Done** then puts the marked picture into the unsent message of that chat. A chat that still runs but takes no text keeps the message, and shows it again when it takes text. In a project in Coding, press **Take it along** in the chat of the next agent; the button waits until the marked picture is on the Pi. When its upload failed, send it again before you open the new chat. Elsewhere, when the chat has ended, copy the message in the list of chats, under **Not sent, chat ended**. There the picture goes along as text: the line for the agent and the path.

It needs `tenant.hc-chat`, and nothing else. It has no configuration file, and nothing of it runs on the Pi: the browser does all the work.

## What you can do

| Button | Key | What it does |
| --- | --- | --- |
| Select | V | Drag a rectangle over a part. A second drag, inside it, cuts the part and moves it. With Ctrl (Cmd on a Mac) held it is a copy |
| Box, Arrow, Words | R, Z, T | A mark with words, such as "Make this wider". A box and an arrow can stay without words. To change words later, remove the mark and draw it again |
| Crop | C | Keeps only the part that the agent should see |
| Cut, Copy | Ctrl+X, Ctrl+C | Makes a piece of the rectangle without a drag |
| Rotate | O | A quarter turn to the right, around the middle |
| Mirror | M | Left and right change places |
| To front, To back | F, B | Puts a piece above or below the other pieces |
| Remove | Del | On a rectangle: a cross, "remove this". On a mark or a copy: takes it off again. On a part that you cut: puts it back at its old place, with a cross. To take back the cut itself, use Undo |
| Undo, Redo | Ctrl+Z, Ctrl+Y | |
| Cancel | Esc | First lets go of what is chosen, then leaves. With marks on the picture it asks one time. A key that you hold down counts as one press |
| Done | Enter | Back to the message with the marked picture |

Without a mouse: Space puts a rectangle on the picture, N goes to the next thing on it. The arrow keys move what is chosen by 10 pixels, with Ctrl by 1. With Shift they change the size of the rectangle. Only an arrow needs a mouse, a pen or a finger. While you drag, the keys do nothing.

## What the agent gets

- **The picture as it should be:** a moved part stands at its new place, in a thin frame. Its old place has the colour around it and a dashed frame, and an arrow goes from there to the new place. A copy that was moved has the thin frame and the arrow. A part that was only turned or mirrored has the thin frame, and a dashed frame where its old place shows.
- **One line of text** between your text and the picture, only when there is such a part or a cross. It explains these marks (`NOTE` in `finish.ts`). With this line, new Claude agents read a cross, an arrow with words, a part turned in place and a moved copy right. With earlier ones, whose words for the thin frame were the same, they read a moved and a mirrored part right, and were less sure of a part in front of another.
- At most 2000 pixels on the longer side, as PNG. A picture or a part of less than 1000 pixels on that side becomes twice as large, so that the agent can read your words on it. A PNG over 5 MB becomes a WebP.

The words of a box or an arrow stand where they hide the least of the picture. Marks always lie above all pieces. Until you press Done, what lies wholly outside a crop is neither in the picture nor in the line, and Undo brings it back. Done makes one flat picture: when you open it again and crop a mark away, the line stays.

## Limits

- A new cut takes only the picture below. A part that you moved onto that place stays where it is.
- The keys do not say which thing N chose. The frame on the picture shows it.
- The old place gets one colour. On a photo or a gradient it looks like a patch.
- The browser's Back closes the editor without a question, and the marks are gone.
- In the window of `tenant.hc-window` a chat goes with its terminal, and the open editor with it.
- After a reload the message keeps the marked picture and the line only when the upload had ended. The button is gone in each case: the page has the file no longer. Paste it again.
- Pictures for agents on another machine do not work in the chat, so there is nothing to mark up.

## Develop

`contract.ts` is a copy of the open place in `tenant.hc-chat` (`picture-tool.ts` there). A change needs both. `state.ts` holds what a person did, without a page; `draw.ts`, `marks.ts` and `finish.ts` make a picture of it; `stage.tsx` shows it. A drag of a part moves only layers of the page and draws nothing again. An element with a scale above these layers undoes this, so sizes on the stage are pixels of the screen.

Tests: `npm test`, in Chromium for all but the state.

The outlines of some icons come from Material Symbols (Apache-2.0), see `icons.tsx`.
