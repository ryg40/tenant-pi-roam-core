# Develop Docsite-Internal

This page is for a person who changes the plugin `tenant.docsite`, or whose own plugin wants to know where the repositories are.

## Ask for the places from another plugin

The local contract `places` in `contract.server.ts` answers the server part of another plugin. It says where the repositories and the one for operations are, and gives the address of the page of a document. The other plugin names the person who asks, and only an owner gets an answer.

Docsite-Internal writes nothing itself. `tenant.issues-to-jira` finds the place this way, and writes a document there when an owner presses the button for it.

## Where the rules are

| Rule | File |
| --- | --- |
| [Which path is read](protection.md#how-a-path-is-checked) | `files.ts` |
| Which Git commands run, and with what | `git.ts` |
| How a title is found in a text that is not trusted | `title.ts` |
| The frame of an HTML document and its policy | `frame-route.ts` |

## Parts that other plugins have too

A plugin cannot import from another one, so some parts are copies.

| Part | Also in | How the same |
| --- | --- | --- |
| `page-links.ts` | `tenant.artifacts` | The same bytes. `scripts/plugin-contracts.test.mjs` compares them, so change the copies together |
| `light-page.module.css` | Each plugin with a page of servr | The same bytes, compared by the same test |
| `frame-route.ts`, and the frame in `html-document.tsx` | `tenant.artifacts` | The same way |
| `useFollowed` in `hold.ts`, and the check of the open file in `files.ts` | `tenant.hc-files` | The same way |
| `useShows` in `route.ts` | `tenant.configuratr` | The same way |

`tenant.hc-files` also has a copy of the Git index and limits for hostile repositories. They are for commands that compare files. The commands here do not write the index, so they are not here.

## Check and install it

[Check, try, and install a plugin](../../../docs/check-a-plugin.md) has the commands.
