# Reference

Look up the addresses of the page, the requests to OpenViking, the limits, and what protects the key and your memories.

## Addresses

| Address | Shows |
| --- | --- |
| `/?app=tenant.memory.memory` | The list |
| `/-/~in/<project>/<kind>?app=tenant.memory.memory` | One project and kind. `~any` stands for all of them, and `~none` for your own memories or no kind |
| `/-/~memory/<path>?app=tenant.memory.memory` | One memory |
| `/-/~search/<by>/<text>?app=tenant.memory.memory` | A search. `<by>` is `meaning` or `text` |

## What it asks

All pages share one list, and no timer reads it.

| When | Requests |
| --- | --- |
| You open the page or the panel, or press **Read again** | `fs/tree` for your memories and for those of the projects, `/health`, `/ready` |
| You open a memory | `fs/stat`, `content/read` |
| You search by **Meaning** | `search/find` |
| You search by **Text** | `search/grep`, two times |

- A page that opens less than a minute after a good read asks nothing.
- If the server, key, account, or user changed, the old list goes at the next step on a page, and a new read starts.
- If a read fails, the last list stays with its time and the reason. Without a usable connection, the list goes.

## Limits

| Limit | Value |
| --- | --- |
| Entries of your memories, and of those of the projects | 20,000 each. The page says when there are more |
| Size of one answer | 16 MiB |
| Time for a list or a search | 30 seconds |
| Time for each other request | 10 seconds |
| Requests at a time | 8. One more fails |
| Length of a search | 500 characters, with at least one letter or digit |

**Text** can miss memories when the server has a full-text index. The page then says "not all results". A found memory that is newer than the list shows no time.

## What is kept safe

- **The key.** It goes out in one header. The plugin refuses a redirect, so the key follows none. A page and the log get one of nine fixed reasons for a failure, and no text of the server.
- **No write.** A read of a whole file can make OpenViking run a tool that the text of the memory names ("Live Context"), with the rights of the key. So the plugin sends a line limit with each `content/read`, and the server runs no tool.
- **Only memories.** The plugin opens only `memories/….md` and `peers/<project>/memories/….md` of the user of the key.
- **Private values.** A reference such as `{{ov_privacy:…}}` stays as it is.
- **The text of a memory.** HTML shows as text, and a picture shows as a link. A link leads only to a web address, a mail address, or another memory.

## For a change of the code

`search` with `search_type: "keywords"` answers 400 on a server without a full-text index. So **Text** uses `grep`.
