# Send a toast

For the author of a Pi Roam plugin: how your plugin shows, changes, and takes back a toast, and its fields.

Do not report a failure only with a toast. Without the plugin `tenant.toasts`, and after a reload of the page, nobody sees it.

## Declare the slot

A plugin cannot import from another one. Copy this declaration into a `.ts` file of your plugin, for example `toast-slot.ts`. The value of `initial` must stay `[]`.

```ts
import { plugin } from "@earendil-works/pi-roam/v1/web";

export type ToastKind = "new" | "done" | "failed";
export type ToastLink = { readonly path: string; readonly label?: string };
export type ToastSource = { readonly name: string; readonly icon: string };

export type Toast = {
	readonly id: string;
	readonly source: ToastSource;
	readonly title: string;
	readonly body?: string;
	readonly kind: ToastKind;
	readonly tag?: string;
	readonly link?: ToastLink;
};

export const ToastItems = plugin("tenant.toasts").pageSlot<readonly Toast[]>("items", { initial: [] });
```

## Show, change, and take back

All plugins share the slot. So always give a function that changes only your own toasts:

```tsx
import { homePath, plugin, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { type Toast, ToastItems } from "./toast-slot.ts";

const ArtifactsApp = plugin("tenant.artifacts").app("stored-pages");

export function useArtifactToasts() {
	const [, setToasts] = usePageSlot(ToastItems);
	const notify = (slug: string, title: string) => {
		const next: Toast = {
			id: `artifacts:${slug}`,
			source: { name: "Artifactr", icon: "description" },
			title,
			kind: "new",
			link: { path: homePath(["~page", slug], ArtifactsApp) },
		};
		setToasts((now) => [...now.filter((one) => one.id !== next.id), next]);
	};
	const withdraw = (id: string) => setToasts((now) => now.filter((one) => one.id !== id));
	return { notify, withdraw };
}
```

- **Change.** Send the same `id` with other values. A toast that shows stays in its place, and its time starts again. One that waits keeps [its time to wait](../README.md#how-long-a-toast-stays), unless it becomes `failed`.
- **Take back.** Remove the toast from the slot. You can send its `id` again.
- **After a close.** When the person closes the toast, opens its link, or its time is over, its `id` shows nothing until the page loads again. The same holds for one that waited too long. The plugin remembers the last 500 of these. So give a new attempt a new `id`.
- **After a reload.** The slot is empty. Send again what still counts.

## Fields

| Field | Needed | Holds |
| --- | --- | --- |
| `id` | Yes | A text that starts with the name of your plugin, such as `artifacts:release-notes`. An empty one shows nothing |
| `source.name` | Yes | Your name. It shows in capitals on the top line, such as `ARTIFACTR · NEW` |
| `source.icon` | Yes | `description`, `how_to_vote`, `info`, `check`, `error`, or `warning`. Another name gives `info` |
| `title` | Yes | The main text, two lines at most. The tooltip has all of it |
| `body` | No | One line below the title |
| `kind` | Yes | `new`, `done`, or `failed`. It sets the color and [the time](../README.md#how-long-a-toast-stays). A screen reader says `failed` at once, also while the toast waits, and the others when it is free |
| `tag` | No | A short word in the place of the kind, such as `WALKR · WAITING` |
| `link.path` | With `link` | The address of a page of Pi Roam, from `homePath` or `useLinks`, not of a file or of `/x/`. With an address of another site, the toast has no button |
| `link.label` | No | The text of the button. Without it, **Open** |

## Work on the plugin of the toasts

`sh plugins-local/check.sh toasts <release>` checks and tests `tenant.toasts` against a local release. Keep these points:

- Without a toast, the plugin has no timer, no listener on the page, and no element with a size.
- A reload of the plugin keeps the toasts and their time.
- Toasts stand below `header[data-title-bar]` or `[data-corner-button]`, and beside the right rail of `tenant.hc-window` (`[data-hc-right-rail]`). If less than `15rem` is left beside the rail, they cover it.
- With reduced motion, toasts fade in place.
