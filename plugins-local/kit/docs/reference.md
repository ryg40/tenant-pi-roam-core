# Reference

Look up which files of tenant-pi the plugin reads, which skills it lists, what the command rules do not see, and what the memory tools give.

## The parts

| Part | File below `source` | Read |
| --- | --- | --- |
| Command rules | `packages/tenantext/shared/command-rules.mjs` | For each command |
| Language rules | `packages/tenantext/src/rules.ts` | When the file changes |
| Report form | `packages/tenantext/skills/coordinator-skills/dummies/REPORT.md`. The prompt names the file | For each request |
| Skills | Each `SKILL.md` below the folders of `skills`. The prompt lists its name, description, and path | For each request |
| Memory | The client in `packages/openviking-pi`, with its own configuration | For each call |

Only a plain file, or a link to one, counts. If a text cannot be read, the prompt has the reason, and the agent tells it to you.

## The skills

`skills` in `tenant.kit.json` lists folders. A path is absolute, or it starts at `source`. Without the setting, the folder is `packages/tenantext/skills`.

- The plugin looks 3 folders deep and lists at most 100 skills.
- It leaves out a skill without a name or a description, and one with `disable-model-invocation: true`.
- Of two skills with one name, the first counts, without a message. The order is that of `skills`, and in a folder that of the names.
- It leaves out a skill that you also have in `~/.agents/skills` or `~/.config/pi/skills`, because Pi Roam lists that one. If you switch your own skills off in Pi Roam, the skill is in no list.
- If a folder or a skill file cannot be read, the whole list is missing.

## The command rules

The plugin asks the rules before each call of `bash`, `pi__terminals__tools__open`, and `pi__terminals__tools__send` that gives text to a shell. The function `denyReason` of tenant-pi decides, within 10 seconds.

These commands do not run, and the agent gets the reason:

- a command that a rule refuses, or for which a rule wants to ask somebody
- each command while the rule file is missing, broken, or without a rule, or while the check gives no answer
- a call with more than 1,000 texts to check, or with a text of more than 100,000 characters. A whole `bash` command is one text

The rules guard against mistakes. They are no sandbox. In a terminal, the plugin checks the text before and after an editing key such as `C-u` or `Left`, and the whole text without these keys. It does not see:

- a command that two calls type, or that a person began
- a command from the history, from the clipboard of the shell, or that `Tab` completes
- a command that editing keys put together from parts, such as `x.txt`, `C-a`, `touch `
- the content of a script, and a command that a program starts
- a command that an MCP server or another plugin runs

## The memory

| Tool | Gives |
| --- | --- |
| `tenant__kit__tools__search_memory` | At most 10 notes, each with a short text of at most 600 characters |
| `tenant__kit__tools__read_memory` | One note, at most 30,000 characters |

The plugin asks the server for the whole note. On a server with "Live Context", this can run a tool that the note names, with the rights of the key.

At most 4 memory calls run at a time.

**The key.** A process of its own reads the key and sends it to the memory server. The agent does not get it from these tools: the process takes the key and the values of `OPENVIKING_EXTRA_HEADERS` out of each answer. A header value of less than 8 characters stays. An error text of the memory server does not reach the agent.

**The server.** The connection comes from the variables of the Pi server and from your home folder, never from the folder of the session. Otherwise a file in a workspace could send the key to another server.

**Private values.** The plugin refuses an address with `privacy` in its path, and leaves it out of a search. A reference such as `{{ov_privacy:...}}` in a note stays as it is.
