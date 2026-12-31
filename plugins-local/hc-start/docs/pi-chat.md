# Give a Pi its chat

This page shows how you get a chat that takes your text and your answers for a Pi in a terminal of `hc`.

Pi does not tell `hc` which session it has. A small extension of this plugin does that, and it publishes the questions of Pi. It changes no setting of your Pi and writes nothing into `~/.pi`.

## Which Pi has the extension

| Pi in a terminal of hc on this machine | Who gives it the extension |
| --- | --- |
| You start it in Pi Roam, but not with the role models. [Its program](reference.md#the-programs) has `"options": "pi"` and no `--` in `run`, as the built-in one | This plugin |
| You type `pi`, and it is the one of the core edition | [Its command](../../../docs/hc-and-pi.md#pi-for-the-terminal). If another `pi` is on `PATH`, that one starts, and the command adds nothing to it |
| You type `pi`, and it is the launcher of [tenant-pi](https://github.com/ryg40/tenant-pi-core) | The launcher. If it does not, update tenant-pi |
| You type one of these two with `--agent-dir` as the first argument | You. Type the option after the folder |
| Each other Pi | You. Type the option |

This plugin gives no extension to these three:

- A Pi on another machine. The launcher of tenant-pi can add it there, if that machine has a Pi Roam of its own.
- [A program of your own](reference.md#the-programs) without `"options": "pi"`, or with `--` in its `run`.
- An agent that `tenant.hc-roles` starts. The launcher of tenant-pi can add it.

## Type the option

Run these lines in bash or zsh, in a terminal of `hc`:

```bash
case ${XDG_DATA_HOME-} in /*) data=$XDG_DATA_HOME ;; *) data=$HOME/.local/share ;; esac
pi --extension "$data/tenant.hc-start/pi-chat.ts"
```

Neither extension names an in-memory session, such as the one Pi starts with `--no-session`. After `/resume` to a saved session, the same Pi names that one.

If a chat lost its Pi, for example after Ctrl+G or Ctrl+Z, the chat plugin says [what brings the name back](../../hc-chat/docs/what-stays.md#when-no-agent-runs-in-the-terminal).

## Get the questions in the chat

The questions come from the tool `ask_user_question`. Your Pi needs the npm package `@juicesharp/rpiv-ask-user-question` for it. Without the package, Pi asks no such questions, and the rest of the chat works.

A question stays only in the terminal when the extension cannot write it safely, for example in these cases:

- The session is in memory.
- A part of the path to [the folder of the questions](reference.md#what-the-extension-writes) is a link.
- Another user can read that folder.
- The record of another agent there cannot be read.

## When the file of the extension is missing

The default Pi Roam writes `tenant.hc-start/pi-chat.ts` into `$XDG_DATA_HOME` at each start. If that variable has no absolute path, the file is in `~/.local/share`, on macOS too.

Warning: Delete the folder `tenant.hc-start` only as a whole. If the file stays without the copy beside it, each Pi that loads the file ends at its start.

1. Start the default Pi Roam one time, without `--dir` and without the name of another Pi in `--pi`. It writes no file on Windows, or when its data and its state are in the same folder.
2. If the file is still missing or old, look into the log of the server. Something else can be at that path, such as a file of your own or a link. Pi Roam leaves it there, and the log names the path.
3. Move that thing away, and restart Pi Roam.
