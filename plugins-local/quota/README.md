# Quota

How much of each AI subscription is left, for the accounts whose use tenant-pi reads on the computer of the Pi. Only an owner sees it. The plugin only reads files: it sends no request, renews no login, and writes nothing.

## Look at the quota

- **The page.** Open `/?app=tenant.quota.quota`, or press **Quota** in the title bar. While nothing is low, [`tenant.bar` can put it elsewhere](../bar/README.md#find-an-entry).
- **In the window of hc.** The block **Quota** in the left rail has the same accounts.

The entry in the title bar names the first of these states that an account has: **Very low**, **Low**, **Error**, **Stale**, **Not available**.

| State | Meaning |
| --- | --- |
| **Low** | 25% or less is left. For OpenRouter, $6.25 or less, because $25 fills its meter |
| **Very low** | 10% or less is left. For OpenRouter, $2.50 or less |
| **Not available** | The reading has no number, or the window was reset after the reading |
| **Stale** | The reading is too old. The limit depends on the service, from about 3 minutes to 2 hours. After a day, the account goes away |
| **Error** | The last reading of the account failed, or a file of it cannot be read |

A window is the time for which a limit counts, such as `7d`. The page leaves out windows of 5 hours. **No metered quota** means that a Copilot plan has no limit. **Exact times** uses your time zone. In the rail, the fill of a chip is what is left, `n/a` means **Not available**, and `*` marks the active account.

## When an account is missing

The page shows only what other programs wrote in the last day. The status lines of the kit [tenant-pi](https://github.com/ryg40/tenant-pi-core) write these files. If the page says **No quota reading**, start Pi with that kit. Before the first reading, **Quota** has no entry in the title bar and no block in the rail.

`codex-account deactivate <slot>` of tenant-pi hides a Codex account, and `codex-account activate <slot>` shows it again. For the accounts 1 to 3, the page looks at the file `codex-<slot>.json` in `quota-meters`. Without the file, the account shows. It is hidden in these cases:

- The file holds something other than `{"enabled":true}`, or is larger than 1 KiB. Spaces and line breaks do not matter.
- The file is a link, has a second hard link, belongs to another user, or has a mode other than `600` or `400`.
- Your home folder, or a folder on the way from there to `quota-meters`, is a link, belongs to another user, or lets another user write to it.

## The files that it reads

The paths are in the home folder of the user that runs the Pi. The server reads them every 45 seconds while an owner has a page of Pi Roam open.

| Files | For |
| --- | --- |
| `.cache/claude-pi-footer/`: `codex-usage.json`, `copilot-usage.json`, `openrouter-usage.json`, `google-ultra-<login>.json` | The readings |
| `.local/state/tenant-pi/quota-meters/` | The accounts that you hide |
| `.pi/profiles/tenant-pi/auth.json`, or the one of `tenant-pi-full` when there is no `tenant-pi` | The public key of the Google login. `<login>` is the start of a hash of it, not your mail address |

A reading or `auth.json` counts as one that cannot be read when it is a link, has a second hard link, belongs to another user, or is no JSON object. The limit is 64 KiB for a reading, and 256 KiB for `auth.json`.

The page gets the names of the accounts and plans, the numbers, the states, and the resets. No token, mail address, or account ID leaves the server.

## Work on the plugin

`sh plugins-local/check.sh quota <release>` checks and tests the plugin against a local release. `harnesses.ts` has the accounts in their order, and `providers.ts` reads those of the model providers of Pi.
