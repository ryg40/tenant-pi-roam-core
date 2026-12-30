# Video Maker

Make a tutorial video from shots: put them in order on a timeline, write the texts, and let an agent record each shot. The page shows the whole video at each moment, also before the first shot is recorded. Only an owner of the Pi gets the page. An owner opens it with the book icon in the title bar, or under "Pages". The plugin keeps its id `tenant.tutorial-maker` and the name of its file `tenant.tutorial-maker.json`.

**This version makes no finished video file.** You see and play the video in the page. How to put the takes together is under [The finished file](#the-finished-file).

## Make a video

1. **Create it.** Open Video Maker, give the video a name and press "Create". You get three sample shots.
2. **Write the story.** Change the shots. A shot is one thing that the viewer learns, in about 8 to 15 seconds. For each one, write the heading, the bullet points and the captions. "Cut the whole text into captions" makes them from one text.
3. **Put it in order.** Drag a shot in the timeline to another place. Drag its right edge for its length. "Storyboard" shows all shots as cards.
4. **Give it pictures.** Put screenshots into the folder `captures` of the video. Choose them in the shot under "Pictures until there is a take". The names of these files show without a reload.
5. **Move the cursor and the camera.** Press "Edit points" and drag the points and the areas on the picture. Zoom only where a detail is too small to read.
6. **Play it** from the start. Change what is not clear yet. This costs nothing: no shot is recorded so far.
7. **Have the shots recorded.** Under "What the worker records", describe the start, each action and the end. Then press "Copy the order for this shot". The page shows the text that it copied: read it, and paste it into the chat of an agent. The page starts no agent by itself.
8. **Choose the take.** When the agent has written its video, the page says so. Choose the take under "What plays".
9. **Have a shot made again.** Write what shall be different under "Make again", and copy the order again. Each take keeps its own file, so you can go back.
10. **Put your own face in.** "Headshot…" takes a picture or a video in place of the drawn person. If you choose another one while the first is still being sent, the last one counts.

## The picture

The video has 1920 x 1080 pixels:

| Part | Place | What it shows |
| --- | --- | --- |
| Content | the left 80 %, without its lowest 10 % (1536 x 972) | the take, or the pictures with cursor and zoom |
| Captions | the lowest 10 % of the left part (1536 x 108) | what is said, white on black |
| Text | the right 20 %, its upper 70 % (384 x 756) | heading and bullet points; the point of the moment is lit |
| Headshot | the right 20 %, its lowest 30 % (384 x 324) | a drawn person with a microphone, or your picture or video |

A take holds only the content. So a changed word, caption or headshot needs no new take.

## Saving

**Each change is saved by itself**, about a second after you stop. The bar says "Saved". There is no button, because an agent works in the same folder: the shorter a change waits, the less the two of you meet.

- **Reload or lost connection:** what you typed is kept in this browser and saved when the page or the connection is back.
- **An agent changed the project while you had no unsaved change:** the page shows the new version. "Undo" brings the old one back.
- **You both changed it at the same time:** the page looks at the file right before it writes. When it is not the version that you started from, the page writes nothing and asks which one stays: "Keep mine" or "Take the one on the disk". A program that writes in the same instant, between this look and the write, can still lose its version.
- **The file cannot be read,** for example because it is larger than 400 KB: the page does not write over it and says what to do. Your changes are kept in this browser until then.

Warning: "Keep mine" writes your version over the one on the disk, and the other changes in it are gone.

## The folder

The videos are in `~/tutorials/videos`. For another place, write `tenant.tutorial-maker.json` into the config folder of the Pi (`pi-roam paths` names it):

```json
{ "folder": "~/videos" }
```

Each video is a folder in it:

| File | What it is |
| --- | --- |
| `project.json` | the timeline: shots, texts, cursor, zoom, chosen takes and your notes |
| `captures/` | the pictures that show until there is a take |
| `takes/` | the recorded shots, as `<name of the shot>-<number>.mp4` |
| `host-<number>.…` | your headshots |

You can copy, rename or delete such a folder as each other one. A folder with a `project.json` that you put here shows in the list.

**For an agent:** a new take needs only its file. The page adds it to the shot, so the agent does not have to change `project.json`. A video shows two seconds after the last write to it. The "Name for files" of a shot is the first part of the name of its takes: when you change it, the old takes stay chosen, but a new one needs the new name.

## Limits

- Pictures: `avif`, `gif`, `jpg`, `jpeg`, `png`, `svg`, `webp`. Videos: `mp4`, `webm`, `mov`; the browser must be able to play them.
- A picture or video can have 1 GB, a headshot 200 MB, and `project.json` 400 KB. That is room for more than 100 shots.
- Only files in the folder of the video itself, in `captures` and in `takes` show. Links and hidden files do not.
- The page needs a wide window. On a phone you can look, but not work.
- The texts in the editor are in English. The rest of the page is in English or German.
- Nothing goes to the network. The page loads nothing from outside.

## The finished file

Not in this version: one press that makes one MP4 from all shots. The page already gives everything that it needs: the order in `project.json`, the chosen takes, and the same picture for the same second. Until then, an agent can do it with `ffmpeg` and a browser: it draws the captions and the right column for each shot, puts the take beside them, and joins the shots in the order of the timeline. A shot without a take needs its whole picture from the browser.

## The copies in `editor/`

The editor and the player are programs of their own. `editor/` has their files byte for byte, each with `.txt` at its end, so that the linter of this repository leaves them alone. Change the originals, then copy them here again:

```sh
for f in editor.js editor.css player.js player.css; do cp "<folder of the originals>/$f" "plugins-local/tutorial-maker/editor/$f.txt"; done
```

Then run `pi-roam apply`. `editor-desk.ts` is the one file that calls these programs.

`player.css.txt` holds the font Niphra Sans, under the SIL Open Font License 1.1: [editor/LICENSE.font.txt](editor/LICENSE.font.txt).
