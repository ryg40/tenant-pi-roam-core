// The entry of `configuratr-ui.js`: draws servr's Configuratr page into a shadow root, so its styles and the Pi's do
// not meet.

import styles from "roam:styles";
import Configuratr from "servr:configuratr/Configuratr.svelte";
import { mount, unmount } from "svelte";
import { FRAME } from "./frame-width.svelte.ts";
import { MOUNT, type MountState } from "./page.ts";
import type { ExtraData, InventoryData, Source } from "./types.ts";

/** One constructed stylesheet per owning document so adopting across jsdom/iframe documents never throws. */
const sheets = new WeakMap<Document, CSSStyleSheet>();

const FOCUSABLE =
	'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

export function mountConfiguratr(
	root: ShadowRoot,
	source: Source,
	first: InventoryData,
	extra: ExtraData,
	initialSection: string | null,
	marked?: unknown,
) {
	const doc = root.ownerDocument;
	let sheet = sheets.get(doc);
	if (sheet === undefined) {
		const SheetCtor = doc.defaultView?.CSSStyleSheet ?? CSSStyleSheet;
		sheet = new SheetCtor();
		sheet.replaceSync(styles);
		sheets.set(doc, sheet);
	}
	root.adoptedStyleSheets = [sheet];
	const frame = document.createElement("div");
	frame.className = "frame";
	const scroll = document.createElement("div");
	scroll.className = "scroll";
	const main = document.createElement("div");
	main.className = "shell-main";
	const scrim = document.createElement("div");
	scrim.className = "scrim";
	scroll.append(main);
	frame.append(scroll, scrim);
	root.append(frame);

	const state: MountState = { source, initialSection, marked };

	const openModal = () => frame.querySelector<HTMLDialogElement>(".cfm-sheet.cfm-modal[open]");

	const closeModal = () => {
		const open = openModal();
		if (open === null) return;
		open.dispatchEvent(new Event("cancel", { cancelable: true }));
	};

	const onScrim = (event: PointerEvent) => {
		if (openModal() === null) return;
		event.preventDefault();
		closeModal();
	};

	const onKeyDown = (event: KeyboardEvent) => {
		const open = openModal();
		if (open === null) return;
		if (event.key === "Escape") {
			event.preventDefault();
			event.stopPropagation();
			closeModal();
			return;
		}
		// Keep Tab cycling inside the in-frame modal sheet so keyboard focus never escapes behind the scrim.
		if (event.key === "Tab") {
			const items = [...open.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
			if (items.length === 0) {
				event.preventDefault();
				open.focus({ preventScroll: true });
				return;
			}
			const firstEl = items[0]!;
			const lastEl = items[items.length - 1]!;
			const active = root.activeElement;
			if (event.shiftKey) {
				if (active === firstEl || !open.contains(active)) {
					event.preventDefault();
					lastEl.focus({ preventScroll: true });
				}
			} else if (active === lastEl || !open.contains(active)) {
				event.preventDefault();
				firstEl.focus({ preventScroll: true });
			}
		}
	};

	// Keep in-page anchors (#settings, #skills, #x-...) inside the shadow root instead of changing Pi Roam's address.
	const onAnchor = (event: Event) => {
		const mouse = event as MouseEvent;
		if (mouse.button !== 0 || mouse.ctrlKey || mouse.metaKey || mouse.altKey || mouse.shiftKey) return;
		const link = event.composedPath().find((each) => each instanceof HTMLAnchorElement);
		if (link === undefined) return;
		const href = link.getAttribute("href");
		if (href === null || !href.startsWith("#")) return;
		mouse.preventDefault();
		let id: string;
		try {
			id = decodeURIComponent(href.slice(1));
		} catch {
			return;
		}
		state.reveal?.(id);
	};

	scrim.addEventListener("pointerdown", onScrim);
	root.addEventListener("keydown", onKeyDown);
	root.addEventListener("click", onAnchor);

	const page = mount(Configuratr, {
		target: main,
		props: { first, extra },
		context: new Map<unknown, unknown>([
			[FRAME, frame],
			[MOUNT, state],
		]),
	});

	return {
		update: (data: InventoryData, nextExtra: ExtraData, goodRead = true) => state.update?.(data, nextExtra, goodRead),
		reveal: (id: string) => state.reveal?.(id),
		unmount: () => {
			void unmount(page);
			scrim.removeEventListener("pointerdown", onScrim);
			root.removeEventListener("keydown", onKeyDown);
			root.removeEventListener("click", onAnchor);
			frame.remove();
		},
	};
}
