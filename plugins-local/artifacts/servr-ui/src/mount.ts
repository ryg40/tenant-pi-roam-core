// The entry of `artifactr-ui.js`: draws servr's page into a shadow root, so its styles and the Pi's do not meet.

import styles from "roam:styles";
import ArtifactrIndex from "servr:artifactr/ArtifactrIndex.svelte";
import { fromFragment, toFragment } from "servr:artifactr/list.ts";
import { BAND_COUNTS_CONTEXT } from "servr:client/shell.ts";
import { mount, unmount } from "svelte";
import { createSubscriber } from "svelte/reactivity";
import { FRAME } from "./frame-width.ts";
import {
	beginMount,
	dropPictures,
	endMount,
	focusList,
	focusPageLink,
	notifyListChanged,
	RESULT_CONTEXT,
	type ResultContext,
	retryPictures,
	showPictures,
	sources,
} from "./page.ts";
import type { Source } from "./types.ts";

const sheets = new WeakMap<Document, CSSStyleSheet>();

const FOCUSABLE =
	'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])';

export function mountArtifactr(root: ShadowRoot, source: Source, archived: boolean) {
	const doc = root.ownerDocument;
	let sheet = sheets.get(doc);
	if (sheet === undefined) {
		sheet = new CSSStyleSheet();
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
	const mountState = beginMount(root);
	sources.push(source);

	const onScrim = (event: PointerEvent) => {
		const open = frame.querySelector<HTMLDialogElement>("dialog[open]");
		if (open === null) return;
		if (open.classList.contains("confirm")) {
			open.close();
		} else {
			event.preventDefault();
			open.focus({ preventScroll: true });
		}
	};
	const onKeyDown = (event: KeyboardEvent) => {
		const open = frame.querySelector<HTMLDialogElement>("dialog[open]");
		if (open === null) return;
		if (event.key === "Escape") {
			event.preventDefault();
			event.stopPropagation();
			open.close();
			return;
		}
		if (event.key === "Tab") {
			const controls = [...open.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
			if (controls.length === 0) {
				event.preventDefault();
				open.focus({ preventScroll: true });
				return;
			}
			const first = controls[0]!;
			const last = controls.at(-1)!;
			const active = root.activeElement;
			if (event.shiftKey) {
				if (active === first || !open.contains(active)) {
					event.preventDefault();
					last.focus({ preventScroll: true });
				}
			} else if (active === last || !open.contains(active)) {
				event.preventDefault();
				first.focus({ preventScroll: true });
			}
		}
	};
	scrim.addEventListener("pointerdown", onScrim);
	root.addEventListener("keydown", onKeyDown);

	let notifyMarks: (() => void) | undefined;
	const subscribeMarks = createSubscriber((update) => {
		notifyMarks = update;
		return () => {
			notifyMarks = undefined;
		};
	});
	const band = {
		counts: () => {
			subscribeMarks();
			const slugs = source.unopened();
			return slugs === null ? null : { artifactr: { count: slugs.length, label: "", slugs } };
		},
		refresh: () => {},
		sync: () => {},
	};

	const subscribeResult = createSubscriber((update) => source.result.subscribe(update));
	const resultCtx: ResultContext = {
		get current() {
			subscribeResult();
			return source.result.read();
		},
		source,
	};

	const first = source.list(archived, toFragment(fromFragment(source.kept(archived), archived)));
	let page: ReturnType<typeof mount> | undefined;
	if (first.ok) {
		void showPictures(first.value.items);
		page = mount(ArtifactrIndex, {
			target: main,
			props: { first: first.value, archived },
			context: new Map<unknown, unknown>([
				[FRAME, frame],
				[BAND_COUNTS_CONTEXT, band],
				[RESULT_CONTEXT, resultCtx],
			]),
		});
	}

	return {
		listChanged: () => notifyListChanged(),
		marksChanged: () => notifyMarks?.(),
		retryPictures: () => retryPictures(),
		focusList: () => focusList(root),
		focusPageLink: (slug: string, control: "title" | "open") => focusPageLink(root, slug, control),
		unmount: () => {
			endMount(root, mountState);
			if (page !== undefined) void unmount(page);
			scrim.removeEventListener("pointerdown", onScrim);
			root.removeEventListener("keydown", onKeyDown);
			frame.remove();
			sources.splice(sources.indexOf(source), 1);
			if (sources.length === 0) dropPictures();
		},
	};
}
