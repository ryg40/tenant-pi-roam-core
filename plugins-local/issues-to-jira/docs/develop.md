# Work on the plugin

This page is for a person who shows the ticket card in another plugin, or who changes this one.

## Show the ticket card in your plugin

Copy `contract.ts` and `contract.web.ts`, then place the card:

```tsx
const TicketCard = plugin("tenant.issues-to-jira").component<TicketCardProps>("ticket-card");
const Card = useComponent(TicketCard); // undefined while this plugin is not there
```

`ticket` is the data. With the optional `editing`, a person can press the parts, and your plugin gives the editor. The two files have no version, so each later field is optional.

## Check and test it

`sh plugins-local/check.sh issues-to-jira <release folder>` formats, checks, and tests a copy. The tests need `git` on the `PATH`. They use stand-ins for the tracker, the Jira board, and the places of `tenant.docsite` (`test/stand-in-*.ts`).

## Change these together

`scripts/plugin-contracts.test.mjs` compares these copies with their originals:

| File | Copy of |
| --- | --- |
| `jira-board.ts` | The contract `Jira` of `tenant.jira-board` |
| `hc-window.ts` | The object `window`, version 3, of `tenant.hc-window` |
| `travelr.ts` | The contract `work` of `tenant.servr` |
| `docsite.ts` | The contract `places` of `tenant.docsite` |

With another version of `window`, the page does not know the repositories of your spaces. In the full edition, install both from the same build.

`old-drafts.ts` has the drafts of version 0.1.1 and never changes.

The APIs of the trackers: [GitHub](https://docs.github.com/en/rest/issues/issues), and [Gitea and Forgejo](https://docs.gitea.com/api/).
