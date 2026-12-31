# Import and copy a list

Take a list over from the panel "To-do" of the Herdr app, or give one back as Markdown. There is no sync: a later change there, or in a `TODO.md`, does not come here.

## Import a list

The files are on the computer that has the Herdr window, not on that of the Pi.

1. On that computer, open the folder `data/todo-panel/` in the home folder of the Herdr app. Each project has a file `todo-<name>-<hash>.md`.
2. Open the file, and copy its text.
3. In Pi Roam, choose the list that gets the to-dos. The project that the file names does not matter.
4. Press **Import**, and paste the text of this one file.
5. Look at what comes in, and at the lines that are no to-dos and stay out. Then press the button that adds them.

A to-do with the same text as one in the list is not added again, also when its tick or its date is different. So the list keeps its own tick and date. A text that the file has twice stays twice.

A date comment such as `<!-- due: 2026-01-01 -->` inside of a text loses its colon. Otherwise a copy would give it back as the date of the to-do.

## Copy a list

Warning: If you replace the text of a file of the Herdr app, the to-dos that only this file has are gone. [Import](#import-a-list) the file first.

1. Choose the list, and press **Copy**. At an address without `https`, the browser can refuse the copy. The page then shows the text for you to copy.
2. If you paste it into a file of the Herdr app, keep the line `<!-- project: … -->` that is in that file. The Herdr app finds the list of a project by it.
