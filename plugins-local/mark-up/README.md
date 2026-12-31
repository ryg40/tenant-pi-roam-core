# Markup

Draw on a picture before you send it to an agent: cut and move a part, cross one out, or write what should change. The plugin needs `tenant.hc-chat`. It has no settings file, and the browser does all the work.

## Mark up a picture

1. Add a picture to your message in the chat. Chats with agents on another machine take no pictures.
2. Press **Mark up** beside it, or Ctrl+M.
3. Draw your marks with the buttons and keys of the next section.
4. Press **Done**. The marked picture takes the place of the first one, and your text stays.
5. Send the message.

Warning: These steps lose your marks: Back in the browser, a reload, and, in the window of `hc`, the end of the terminal of that chat. **Cancel** asks one time.

After a reload, a marked picture that had reached the Pi stays in the message, but **Mark up** is gone. To change it, paste the picture again.

## Buttons and keys

On a Mac, Cmd takes the place of Ctrl, except in Ctrl+M.

| Button | Key | What it does |
| --- | --- | --- |
| **Select** | V | Drag a rectangle over a part. Drag inside it to cut the part and move it. With Ctrl, the drag makes a copy |
| **Box**, **Arrow** | R, Z | A mark with words, such as "Make this wider". The words can stay empty |
| **Words** | T | Words without a box. To change the words of any mark, remove it and draw it again |
| **Crop** | C | Keeps only the part that the agent should see |
| **Cut**, **Copy** | Ctrl+X, Ctrl+C | Makes a piece of the rectangle without a drag |
| **Rotate** | O | A quarter turn to the right |
| **Mirror** | M | Left and right change places |
| **To front**, **To back** | F, B | Puts a piece above or below the other pieces |
| **Remove** | Del | See the next table |
| **Undo**, **Redo** | Ctrl+Z, Ctrl+Y | One step back or forward |
| **Cancel** | Esc | Lets go of what you chose. The next press leaves, and asks first if there are marks |
| **Done** | Enter | Back to the message with the marked picture |

| You remove | What happens |
| --- | --- |
| A rectangle | The part gets a cross: "remove this" |
| A mark or a copy | It goes away |
| A piece that you cut | It is back at its old place, with a cross. To take back the cut itself, use **Undo** |

Without a mouse, Space puts a rectangle on the picture, and N goes to the next thing on it. The arrow keys move what you chose by 10 pixels, with Ctrl by 1. With Shift, they change the size of the rectangle. Only an arrow needs a mouse, a pen, or a finger.

## What the agent gets

- **The picture as it should be.** A moved piece stands at its new place in a thin frame. An arrow leads there from the old place, which has a dashed frame and one color from around it.
- **One line of text that explains these marks,** between your text and the picture. It is there only when a piece was moved, copied to another place, turned, or mirrored, or when a part has a cross. You cannot edit it. It goes away with the picture.
- **At most 2000 pixels on the longer side.** A picture of less than 1000 pixels becomes twice as large, so that the agent can read your words. It is a PNG, or a WebP when the PNG has more than 5 MiB.

An agent can misread which of two pieces lies in front. Say it in words.

What lies wholly outside a crop does not go into the picture or the line. Until you press **Done**, **Undo** brings it back. **Done** makes one flat picture. If you open it again and crop a mark away, the line that explains it stays.

A new cut takes only the picture itself. A piece that you moved onto that place stays where it is.

## When the message cannot go

- **The upload failed.** The message waits. Press **Send the picture again**. Until you close the page, it keeps the marked picture. The same button puts the picture in when another tab changed the message meanwhile.
- **The chat takes no text, or its agent ended.** The editor stays open, and **Done** still puts the picture into the unsent message. In a project in Coding, wait until the picture is on the Pi, then press **Take it along** in the chat of the next agent. If the upload failed, send the picture again before you open that chat.
- **The chat ended and no other agent took over.** In the list of the chats, copy the message under **Not sent, chat ended**. The picture goes along as text: the line and the path of the file.

The chat plugin has the whole rule for [text that was not sent](../hc-chat/docs/what-stays.md).

## Work on the plugin

`contract.ts` is a copy of `picture-tool.ts` in `tenant.hc-chat`. Change both together. `state.ts` holds what the person did, without a page. `draw.ts`, `marks.ts`, and `finish.ts` make the picture, and `stage.tsx` shows it.

A drag moves only layers of the page and draws nothing again. So put no element with a CSS scale above these layers. `npm test` runs the tests, all but those of `state.ts` in Chromium.

Some icons have outlines of Material Symbols (Apache-2.0). `icons.tsx` names them.
