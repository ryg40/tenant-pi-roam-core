# Change a value

This page shows how you change a setting, a skill, or a role model in Configuratr, and how you take a save back. servr checks and writes each change. An agent reads its settings at its start, so a change counts from its next session.

## Change it

Warning: if you press **Cancel** or leave the page before you save, your change is lost.

1. Press the cell. A cell with a lock cannot change here, and it says why.
2. Choose or type the new value. The page shows the old and the new line. Nothing is written yet.
3. Press **Save now**.

For a setting, a role, a reviewer slot, or a skill of Pi, servr first copies the file and names the copy. If the copy fails, nothing is saved. The copy holds [the whole file, with its secrets](protection.md#where-the-copies-lie).

### Choose a model

Choose `defaultProvider` first, because the list of `defaultModel` follows the saved provider. **Other value** takes a name that is not in the list.

The words `not in the list` and the state `!` mark a saved name that the list does not have. Check the name. It can still be right: the list of Pi comes from `pi --list-models` with the profile of this page, and has only the providers that Pi can use there. Entries of `enabledModels` get no mark, because they can be patterns.

## When a save does not end well

| The page says | What happened | Do this |
| --- | --- | --- |
| **Refused**, with a reason | Nothing was written, and your change stays open | Press **Reload**, look at the new preview, and save again |
| `?` at the cell | The save gave no clear answer. It may have been made | Press **Reload**. The page then shows what the file holds |
| Not all of it was saved | Only a part of the change was made | Read the reason, and press **Reload** |

A save is refused when the file changed after the preview, or while another save runs. For a skill, a change of the kit or of a skill folder also stops it.

## Take a save back

The page lists the copies that servr made beside each file, also those from servr's own page.

1. Press the row of the file under **Last saves**, or the button for the last saves in the details of a setting or a role.
2. Press a copy. Each copy names the keys that changed until the next copy, also by another program. The newest one names what changed until now. The page shows what would change.
3. Press **Save now**.

The file as it is now is copied first, so you can undo this step too.

- Only keys that you can change on this page come back, and for Pi also the list `skills`. Each other key stays as it is now. The preview says when the copy differs there.
- The save is refused when the file or the copy changed after the preview, or when one of the values that differ has a hidden part.

### If the file is no valid JSON

The page cannot repair such a file.

Warning: a copy by hand replaces the whole file. You lose each newer setting, and an old key can come back.

1. Copy the broken file to a new name.
2. Copy a `.bak-` file to the path of the broken file.
