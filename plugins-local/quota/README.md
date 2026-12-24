# Quota

How much of each AI subscription is left on this Pi's machine: a page with a row for each account, and a link to it in
the title bar that names the worst state. Only an owner sees them.

The rows follow the quota rail of Herdr: the same files, the same accounts in the
same order, the same windows and states. The plugin only reads. It sends no request, renews no login and writes no file.

## What it shows

| State | When |
| --- | --- |
| Normal, Low, Very low | More than 25 % left, 25 % or less, 10 % or less. OpenRouter counts dollars left on a scale of $25. |
| Not available | The reading has no percent, or the reset of the window has passed since. |
| Stale | The reading is older than the lifetime that the rail gives it. After a day the row goes. |
| Error | The last collection of the account failed, or a file of the account cannot be read. |

- No 5-hour window shows, as in the rail.
- The title bar names the first of these that some account has: Very low, Low, Error, Stale, Not available. The rail
  has no such summary, so this order is the plugin's own.
- "Exact times" shows each reset as a time in the reader's zone.

## In the window

`tenant.hc-window` shows the block "Quota" in its left rail: the component `rail-panel` of this plugin, without props. It has the same rows as the page, in the same order. A press on a row opens the page.

- The name of an account has the color of its family: green for Codex and cyan for Google. The others have none. `*` marks the active account.
- A chip is one window. Its fill is what is left: `7d 62%`, `left $17.76`. A sign and a color mark "Low" and "Very low". `n/a` means "Not available".
- After the chips stands the time to the reset of the window with the least left. It shows only while a column is free. "Stale" and "Error" always show.
- The tooltip and the name for a screen reader have each window with its state and its reset.

## Where the numbers come from

All paths are below the home folder of the user that runs the Pi. The server reads them every 45 seconds, while an
owner has a page open.

| Files | For |
| --- | --- |
| `.cache/claude-pi-footer/`: `codex-usage.json`, `copilot-usage.json`, `openrouter-usage.json`, `google-ultra-<login>.json` | The readings |
| `.local/state/tenant-pi/quota-meters/` | The accounts that the owner hides (`codex-account deactivate`) |
| `.pi/profiles/tenant-pi/auth.json`, else `tenant-pi-full` | Only the public key of the Google login, which names its reading |

A link, a second hard link, a file of another user, a file over 64 KiB (`auth.json`: 256 KiB) and a file that is no
JSON object count as unreadable.

## Differences from the rail

- An unreadable file shows as an error of its account. The rail shows no row for it. An unreadable `codex-usage.json`
  gives one row `Codex`, since only that file names the accounts.
- The page gets no period end of a subscription, no count of Copilot requests, no age of a reading and no file name.

## The accounts

`harnesses.ts` holds the list of the accounts in their order. `providers.ts` holds the accounts of the model providers of
Pi.

## Development

`npm run check` of this repository does not format or lint this folder: the root `biome.json` does not include it.
`sh plugins-local/check.sh quota <release folder>` does that in a copy, with the types and the tests. The copy gets its own
`biome.json`, since Biome refuses a second root configuration inside the repository.
