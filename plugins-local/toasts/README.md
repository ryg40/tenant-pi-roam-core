# Toasts

Shows notifications from other plugins at the top right of every page in Pi Roam. This plugin knows no other plugin: senders pass plain toast data through one page slot.

## Behavior

- **Place:** portalled to `document.body` on `--semantic-number-layer-overlay`, below the title bar or full-screen corner button, and left of a visible right rail (`[data-hc-right-rail]`, whether open or folded, keeping the folded toggle strip and its badge clear; when less than 15rem remains beside the rail, the stack lies over it). While a pointer press is in progress on a toast, the stack stays in place until after the click so folding an overlaid rail cannot move a button away under the pointer. New toasts enter on top; at most three show at once.
- **Failures and waiting:** a new `failed` toast shows at once, displacing the oldest shown non-failure that is not under the pointer, focused, or being swiped (else the oldest eligible failure) into the waiting queue until a slot frees up. If all three shown toasts are in use (hovered, focused, or swiped), the new failure waits at the front of the queue until a slot frees up (releasing hover or focus alone does not displace a shown toast). While toasts wait, a text line below the stack shows the count (`"2 more"`). Queued `new` and `done` toasts drop after 60 seconds; failures never drop.
- **Time:** `new` toasts close after 12 seconds and `done` toasts after 6 seconds; `failed` toasts stay until closed. Both shown countdowns and the 60-second waiting timer run on monotonic time (`performance.now()`) and pause while the pointer or keyboard focus is on the toasts, while a toast is dragged, or while the browser tab is hidden. On Windows, `performance.now()` can keep advancing during system sleep, so a timed toast shown or waiting in a foreground tab may close when the computer wakes.
- **Identity and reload:** each toast carries a non-empty `id` starting with the sender's name (for example `"artifacts:release-notes"`). Sending the same `id` updates an active toast in place; removing it from the slot withdraws it without closing its `id`. Closing a toast — by the person, by timeout, or by dropping after 60 seconds in the waiting queue — suppresses that `id` until the page loads again (up to the last 500 closed ids; older ones roll off after 500), so a new attempt needs a new `id`. Slots are not stored: after a page reload, all toasts (including open failures) are gone and senders must emit anything still relevant again. Without this plugin installed, toasts written to the slot show nowhere, so senders must not rely on toasts alone to report a failure. Across a plugin apply, shown toasts stay in place without re-entering, re-announcing, or resetting their remaining time.
- **Motion:** CSS transitions on `transform` and `opacity` only (`400ms ease`, no keyframes) so mid-flight updates and exits turn around cleanly. Cards enter and exit at the right edge, toasts below glide up when one leaves, and swiping right closes a card by distance or flick speed. Under `prefers-reduced-motion: reduce`, cards fade in place.
- **Accessibility:** toasts never take focus. `new` and `done` toasts announce politely (`<output aria-live="polite">`), and each new `failed` toast announces once at once (`role="alert"`), including waiting failures and escalations with unchanged text, without repeating when promoted. `Tab` reaches the action link and Close button in normal order. Closing by Close, `Escape` (key repeat ignored so a held `Escape` closes one toast), or swipe moves focus to the next toast or back to the prior element (or blurs if the prior element cannot take focus). Any mouse press on Open keeps focus where it was; plain click or `Enter` on Open lets the opened page decide focus, while `Ctrl`/`Cmd`/`Shift`+`Enter` or middle button on a focused Open hands focus to the next toast or back to where it was.
- **Idle and active cost:** when no toast is shown, the plugin runs no timers, attaches no DOM, `window`, or `navigation` listeners, never re-renders on navigation, and renders no sized element. While shown, it observes only the text size of the root element, the title bar, corner button, right rail, and their shallow structural parents (never `subtree` or the whole page).

## Sending toasts from another plugin

Declare the page slot `"items"` under `"tenant.toasts"` in a `.ts` file of your plugin (for example `toast-slot.ts`), with the exact `initial` value `[]`:

```ts
import { plugin } from "@earendil-works/pi-roam/v1/web";

export type ToastKind = "new" | "done" | "failed";

export type ToastLink = {
	readonly path: string;
	readonly label?: string;
};

export type ToastSource = {
	readonly name: string;
	readonly icon: string;
};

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

Add, update, or withdraw a toast with a functional updater so multiple plugins share the slot without overwriting each other. Build `link.path` with `homePath` or `useLinks` so it names a page of Pi Roam:

```tsx
import { homePath, plugin, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { type Toast, ToastItems } from "./toast-slot.ts";

const ArtifactsApp = plugin("tenant.artifacts").app("stored-pages");

export function useArtifactToasts() {
	const [, setToasts] = usePageSlot(ToastItems);

	const notify = (slug: string, title: string, repo: string) => {
		const next: Toast = {
			id: `artifacts:${slug}`,
			source: { name: "Artifactr", icon: "description" },
			title,
			body: repo,
			kind: "new",
			link: { path: homePath(["~page", slug], ArtifactsApp), label: "Open" },
		};
		setToasts((now) => [...now.filter((one) => one.id !== next.id), next]);
	};

	const withdraw = (id: string) => {
		setToasts((now) => now.filter((one) => one.id !== id));
	};

	return { notify, withdraw };
}
```

### Fields

| Field | Meaning |
| --- | --- |
| `id` | Non-empty id starting with the sender's name (for example `"artifacts:release-notes"`). Reusing an active id updates that toast in place. Closed ids (by user, timeout, or 60 s waiting expiry) stay suppressed until the page loads again (last 500 kept), so a new attempt needs a new id. |
| `source.name` | Shown in capitals on the eyebrow line (for example `"Artifactr"` -> `ARTIFACTR · NEW`). |
| `source.icon` | Supported names: `"description"`, `"how_to_vote"`, `"info"`, `"check"`, `"error"`, `"warning"`. Unknown names fall back to `"info"`. |
| `title` | Main bold line (clamped to two lines, full text in its tooltip). |
| `body` | Optional second line under the title (single line with ellipsis). |
| `kind` | `"new"` (12 s, information accent), `"done"` (6 s, positive accent), or `"failed"` (stays until closed, negative accent, assertive announcement). |
| `tag` | Optional short word after the source name on the eyebrow line (for example `"Waiting"` -> `WALKR · WAITING`). Defaults to `kind`. |
| `link` | Optional in-page destination: `path` must be the address of a page of Pi Roam (starting with `/` on the current origin, built with `homePath` or `useLinks`, never an asset or `/x/` endpoint). `label` defaults to `"Open"`. |

## Development

`sh plugins-local/check.sh toasts <release folder>` checks and tests the plugin in a copy.
