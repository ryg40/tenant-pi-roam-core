# Reference of Architecture

This page has the facts for scripts and for other plugins: the command, the import file, the database, the configuration file, the limits, and the contract.

## The command

`cli.ts` reads and changes the database without the page. It needs Node 26.15.1 or newer and a checkout of this repository, because Node does not run TypeScript from an installed package. It can run while the Pi runs. An open page shows the change after about one second.

```sh
node plugins-local/architecture/cli.ts import network.json --dry-run
node plugins-local/architecture/cli.ts list "Consumer Endpoints" --search kitchen
```

| Command | What it does |
| --- | --- |
| `init` | Makes the database with its first tables, if it is not there. The page does the same when you open it |
| `info` | Prints the path of the file, the tables, the fields with their options, and the views |
| `list [view or table]` | Prints the records of a view, with tabs between the fields. If a view and a table have the same name, the view counts. `--json` prints a JSON list with `{ "key": "...", "values": { "<field>": "<text>" } }` for each record, and `--search <words>` finds |
| `show <key or name>` | Prints one record and the records that link to it |
| `add <field>=<value>...` | Adds a record and prints its key |
| `set <key or name> <field>=<value>...` | Changes values. They count as values of a person, so no import replaces them |
| `delete <key or name>` | Deletes a record |
| `add-field <name> --type <type>` | Adds a field. `--view <name>` shows it in that view. A link needs `--target <table>` and can have `--inverse <name>` |
| `import <file>...` | Reads all files, then imports them one after the other. A file that cannot be read stops the run before the first import. Each file is taken whole or not at all. The first one that fails ends the command, and the message names the files that are in. `--dry-run` shows what all of them together would do, and writes nothing |
| `export [view] --csv` | Prints the shown fields and records of a view as CSV |
| `export [table]` | Prints a table as an import file |
| `undo`, `redo` | Takes back the last change, or does it again. The last change can be one of the page |
| `backup <file>` | Writes a copy of the database into a new file |

| Option | What it does |
| --- | --- |
| `--table <name>` | Names the table for `show`, `add`, `set`, `delete`, `add-field`, `list`, and `export --csv`. Without it, the first table counts. If you name a view that more than one table has, `list` and `export --csv` need `--table` |
| `--out <file>` | Writes an export into a new file. A file that exists stays as it is |
| `--who <name>` | Sets the name in the history. Without it, the name of the user counts |
| `--db <file>` | Names the database. Without it, the variable `ARCHITECTURE_DB` counts, and then the Pi |
| `--dir <folder>`, `--pi <name>` | Choose the Pi, as for `pi-roam` |

Without `--db` and the variable, the command asks `pi-roam paths` for the folders of the Pi. It then says on standard error which file it takes and where the path comes from.

Warning: use `--db` when an administrator set the database for this computer, for example in `/etc/pi/tenant.architecture.json`. The page uses that file, but the command does not read the setting. Without `--db` it can change another database.

An option of a select field has its name as the value. A link has the name or the key of a record. More than one value has commas between them, for example `"Connected to=Gateway,Web server"`.

Where a command takes a record, write its key or its name. If the text can mean more than one record, the command refuses it and lists what to write instead. `key:<key>` always means the record with that key, for example `"Runs on=key:web"`.

If there is no database at the path, each command except `init` refuses. A command that fails ends with status 1 and says why on standard error, in one or more lines. If a file of an import cannot be read, or does not have the format, the command imports none of the files. If a later step of the import fails, the files before the wrong one stay imported. A `set` with the values that are there already changes nothing and ends with status 0.

## The import file

One JSON file in UTF-8 has the records of one source for one table:

```json
{
	"format": "architecture-import/1",
	"source": "network",
	"table": "Assets",
	"collected": "2026-01-05T10:00:00Z",
	"records": [
		{
			"key": "mac:02:00:00:00:00:01",
			"values": { "Name": "Gateway", "Area": "Homelab", "Kind": "Gateway", "Address": "192.0.2.1" }
		},
		{
			"key": "vm:7",
			"values": { "Name": "Web server", "Area": "Homelab", "Runs on": ["mac:02:00:00:00:00:02"] }
		}
	]
}
```

| Part | Rule |
| --- | --- |
| `source` | The name of the program or list that the records come from, up to 100 characters |
| `table` | The name of a table that is there |
| `collected` | When the data was read, in ISO 8601 |
| `key` | A stable name of the thing, the same in each file, up to 500 characters. It cannot be there twice |
| `values` | The names of fields with their values. Leave out what you do not know |

| Type of the field | Value in the file |
| --- | --- |
| Text, long text, URL | A text or a number |
| Number | A number, or a text that is one |
| Checkbox | `true` or `false` |
| Date | A day, or a day with a time, in ISO 8601 |
| Single select | The name of an option. A new name adds an option |
| Multiple select | A list of names of options |
| Link | A key, or a list of keys. They can be in another file |

### What an import writes

Records match by their key. For each value of the file, the first line that fits counts:

| The cell has | The import |
| --- | --- |
| No value, and nobody emptied it | Writes the value |
| A value of a person, or a person emptied it | Keeps it |
| A value of the same source, from a file that is not newer | Writes the value |
| A value of another source, or from a newer file | Keeps it |

