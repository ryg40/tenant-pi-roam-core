# Reference

Look up the sections of Configuratr, how old its values can be, and its limits.

## The sections

| Section | Shows | You can change |
| --- | --- | --- |
| **Differences** | Settings and skills that differ between the agent programs. With one program, there is no such section | As in **Settings** and **Skills** |
| **Settings** | Each key that servr lists | Each cell without a lock. `packages`, `extensions`, and the raw list `skills` are always locked |
| **Skills** | Each skill of the kit, with a switch | Yes, if servr allows it. One skill for each save |
| **Herdr models** | The roles and the reviewer slots 1 to 4 | Yes |
| **Modules** | The modules of the kit, with their state and version | No |
| **Accounts** | The slots of Codex, and which one a new session takes. It does not say whether a login is valid | No |
| **Last saves** | [The copies of each file](change-a-value.md#take-a-save-back) | You can take a save back |

## How old a value can be

The plugin reads only while a page shows. All pages share one read.

| What | Read again |
| --- | --- |
| Settings, skills, roles, accounts | Every 60 seconds |
| Modules, and the names in the lists of models | Every 10 minutes. When you open the page, also if the last read of the modules failed or is more than 60 seconds old |

**Reload** reads all of them at once. If a read fails, the last values stay, with their time and the reason. Without a connection to Pi, you can change nothing, and your open changes stay on the page.

## Limits

| Limit | Value |
| --- | --- |
| Time for a read | 40 seconds |
| Time for the modules, and for the lists of models | 80 seconds each |
| Time for a save | 60 seconds |
| Time for the accounts | 20 seconds |
| Size of an answer | 4 MiB |
| Copies in **Last saves** | The 10 newest that can be read, and each broken one between them |

## When a value is not known

- A settings file that cannot be read shows as `not valid`, and its cells are locked. A skill of Pi then shows `?`.
- If a list of models cannot be read, the field takes any text and marks no name. The same is true for a servr without `configuratr_known.py`.
