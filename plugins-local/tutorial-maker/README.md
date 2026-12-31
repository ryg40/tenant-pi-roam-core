# Video Creator

Make a tutorial video from shots: order them on a timeline, write the texts, and let an agent record each one. The page plays the whole video at each moment, also before the first recording. Only an owner of the Pi can open it, at `/?app=tenant.tutorial-maker.videos`.

**This version makes no video file.** An agent can [put the takes together](#the-finished-file).

## Make a video

Warning: Copy the next order for a shot only when its last take is there. Two orders before that name the same file, and the second take can replace the first.

1. **Create it.** Give the video a name, and press **Create**.
2. **Write the story.** A shot is one thing that the viewer learns, in about 8 to 15 seconds. Write its heading, bullet points, and captions. **Cut the whole text into captions** makes the captions from one text, in the place of those that are there.
3. **Put it in order.** Drag a shot in the timeline to another place, and its right edge for its length.
4. **Give it pictures.** Put screenshots into the folder `captures` of the video, and choose them under **Pictures until there is a take**.
5. **Move the cursor and the camera.** Press **Edit points**, and drag the points and the areas on the picture. Zoom only where a detail is too small to read.
6. **Play it.** Change what is not clear yet.
7. **Have a shot recorded.** Under **What the worker records**, describe the start, each action, and the end. Press **Copy the order for this shot**, read the text, and paste it into the chat of an agent. The page starts no agent.
8. **Choose the take.** When the page says that a new take is here, choose it under **What plays**.
9. **Have it made again.** Write under **Make again** what should be different, and copy the order again.
10. **Show your own face.** **Headshot…** puts a picture or a video in the place of the drawn person.

A take holds only the picture of the program. A changed word, caption, or headshot needs no new take.

## What is saved

Each change is saved about a second after you stop. The bar says **Saved**. After a reload or a lost connection, this browser still has your changes and saves them later. If it cannot keep them, the bar tells you not to close the page.

If an agent changed the project and you had no unsaved change, the page shows the new version. **Undo** brings the old one back.

If you both changed it, the page writes nothing and asks which version stays:

Warning: **Keep mine** replaces the version on the disk, and the changes in it are lost. **Take the one on the disk** drops your unsaved changes. **Undo** brings those back only until you leave the page.

Warning: If a program writes `project.json` in the same instant as the page, its version can be lost without a question.

If the page cannot read `project.json`, for example because it is too large, it never writes over it. Repair the file, or move it away. Your changes wait in this browser.

## The folder

If you start Pi Roam with `--pi` or `--dir`, use the same option with every `pi-roam` command on this page.

The videos are in `~/tutorials/videos`. For another place, write `tenant.tutorial-maker.json` into the configuration folder of the Pi. `pi-roam paths` shows that folder in the line `config`.

```json
{ "folder": "~/videos" }
```

Each video is a folder that you can copy, rename, or delete:

| File | What it is |
| --- | --- |
| `project.json` | The timeline: shots, texts, cursor, zoom, chosen takes, and your notes |
| `captures/` | The pictures that show until there is a take |
| `takes/` | The recorded shots, as `<name for files>-<number>.mp4`. `webm` and `mov` work too |
| `host-<number>.…` | Your headshots |

**For an agent:** write only the file of the take. The page adds it to its shot, two seconds after the last write to it. If you change **Name for files** of a shot, the old takes stay chosen, but a new one needs the new name.

## Limits

- **Pictures** can be `avif`, `gif`, `jpg`, `jpeg`, `png`, `svg`, or `webp`. A headshot cannot be `svg`.
- **Videos** can be `mp4`, `webm`, or `mov`, if the browser can play them.
- **Sizes.** A picture or video has at most 1 GiB, a headshot 200 MiB, and `project.json` 400,000 bytes.
- **Places.** Only files in the folder of the video, in `captures`, and in `takes` show. Links and hidden files do not.
- **Window.** On a phone you can look, but not work.
- **Network.** The page loads nothing from other sites.

## The finished file

An agent can make one MP4 with `ffmpeg` and a browser. For each shot in the order of `project.json`, it draws the captions and the right column, puts the chosen take beside them, and joins the shots. A shot without a take needs its whole picture from the browser. The video has 1920 x 1080 pixels:

| Part | Place | Size |
| --- | --- | --- |
| Take, or pictures with cursor and zoom | Top left | 1536 x 972 |
| Captions, white on black | Bottom left | 1536 x 108 |
| Heading and bullet points | Top right | 384 x 756 |
| Headshot | Bottom right | 384 x 324 |

## Work on the plugin

The editor and the player are programs of their own. `editor/` has exact copies of their files, with `.txt` at the end so that the linter leaves them alone. Only `editor-desk.ts` calls them. Change the originals, then run this in the root of the repository:

```sh
for f in editor.js editor.css player.js player.css; do cp "<folder of the originals>/$f" "plugins-local/tutorial-maker/editor/$f.txt"; done
```

Then run `pi-roam apply`.

`player.css.txt` holds the font Niphra Sans under the [SIL Open Font License 1.1](editor/LICENSE.font.txt).
