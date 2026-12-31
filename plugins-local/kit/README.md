# Owner's kit

The plugin gives the rules, the skills, and the memory of [tenant-pi](https://github.com/ryg40/tenant-pi-core) to the agents in the sessions of Pi Roam. In every session, it checks `bash` and [the terminal tools](docs/reference.md#the-command-rules) against the command rules. The other parts go only to a session that nobody but owners can reach.

| You want to | Read |
| --- | --- |
| Know which session gets what, before you invite a guest | [Who gets the kit](docs/who-gets-it.md) |
| Look up a part, a limit, or what the command rules do not see | [Reference](docs/reference.md) |

The plugin reads the files of tenant-pi on this computer, so a change there reaches Pi Roam.

## Configuration

Write the file `tenant.kit.json` before you install the plugin: [Set up the kit](docs/set-up.md).

## Switch parts off

**Owner's kit** in Settings has a switch for the language rules, the report form, the skills, and the memory. **Override here** in a session or a workspace gives it switches of its own. Only an Admin of the place can change them.

The command rules have no switch. While the whole plugin is off or does not load, no command rule applies.

## Check the plugin

`sh plugins-local/check.sh kit <release folder>` checks the format and the types and runs the tests, in a copy.
