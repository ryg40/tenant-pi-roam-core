# Work on the role models

This page is for a person who changes the plugin or shows a part of it on another page.

## Parts for another page

`tenant.hc-window` draws the components `rail-panel`, `rail-start`, and `rail-tokens` by their names. Its page for plugins says [what they get and where they stand](../../hc-window/docs/for-plugins.md#parts-of-the-left-rail). Without this plugin, they are not there. A person who is no owner sees nothing in them.

- `rail-start` has no box of its own. Place its two pieces by `data-hc-roles-rail="buttons"` and `data-hc-roles-rail="line"`.
- `rail-tokens` shows nothing while the count is not known.

## What belongs to the helper

Put no rule about models, levels, accounts, or handoffs into the plugin. `herdr-role-set` has them. The plugin checks each field of its answers. What is special about one kind of agent is in `harnesses.ts`.

## Test it

`sh plugins-local/check.sh hc-roles <release>` checks and tests the plugin against a local release. The tests use the stand-ins for `hc` and the helper in `test/stand-ins.ts`. They start no agent and read no file of yours.
