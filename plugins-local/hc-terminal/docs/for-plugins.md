# Use the terminal from another plugin

This page is for the author of a Pi Roam plugin that links to a terminal or shows one. A plugin cannot import from another one, so copy the declarations, and change both together.

## Link to a terminal

```ts
const linkHref = useLinkHref();
const href = linkHref(homePath(address.split("/"), plugin("tenant.hc-terminal").app("terminal")));
```

`address` is the address from `hc`, such as `t7` or `laptop/t7`.

## Show the terminals below a chat

The component `drawer` shows the agent's terminal and the shells of its project. `drawer.ts` declares it. Find it with `useComponent`, and place it after the chat in a flex column of full height.

| Property | Value |
| --- | --- |
| `space` | The ID of the space, with its computer for a remote one |
| `agent`, optional | `address` and `created` of the live agent |
| `shells` | `address`, `created`, and `name` of each live shell of that space and computer |

`created` is `created_ms` of `hc`. When the agent ends, omit `agent`. But while the live list is missing, or has no terminal of the agent's remote computer, keep the last agent and shells.

## Show terminals side by side

Put each terminal into an element with `data-hc-pane`. This element owns the keyboard, as `tenant.hc-window` does it. Inside it:

- The terminal takes no focus by itself. If the element has the focus when the terminal starts, the field of the terminal gets it.
- A key that you press while nothing has the focus is not typed.
- A key of a command of your page goes to the command.
- `data-hc-created` on the element, with `created_ms` of `hc`, stops the page from showing an earlier terminal with the same address.

## Marks and events

| Name | Meaning |
| --- | --- |
| `data-hc-terminal` | The page of a terminal, with its address |
| `data-hc-terminal-state` | `connecting`, `live`, `page-lost`, `link-lost`, `ended`, `gone`, `refused`, or `failed` |
| `data-hc-terminal-cut-off` | Input may be missing. The mark goes away when the person chooses the terminal, but the input stays lost |
| `data-hc-terminal-head` | The line with the link to all terminals, the address, and the title. Your page can hide it with CSS |
| The event `hc-terminal-cut-off` | The field sends it when input may be missing, or when another terminal took the address, so that your page can take the keyboard away |
| The event `hc-terminal-menu` | A right click. Its `detail` has the point `x` and `y`, and the functions `copy` and `paste`. `copy` is `undefined` without a selection |

The terminal takes keys when its state is `live` and it has no `data-hc-terminal-cut-off`. Both marks change in the same moment as the terminal.

To show a menu of your own, cancel `hc-terminal-menu`. `terminal-menu.tsx` declares the event.
