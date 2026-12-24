# Owner's kit

The parts of tenant-pi in Pi Roam's own sessions: the command rules, the language rules, the report form, the skills and
a search of the memory. The plugin holds no copy of them. It reads the files of an installed tenant-pi at run
time, so a change there reaches Pi Roam.

| Part | From (below `source`) | Read again | Switch |
| --- | --- | --- | --- |
| Command rules | `packages/tenantext/shared/command-rules.mjs` | for each command | none |
| Language rules | `packages/tenantext/src/rules.ts` (`RULES_BLOCK`) | when the file changes | Language rules |
| Report form | `packages/tenantext/skills/coordinator-skills/dummies/REPORT.md`; the prompt names the file | for each request | Report form |
| Skills | each `SKILL.md` below the folders of `skills`; the prompt lists name, description and path | for each request | Skills |
| Memory | the client of `packages/openviking-pi`, with its own configuration | for each call | Memory |

## Configuration

`tenant.kit.json` in the Pi's config folder (`pi-roam paths` names it):

```json
{ "source": "/path/to/tenant-pi", "skills": ["packages/tenantext/skills"] }
```

`source` has no default. `skills` has the default above; a path may be absolute or below `source`. Only a plain file (or a
link to one) counts as a source. A source that can't be read shows its reason in Settings and in the prompt.

A clone of [tenant-pi-core](https://github.com/ryg40/tenant-pi-core) gives you tenant-pi, and its tag
`core/20261222-607a65f` is the version that was tested.

**Warning: without a readable `source`, no agent of this Pi can run a command.** That is on purpose: no session runs
without the command rules. Settings, "Owner's kit", shows the state of each source to an owner.

The switches are the "Owner's kit" thing of the Pi. "Override here" in a session or a workspace gives it switches of its
own. Only an Admin of the place changes them.

## Who gets what

**Rule: a session gets the owner's parts only while nobody but owners can reach it.** The server decides it anew for each
text and each memory call. "Nobody but owners" means all of these:

1. Each person with a role at the session, or on a thing in it, is an owner.
2. No group and no agent of another session has a role at the session.
3. No person without the owner flag has a role anywhere in this Pi, or the session is Private. The agents of a guest can
   write to the agents of each session that is not Private.

| | Session of owners only | Every other session |
| --- | --- | --- |
| Command rules | yes, with the reason of the rule | yes, without the words of the rule |
| Language rules, report form, skills | yes | no text |
| Memory tools | yes | not offered, and refused |

So **one guest anywhere in the Pi takes the owner's parts from each session that is not Private**. Make a session Private
to keep them there.

What the rule can't do:

- **Share a new session, not one that you worked in.** What an agent already wrote or read stays in the conversation, and
  a guest reads it there: found notes, and the texts in the prompt.
- An agent with a shell on this device can read the files of tenant-pi like each other file. The rule is about what this
  plugin gives. Give a guest no session with Work on This device.
- Pi Roam itself lists the skills of `~/.agents/skills` in each session, also in a shared one. That list has its own
  switches in Settings.
- A Private session whose inbox a person set to open can get messages of other agents.
- A role that an agent of another session has on one single thing in the session is not seen.

## The skills

- Of two skills with one name, the first path counts: the folders in the order of `skills`, and in each folder by name.
  Nothing tells of the second.
- A skill is left out when the user has a readable `SKILL.md` in a folder of its name below `~/.agents/skills` or
  `~/.config/pi/skills`, since Pi Roam lists that one itself.
- This holds also while a switch of Pi Roam turns the user's skills off: then the skill is in no list. The plugin does not
  read that switch.

## The command rules

A hook asks the rules before each call of `bash`, and of the terminal tools `open` (its command) and `send` (its keys).
The judgement is tenant-pi's own `denyReason`, in a Node process with a limit of 10 seconds.

- A refused command does not run. The agent gets the reason.
- A rule with an action other than `deny` and `allow` refuses too, since the plugin asks nobody yet. The rule file has no
  such rule today.
- A missing or broken file, a file without a rule, a rule without a reason, a time-out and a failed server refuse each
  command, with a text that tells the agent why.

In a terminal, a key without a character (`C-u`, `BSpace`, `Left`, `M-b`, `^x`) and a control character in a text end the
line for the judge. The text before it and the text after it are judged as lines of their own, and the whole text without
these keys and characters is judged too. `Enter`, `C-m` and `C-j` are line ends, `Space` and `Tab` are white space, and
`S-` with a character is that character.

The limits are those of tenant-pi's rules, which are a guard against mistakes and no sandbox. Not seen in a terminal:

- A line that two calls type: `fi` in the first, `nd / -name x` in the second. Also a line that a person began.
- A command from the history (`Up`, `C-r`, `C-p`), from the clipboard of the shell (`C-y`), or that `Tab` completes.
- A line that keys put together from parts: `x.txt`, `C-a`, `touch ` types the start last, and `touch wrong`, `C-w`,
  `x.txt` replaces a word.

Not seen at all: a script file, and a command that a program starts. An MCP server or another plugin that runs commands is
not covered. While the plugin is off or does not load, no rule applies.

## The memory

`search_memory` answers at most 10 notes with a short text. `read_memory` answers one note, at most 30,000 characters.
Neither writes, and no tool of this plugin does.

- The client runs in a process of its own. The address and the key stay in it. The process takes the key and the
  values of `OPENVIKING_EXTRA_HEADERS` out of each answer, and gives no error text of the server or of the client.
- A value of an extra header with less than 8 characters stays in an answer: a `1` or `true` is no secret.
- The process gets each variable that the client reads for its connection. At most 4 searches run at a time, apart from
  the command rules, so a memory server that hangs holds back no command.
- The home folder decides the configuration, never the folder of the session: a file in a workspace could name another
  server, and the key would go there.
- The store of private values (`privacy` in an address) is refused and left out of a search. A reference such as
  `{{ov_privacy:...}}` in a note stays as it is.

## Development

`sh plugins-local/check.sh kit <release folder>` checks the format and the types and runs the tests, in a copy. The tests use a
made-up tenant-pi and no memory server.
