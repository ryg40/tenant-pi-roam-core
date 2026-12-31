# Show your plugin in the window

This page is for the author of a Pi Roam plugin. It says how a page of your plugin shows in the window, and lists the slots, marks, and components that plugins share with it.

| You want to | Read |
| --- | --- |
| Show your page beside a terminal | [Your page in the window](#your-page-in-the-window) |
| Link to a terminal | [Link to the window](#link-to-the-window) |
| Show a count at your page | [Show a count](#show-a-count) |
| Add a block to the left rail | [Parts of the left rail](#parts-of-the-left-rail) |
| Change a plugin whose page the window shows | [Marks that the window reads](#marks-that-the-window-reads) |

A plugin cannot import from another one. Copy the declaration that a section names, and change both together.

## Your page in the window

Each app of a plugin `tenant.*` is in the right rail and opens in the window. No setting is needed. The window takes your app from the registry `Apps` and draws its component with a route of its own (`useHostedRoute`), not in a frame. So your page shares the connection, the sign-in, and the commands.

- **Width.** The page must fit from 320 px. Its box has a height, scrolls by itself, and is a container for queries of its width.
- **Folded pages stay mounted.** So "mounted" does not mean that your page shows.
- **Steps by itself.** A page that goes somewhere without a press, such as after an answer, or that listens for keys, must do so only while the panel around it (`data-hc-beside`) has the mark `data-hc-beside-used`. The person can be typing in a terminal. `isInUse` in `hold.ts` of `tenant.hc-start` is an example.
- **Links.** A link to a page that opens in the window stays in the panel. A link to a live terminal goes to that terminal.
- **Errors.** When your page throws, a line stands in its place, and the terminals go on.

An app whose id ends in `.window`, `.team`, `.terminal`, or `.recording` opens only on its own (`beside.ts`). Two views of one terminal on a page would take its keys and its size from each other.

Only the apps in the list `PAGES` of `beside.ts` can stand beside a coordinator.

### Your button in the head of the panel

The named context `head-place` (`head-place.ts`) gives your page an element in the head of the panel. The pages of servr put **Open in the browser** there.

### Mark your link in the title bar

The page slot `beside-shown` (`hold.ts`) has the id of the app that shows in the panel, or `null`. Read it to mark your link as the current page. The address does not tell it, because it keeps the page while the panel is hidden.

## Link to the window

`windowPath` in `hold.ts` makes the address of a terminal. [The addresses](reference.md#addresses) are in the reference.

## Show a count

Write your count into the page slot `page-counts`, under the id of your app. Change only your own key.

```ts
const PageCounts = plugin("tenant.hc-window").pageSlot<Readonly<Record<string, { count: number; label: string }>>>(
	"page-counts",
	{ initial: {} },
);
slotOf(host, PageCounts).set((now) => ({ ...now, [app]: { count: 3, label: "3 new pages" } }));
```

`label` is the text for a screen reader. The rail shows only a whole number above 0, and "99+" for more than 99. A folded section and a folded rail show the sum. Pages under **Inactive** do not count.

The page slot `pages-in-rail` says whether the right rail is on the page. `tenant.bar` reads it, and then shows no button **Pages**.

## Take your page out of the lists

While your page has nothing to show on this Pi, write `true` into the page slot `pages-without-entry`, under the id of your app. The window then leaves the page out of the right rail and out of **Edit Pages**. Its address still opens it. Change only your own key, and remove it when the page has something to show.

## Parts of the left rail

The rail draws these components by their names (`rail-contracts.ts`). Without the plugin, the part and its switch are not there. While the person uses a part, no terminal gets the focus.

| Component | Props | Place |
| --- | --- | --- |
| `tenant.hc-window`, `rail-prompts` | None | At the bottom, switch **Prompts**. Your plugin can fill it, as `tenant.useful-prompts` does |
| `tenant.quota`, `rail-panel` | None | At the bottom, switch **Quota** |
| `tenant.hc-machines`, `rail-panel` | None | Below the spaces, switch **Hosts** |
| `tenant.hc-agents`, `rail-panel` | `onUse(address)` | Below the spaces, switch **Agents** |
| `tenant.hc-roles`, `rail-panel` | `space` | At the bottom, for the chosen space |
| `tenant.hc-roles`, `rail-start` | `space` | At the chosen space. The element with `data-hc-roles-rail="buttons"` stands in its row, and the one with `"line"` below it |
| `tenant.hc-roles`, `rail-tokens` | `space` | Below each space |

`space` is the id of the space, with its machine before it for another machine, such as `laptop/s1`.

## Marks that the window reads

A change of one of these in its plugin breaks the window.

| Mark or name | Plugin | What the window does with it |
| --- | --- | --- |
| `data-hc-inbox`, `data-hc-terminal-link=""`, `data-hc-thread-head`, `--head-size` | `tenant.hc-chat` | Hides the inbox, the button to the terminal, and from 48rem the head of a chat (`pane-view.module.css`) |
| The address `~list` | `tenant.hc-chat` | Knows that it names the list of the chats, and no terminal |
| `data-hc-message` | `tenant.hc-chat` | Finds the message box |
| `data-hc-terminal-head` | `tenant.hc-terminal` | Hides the head of a terminal |
| `data-hc-terminal`, `data-hc-terminal-state`, `data-hc-terminal-cut-off`, the event `hc-terminal-cut-off` | `tenant.hc-terminal` | Knows where the keys go, and when input may be missing |
| The event `hc-terminal-menu` | `tenant.hc-terminal` | Opens the menu with Copy and Paste (`pane-menu.tsx`) |
| The component `dialog`, the slot `last-choice` | `tenant.hc-start` | Starts, renames, and closes (`start-dialog.ts`) |
| The component `split-page`, the address `~page/<slug>` | `tenant.artifacts` | Draws a stored page (`stored-page.ts`) |
| The addresses `~folder/<path>`, `~remote/<machine>/<path>`, `~choose` | `tenant.notes`, the first one also `tenant.todos` | Opens the notes or the list of a folder (`pages.ts`) |
| `data-pane-solo`, `data-pane-tab`, `data-pane-group-menu`, `data-share`, `data-direction` | The pane layout of Pi Roam | Gives the title its room, and hides covered views (`desk.tsx`, `desk.module.css`) |

Other plugins read the window in the same way:

- `tenant.artifacts` knows the address `~artifact/<slug>` (its `hold.ts`).
- `tenant.owner-tasks` reads `~beside`, `~half`, and `~artifact` (its `worker-route.ts`).
- The list of the spaces is the object `window`, version 3. The object `followed`, version 2, is for other plugins of this Pi. Both report an agent with an error as `failed`. A plugin that reads one of them needs a copy of its contract from the same build.

Inside an element with `data-hc-pane`, a terminal takes no focus and no stray key by itself. `keyboard.ts` gives the keys to the terminal that the person chose.
