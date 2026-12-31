# Put your entry in the bar

For the author of a Pi Roam plugin: how your entry gets its place in the title bar, and shows an alarm, a name, and a count.

## Give the entry an ID

```tsx
<TitleBarItem id={plugin.id("open")}>
```

The ID decides [the place](../README.md#find-an-entry). An entry of a plugin with a name `tenant.*` goes behind **Pages**, unless `entries.ts` names it. An entry without an ID stands after the groups.

## Show an alarm

Only a plugin with a name `tenant.*` can do this. While the entry has an alarm, give it the ID `plugin.id("alarm")`, as `tenant.quota` does. It then stands before the others.

`tenant.hc-agents.open`, `tenant.hc-window.open`, and `tenant.owner-tasks.open` can keep their ID, and set `data-tenant-bar-urgent` on an element of their content instead. For any other entry, this attribute does nothing.

On a phone, an alarm with a word is too wide. Show a short mark in its place inside `[data-tenant-bar-alarm="phone"]`, and keep the name for the screen reader. `quota.module.css` is an example.

## Show the name and the count

In the bar, most entries show only their icon. Show the name inside `[data-title-bar-panel]`. Both **Pages** and ⋯ have this mark.

An entry of **Live** or **Preview** does three things more:

- It shows its name inside `[data-tenant-bar-group]` too. Its icon does not show in the bar.
- It gives its count the mark `data-tenant-bar-count`.
- It gives its link `aria-current="page"` while its page shows.

## Open something from the entry

Your entry stays mounted when it moves in the bar or when **Pages** closes. So a sheet that it opened stays open. The keyboard focus does not stay on an entry that moves.

A press on an entry closes **Pages**. If your button opens a menu or a list beside itself, give it an `aria-haspopup` for that kind. Then **Pages** stays open. With `dialog`, it closes.
