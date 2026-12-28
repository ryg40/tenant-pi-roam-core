## [0.1.0]

### Added

- Page-wide toast presenter (`tenant.toasts`) driven by the `tenant.toasts.items` page slot.
- Top-right stack portalled to `document.body` on `--semantic-number-layer-overlay`, below the title bar or corner button and left of any visible right rail (open or folded, holding position across a press through the click that follows), newest on top, up to three visible with waiting count and immediate failure displacement that never pushes away an in-use toast.
- Monotonic timers (`performance.now()`) for shown toasts (`new` 12 s, `done` 6 s, `failed` persistent) and 60 s waiting expiry for non-failed toasts, all paused on pointer hover, keyboard focus, swipe, and hidden tabs, 500-id closed ring until reload, zero listeners or renders at rest, and reload continuity across plugin applies.
- CSS transitions (`400ms ease` on `transform` and `opacity`, fade-only under reduced motion), smooth reflow when a card leaves, and swipe-to-dismiss by distance or velocity.
- Focus-safe controls: Close, non-repeating `Escape`, swipe, and modified/middle Open hand focus to the next toast or prior element (blurring if it cannot take focus), while plain Open lets the opened page decide; non-clobbering polite and assertive live regions announcing each new failure once (including waiting failures and same-text escalations) and same-origin link navigation.
