# Architecture

Keep an inventory of what you run: hardware, virtual machines, apps, devices, and cloud accounts. The page shows it in a grid like Airtable, with saved views, links between records, and an undo. All of it is in one SQLite file on the computer of the Pi. Only an owner of the Pi can open the page. The agents of sessions get no tool for it.

The plugin needs no setup and no other program. It looks at no network: you add records by hand, or you import a file that a script wrote.

| You want to | Read |
| --- | --- |
| Fill the tables | [Fill it](#fill-it) |
| Change records, fields, and views | [Use it](#use-it) |
| Read or change the tables with a script | [The command](docs/reference.md#the-command) |
| Write a file for an import | [The import file](docs/reference.md#the-import-file) |
| Read the file with `sqlite3` | [The database](docs/reference.md#the-database) |
| Keep the file in another place | [The configuration file](docs/reference.md#the-configuration-file) |

## Open it

Open **Architecture** at `/?app=tenant.architecture.tables`, or press its button in the title bar. A new database has the table **Assets** without records, and three views of it:

| View | Shows | Groups |
| --- | --- | --- |
| **Homelab** | Records with the area Homelab | By **Group**: what a thing is for |
| **Consumer Endpoints** | Records with the area Consumer | By **Kind** |
| **AWS** | Records with the area AWS | By **Service** |

They are a start. You can change each view, field, and table, and delete all but the last table, the last view of a table, and the first field of a table.

## Fill it

By hand, press **Add**. The new record opens at the side: press **Name** there and type its name. It gets the values that the filter of the view asks for if they are clear, such as one area or one exact text. With another filter, the record can be missing in the view until you fill it.

From a file:

1. Open the menu **More** at the right end of the tabs, and choose **Import a file**.
2. Choose a file with [the format `architecture-import/1`](docs/reference.md#the-import-file).
3. Read what it adds and changes. Nothing is written yet.
4. Press **Import**.

A later import keeps each value that you changed, and it deletes nothing. If one record of a file is wrong, the page names it and imports none.

## Use it

- **Cells.** Press a cell to mark it. Double-click it, press Enter, or start to type to change it. In a text, Enter saves and goes down, Tab saves and goes right, and Escape leaves the value as it was. A choice or a link counts as soon as you press it: Escape only closes the list. The arrow keys move the mark. Ctrl+C and Ctrl+V copy one cell. Delete empties it.
- **Records.** Press the space key, or the arrows at the row number, to open a record at the side. On a checkbox, the space key sets or clears it. The panel has all fields, the records that link to this one, such as **Runs here**, and the history.
- **Fields.** Press the name of a field for its menu: sort, group, hide, move, duplicate, change, or delete. Drag the name to move the field, and drag its edge to set the width. The **+** after the last field adds one.
- **Views.** The arrow beside the name of the open view renames, duplicates, or deletes it. **Fields**, **Filter**, **Sort**, and **Group** change what it shows. A view belongs to all owners, so each one sees the change. Which groups are folded is only yours.
- **Search.** The search looks in all fields of the records of the view.
- **Phone.** A small screen shows a card for each record, and a record fills the page. Import, filter, and fields work there too. To set a width, use a larger screen.

**Undo** takes back the last change, also one that an import, a script, or another owner made. Point at the button to see which change that is. **Redo** does it again.

## Take data out

The menu **More** has both exports. The CSV file has the shown fields of the view and all records that match the filter and the search, also those in folded groups. The other file has all fields and records of the table, and you can import it into another database that has a table with the same name and the same fields. It does not have the views and the history. For those, [copy the database](docs/reference.md#copy-and-restore-the-database).

## What stays in the file

Warning: a deleted record, field, view, or table stays in the database file, and so do old values in the history. Do not write passwords, tokens, or keys into the tables.

The file is readable only for the user of the Pi server.

## Work on the plugin

[Check, try, and install a plugin](../../docs/check-a-plugin.md) has the commands. The folder `core/` is a table engine that knows nothing of Pi Roam. `templates/assets.ts` has the first tables and views, as data.
