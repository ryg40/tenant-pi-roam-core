# Reference of the to-do lists

Look up which list a folder has, the addresses, and the limits.

## Which list a folder has

A list belongs to the path of a folder, or to a free name. The path alone counts, so the same path on two computers is one list.

| Folder | List |
| --- | --- |
| In a Git repository | That of the main checkout. All linked worktrees share it |
| In a submodule | One of its own |
| In no repository | That of its own path |
| Of a session on another machine | That of its path. The plugin does not look for a repository there |

A session without a folder has no list.

## Addresses

| Address | Shows |
| --- | --- |
| `/?app=tenant.todos.todos` | All lists |
| `/-/~folder/<path of the folder>?app=tenant.todos.todos` | The list of the folder. If the folder is a worktree or below a project, the page takes the project |
| `/-/~list/<name>?app=tenant.todos.todos` | The list with a free name |

## Limits

| What | Limit |
| --- | --- |
| To-dos in a list | 2,000 |
| A to-do | 4,000 characters, in one line |
| A free name | 100 characters, with a letter or a digit, and without a slash |
| One import | About 900 KB. The page shows up to 200 lines of it |
