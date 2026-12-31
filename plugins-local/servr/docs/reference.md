# Reference

Look up the addresses of the pages, how often the plugin reads, its limits, and what leaves the computer.

## Addresses

| In Pi Roam | On servr | Shows |
| --- | --- | --- |
| `/?app=tenant.servr.travelr` | `/travelr` | Travelr |
| `/-/~repos?app=tenant.servr.travelr` | `/travelr/repos` | All repositories |
| `/-/~repo/<name>?app=tenant.servr.travelr` | `/travelr/repos/<name>` | One repository |
| `/-/~initiative/<id>?app=tenant.servr.travelr` | `/travelr/initiatives/<id>` | One initiative |
| `/?app=tenant.servr.walkr` | `/walkr` | The sessions of Walkr |
| `/-/~archive?app=tenant.servr.walkr` | `/walkr` | The archive, which has no address on servr |
| `/-/~session/<id>?app=tenant.servr.walkr` | `/walkr#<id>` | One session |

## How often it reads

| What | Read again |
| --- | --- |
| Travelr | Every 60 seconds while a page shows it, or while another plugin uses [its data](develop.md#the-data-of-travelr-for-other-plugins) |
| The list and the session of Walkr | Every 15 seconds, not while the tab is hidden |
| The number at the link | Every 60 seconds while the tab is visible, and after Walkr accepts something that you send |

After a failed read, the last data of Travelr stays, with its time and the reason. The pause doubles with each failed read, up to 2 minutes. **Try again** reads at once.

## Limits

| Limit | Value |
| --- | --- |
| Time for the program on the computer with the data | 50 seconds |
| Time for a whole call | 65 seconds |
| Size of one answer that you send | 512 KiB |
| Size of what Walkr sends back | 12 MiB for a read, 13 MiB after you send. If a larger session took your answer, only the result shows |
| Earlier sessions in Travelr | 50 for each press |

## What leaves the computer

- **To the computer with the data.** If `remote` is set, the plugin sends its program, its questions, and your answers there over SSH. It does not forward your SSH agent.
- **To the browser.** An owner gets the data of Travelr and the sessions of Walkr. The address, the port, and the page token of Walkr stay on the server.
- **From servr's configuration.** The plugin reads `remote`. An owner's page gets only `publicOrigin`.
- **From an option of a session.** The page of an HTML option runs no script and connects to no other computer. Its links do nothing.

If its storage works, the browser keeps drafts, requests without an answer, the words in **Not in Walkr**, and the theme of Walkr for each person apart. They stay in the browser when you sign out.