- An import empties no cell and deletes no record. `null`, an empty text, and an empty list count as left out.
- `false` is a value: it takes the check from a checkbox by the same rules.
- A record that a person deleted stays deleted.
- A link to a key that no record has yet waits. It counts as soon as an import brings the record.
- If the table has a text field with the name **Source**, an import writes the source into it when it is empty.
- If a field is not in the table, or a value does not fit its field, nothing of the file is written. The page and the command name up to 20 such places.

## The database

The file is `tenant.architecture/architecture.sqlite` in the data folder of the Pi, which `pi-roam paths` names. Its mode is 0600. SQLite keeps the files `architecture.sqlite-wal` and `architecture.sqlite-shm` beside it while it is open.

### Read it with sqlite3

Each table has a view of SQLite with its name and the names of its fields:

```sh
sqlite3 architecture.sqlite 'SELECT "Name", "Address", "Runs on" FROM "Assets" ORDER BY "Name"'
```

The view leaves out deleted records, fields, and options. If a table has the name of one of the tables below, a number follows the name of its view, for example `records 2`.

Warning: do not write to the file with `sqlite3`. The history and the undo would not have the change. Use [the command](#the-command).

### Tables

| Table | One row is | Columns |
| --- | --- | --- |
| `base` | The file | `id`: a random name of the file. `shape`: grows with each change of a table, field, option, or view |
| `tables` | A table | `name`, `position`, `primary_field`: the field that names a record |
| `fields` | A field | `table_id`, `name`, `type`, `position`, `target_table` and `inverse_name` of a link |
| `options` | An option of a select field | `field_id`, `name`, `color`, `position` |
| `records` | A record | `table_id`, `key`, `created` |
| `cells` | A value | `record_id`, `field_id`, `value`, `source`: the import that wrote it, or `NULL` for a person, `collected`: the time of its file |
| `links` | One target of a link | `record_id`, `field_id`, `position`, and `to_record` or, while the record is missing, `to_key` |
| `views` | A saved view | `table_id`, `name`, `position`, `config` as JSON |
| `changes` | A change | `at`, `who`, `action`, `subject`, `undone` |
| `change_items` | One row that a change wrote | `change_id`, `kind`, `row_id`, `field_id`, `before` and `after` as JSON |

`tables`, `fields`, `options`, `records`, and `views` also have `id` and `deleted`. A deleted row stays with `deleted` = 1.

`cells.value` has a text for a text, a URL, and a date, a number for a number, 1 for a checkbox, the id of an option, or a JSON list of such ids. For a checkbox that an import has as `false`, it is `NULL`, and `source` names the import. For a link it is always `NULL`, and the targets are in `links`. If `value` and `source` are `NULL`, a person emptied the value. For a link, that is so only if `links` has no row for it.

### Versions

`PRAGMA user_version` has the version of the schema, now 1. `PRAGMA application_id` is 1095910216. The plugin brings an older file to its version in one transaction. It refuses a newer file, or a file of another program, and does not change it.

### Copy and restore the database

`node plugins-local/architecture/cli.ts backup <file>` writes a complete copy, also while the page is open.

Warning: a restore replaces all records, views, and the history. First make a copy of the present file.

To restore a copy:

1. Stop the Pi.
2. Delete `architecture.sqlite-wal` and `architecture.sqlite-shm` if they are there.
3. Put the copy into the same folder under another name, for example `restore.sqlite`.
4. Rename it into the place of the file: `mv restore.sqlite architecture.sqlite`. Do not write over the file, for example with `cp`. An open page could then not tell the copy from the old file.
5. Start the Pi.
6. Open each page of Architecture again.

## The configuration file

`tenant.architecture.json` in the configuration folder of the Pi names another place for the database. The plugin works without it.

```json
{ "database": "~/inventory/architecture.sqlite" }
```

The path is absolute, or it starts with `~/`. The plugin makes the file and its folder when they are missing. A changed configuration counts without a restart, and the old file stays where it is. If a changed configuration cannot be read, the page keeps the last one that it could read. If there was none since the Pi started, it opens no database. If the database file disappears while the Pi runs, the page says so and makes no new one until the Pi starts again. The command reads this file only without comments. Otherwise name the database with `--db`.

## Limits

| What | Limit |
| --- | --- |
| All texts of one record together | 120,000 characters |
| Name of a table, field, view, or option | 100 characters |
| Import file in the page | 60 million characters |
| Preview of an import | The first 200 lines |
| History of a record | The newest 200 lines |

A page loads all records at its start and draws only the rows that show. We tried it with 5,000 records.

## The contract

`contract.ts` is what another plugin of the same Pi can read for an owner. Its remote object `tenant.architecture.tables`, version 1, has no write.

| Member | What it has |
| --- | --- |
| `mark` | `opening`, `failed` with a reason, or `open` with the file and the number of the last change. `base` is the name inside the file, `database` tells it from a copy |
| `shape` | The tables, fields with options, and views |
| `records({ after })` | The records after an id, in parts. In each record, `off` has the ids of the checkboxes that are known to be off |
| `changed({ since, after })` | The records that changed after a change, and the ids of deleted ones, in parts |
| `links({ record })` | The links of a record in both directions |

The head of the file says how to follow the records.
