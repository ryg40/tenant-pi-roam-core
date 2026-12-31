# What Configuratr protects

This page says who can change the set-up of your agents, what the page hides, and what it cannot hide. Read it before you make somebody an owner of the Pi.

## Who can change values

servr lets a person change values only on its local address. In Pi Roam, an owner can do it from each address on which the Pi answers. The sign-in as an owner and the preview protect the values here. A person who is not an owner, and an agent of a session, get no value and no way to change one through the plugin.

One preview is good for one save. The page gets a random ticket for it. The checked change stays on the server.

## What the page hides

1. servr leaves out `env`, `hooks`, `permissions`, and each key whose name holds `key`, `token`, `secret`, `password`, `auth`, or `header`.
2. The plugin then goes over each text of servr, and writes `[hidden]` in place of these:

	- mail addresses, UUIDs, and account IDs of AWS
	- the user and the password in an address, and the values in its query
	- a value after a word such as `token`, `Authorization`, or `--api-key`
	- known forms of tokens, and long random text

3. A value with a hidden part is locked. The server refuses to change it, so no `[hidden]` gets into a file.

The plugin knows forms, not meanings. If a key that servr lists holds a secret that looks like a common word, the page shows it.

## Where the copies lie

Before a save, servr copies the whole file to `<name>.bak-<UTC time>` in the same folder. Only your user can read the copy. It also holds what the page hides, such as a key in the file. Nothing deletes old copies.

If you replaced a key because somebody saw it, remember that the old one is still in these copies.
