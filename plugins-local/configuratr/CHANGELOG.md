# Changelog

## [Unreleased]

- The core has the plugin built in. The page has an entry only when there is a servr: a program, a kit that a profile
  of Pi names, or a setting.
- A model field is a dropdown of the names that this machine knows. `Other value` opens the text field for any other
  name. A saved name that is not in the list stays and is marked. It can be right: the list of Pi has only the providers
  whose key Pi Roam can see. The items of `enabledModels` get no mark, because they can be patterns. A Herdr role is also
  marked when two providers have its model and it names none. This needs a servr that has `configuratr_known.py`; with an
  older one the fields stay text fields.
- With `torch-light`, the page while it reads and the page of a failed read have the forms of servr's other pages.
- The page has the button "Open in the browser": it opens Configuratr on servr's own address. It needs `publicOrigin`
  with an https address in servr's configuration; without one there is no button.
- The page is light also on a dark device, as in servr, with the parts that Pi draws on it. It is dark only with the Theme "Dark".
- Replaced the custom React tabs with servr's compiled Configuratr Svelte matrix page (`servr-ui/configuratr-ui.js`) in
  a shadow root: differences first, matrix table, docked/modal detail sheet (`Structured`, `Raw JSON (read-only)`,
  `Guide`), all controls (`switch`, `choice`, `number`, `text`, `tools`, `list`, `levels`, `role`), per-cell drafts,
  preview diffs, unknown-outcome reload, and partial skill save reporting.
- Added on-demand explanations (`AgentSetup.explanation`), rendered with servr's safe Markdown renderer
  (`chat-markdown.js`) over Pi Roam's host `marked` package with no network requests.
- Kept one warm Python bridge worker for interactive reads, previews, explanations, copy listings and saves, decoupled
  account reads (`AgentSetup.accounts`) from setup reads and saves, suppressed unchanged periodic pushes, cached
  explanations and copy listings per mount/read, eliminated duplicate post-save reloads and timer waits, reduced
  `configuratr-ui.js` by stripping unused shell CSS/tokens, snapshot/host code and the duplicate `marked` copy, and made
  single-cell matrix edits update only the changed cell and row while preserving open drafts across live pushes.
- Kept plugin extras after `Modules`: `Hooks`, `Accounts`, and `Last saves` (also accessible from the detail sheet of
  settings and role rows).
- Fixed `saves-bridge.ts` to call `write.version(path, raw)` with two arguments to match servr's `configuratr_write.py`.
- Removed the old React view files (`change-sheet.tsx`, `facts-parts.tsx`, `roles-part.tsx`, `settings-part.tsx`,
  `skills-part.tsx`).
- The plugin and its page are called "Configuratr", before "Agent setup".
- On a wide screen the link in the title bar opens the page beside a coordinator, when `tenant.hc-window` is there. It
  says when the page shows.
- The link in the title bar is no longer marked while the page is hidden beside a terminal.
- In a narrow page the switches and the models of several harnesses stand below the name of the skill or the role.

## [0.1.0]

- The skills, extensions, settings, role models, accounts, hooks and kit modules of the agents of this machine, for
  owners. Skills, settings and role models can change, each after a review, with servr's own code.
- What comes from a settings or hook file that can't be read shows as not known, and so does an active account that no
  program names. AWS account IDs and more forms of logins and tokens are hidden, and a hidden value can't change.
- No save without a copy of its file first. "Last saves" lists the copies of a file and takes one back after a review.
- The title bar link shows its name in the title bar's ⋯.
