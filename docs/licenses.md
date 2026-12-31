# What each license covers

This fork is under the [MIT License](../LICENSE), as upstream. This page names the parts that are under another license or come from another project.

## Apache License 2.0

These parts come from [tenant-herdr](https://github.com/ryg40/tenant-herdr), a fork of [herdr-app](https://github.com/herdrdev/herdr-app), and are changed:

| Part, in `plugins-local/` | License text |
| --- | --- |
| `hc-chat/engine/`, the chat engine | [LICENSE of the chat engine](../plugins-local/hc-chat/engine/LICENSE) |
| `hc-start/extension/`, the extension of Pi | [LICENSE of the extension](../plugins-local/hc-start/extension/LICENSE) |
| Parts of `hc-machines/ssh-config.ts`, `hc-roles/plan.ts`, `hc-start/layout.ts`, `hc-window/document.ts`, `quota/providers.ts`, `quota/values.ts`, `todos/day.ts`, and `worktrees/folder-name.ts` | [The same text as for the chat engine](../plugins-local/hc-chat/engine/LICENSE) |

`programs/hc/`, the source of hc, is under Apache-2.0 too: [LICENSE of hc](../programs/hc/LICENSE).

- It comes from [tenant-herdr-core](https://github.com/ryg40/tenant-herdr-core), a fork of [herdr-core](https://github.com/herdrdev/herdr-core), without the folder of its integration tests.
- [programs/hc.source](../programs/hc.source) names the commit, and the four files that `scripts/hc-sync.sh` changed.
- The program holds parts under other licenses. `hc --licenses` prints [the notices of these parts](../programs/hc/crates/herdr-core/THIRD-PARTY-NOTICES).

The outlines of some icons in `mark-up` come from [Material Symbols](https://github.com/google/material-design-icons), under Apache-2.0.

## MIT License of other projects

Some files hold parts of other projects under the MIT License. Each one has the notice in the file or beside it.

- The notice of pi-jira-board and jira-cli is in the [README of `jira-board`](../plugins-local/jira-board/README.md#credits).
- The texts of `useful-prompts` come from [pstack](https://github.com/cursor/plugins/tree/main/pstack): [LICENSE.pstack](../plugins-local/useful-prompts/LICENSE.pstack).

## SIL Open Font License 1.1

The editor of `tutorial-maker` holds the font Niphra Sans: [LICENSE.font.txt](../plugins-local/tutorial-maker/editor/LICENSE.font.txt).

## CC0 1.0

The outlines of the logos in `diagram-creator/logos.ts` come from [Simple Icons](https://github.com/simple-icons/simple-icons) 16.42.0, under CC0-1.0. The file has only logos for which Simple Icons names no other license. The logos stay trademarks of their owners.
