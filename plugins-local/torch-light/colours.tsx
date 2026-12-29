// The personal Light colours and Dark colours controls in Preferences (beside Theme under Appearance) and their
// page-wide root attribute follower.

import { MyPreferences, readPreferenceValue } from "@earendil-works/pi-roam/v1/preferences";
import { useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import {
	PreferenceChoice,
	type PreferenceControlProps,
	usePreference,
} from "@earendil-works/pi-roam/v1/web/preferences";
import { useLayoutEffect, useState } from "react";
import {
	TORCH_ATTRS,
	TORCH_BAR_COLOR,
	TORCH_BAR_COLOR_ATTR,
	TORCH_PAGES_ATTR,
	TORCH_START_ATTR,
} from "./head-script.ts";
import { messages } from "./messages.ts";
import { type ColoursValue, DarkColours, LightColours } from "./preferences.ts";
import { rememberChoice, rememberedChoice, type Scheme } from "./remembered-choice.ts";

const DARK_MEDIA = "(prefers-color-scheme: dark)";

/** The preference that holds the choice of each scheme. */
const PREFERENCES = { light: LightColours, dark: DarkColours } as const;

/**
 * Keeps `data-torch-light` or `data-torch-dark` on `<html>` iff that theme is active right now: the page's effective
 * scheme (`data-color-scheme` from Pi's Theme setting, or the device's `prefers-color-scheme` when Theme is System) has
 * the choice `"torch"`, with the colour of the browser's own bar; and `data-torch-pages` while the light choice is. Follows live changes to both choices, Theme, and the device scheme while the page is open.
 */
export function ColoursHold() {
	const light = useChoice("light");
	const dark = useChoice("dark");
	useLayoutEffect(() => {
		const root = document.documentElement;
		const media = typeof window.matchMedia === "function" ? window.matchMedia(DARK_MEDIA) : null;
		const sync = () => {
			const scheme = root.dataset.colorScheme;
			const isDark = scheme === "dark" || (scheme !== "light" && (media?.matches ?? false));
			const active = isDark ? "dark" : "light";
			const isTorch = (isDark ? dark : light) === "torch";
			markTorch(isTorch ? active : undefined);
			showBarColor(isTorch);
		};
		sync();
		const observer = new MutationObserver(sync);
		observer.observe(root, { attributes: true, attributeFilter: ["data-color-scheme"] });
		media?.addEventListener("change", sync);
		return () => {
			observer.disconnect();
			media?.removeEventListener("change", sync);
			markTorch(undefined);
			showBarColor(false);
		};
	}, [light, dark]);
	useLayoutEffect(() => {
		const root = document.documentElement;
		root.toggleAttribute(TORCH_PAGES_ATTR, light === "torch");
		return () => root.removeAttribute(TORCH_PAGES_ATTR);
	}, [light]);
	useLayoutEffect(endStart, []);
	return null;
}

/**
 * Removes `data-torch-start` as soon as the frame shows a decided page, so that a later wait never gets the light ground.
 * Pi's frame names what it shows in `data-frame`. This hold can come before or after that decision: it looks at once, and
 * waits only while the frame still loads.
 */
function endStart(): (() => void) | undefined {
	const root = document.documentElement;
	if (!root.hasAttribute(TORCH_START_ATTR)) return undefined;
	const observer = new MutationObserver(end);
	function end(): void {
		if (document.querySelector('[data-frame="loading"]') !== null) return;
		observer.disconnect();
		root.removeAttribute(TORCH_START_ATTR);
	}
	observer.observe(document.body, { subtree: true, attributeFilter: ["data-frame"] });
	end();
	return () => observer.disconnect();
}

/** The person's choice for `scheme`: what this browser remembers until the preference answers, then its live value. */
function useChoice(scheme: Scheme): ColoursValue {
	const preference = PREFERENCES[scheme];
	const hold = useHeld(MyPreferences, { key: preference.name }, CURRENT);
	const current = hold.kind === "ready" ? hold.held.data.current : undefined;
	const [known, setKnown] = useState<ColoursValue>(() => rememberedChoice(scheme));
	const live = current === undefined ? undefined : readPreferenceValue(preference, current);
	if (live !== undefined && live !== known) setKnown(live);
	useLayoutEffect(() => {
		if (live !== undefined) rememberChoice(scheme, live);
	}, [live, scheme]);
	return live ?? known;
}

/**
 * Clears the Torch attribute that does not count, then sets the one of `scheme`, so the page never has both; clears both
 * for `undefined`. On a change it writes `data-color-scheme` again with the value it has: the terminals draw with colours
 * they read when that attribute is written, and they may have read them before this change (an open terminal's observer
 * can run first) or, at a change of a colour choice alone, not at all.
 */
function markTorch(scheme: Scheme | undefined): void {
	const root = document.documentElement;
	const isMarked = (each: Scheme) => root.hasAttribute(TORCH_ATTRS[each]) === (each === scheme);
	if (isMarked("light") && isMarked("dark")) return;
	if (scheme !== "light") root.removeAttribute(TORCH_ATTRS.light);
	if (scheme !== "dark") root.removeAttribute(TORCH_ATTRS.dark);
	if (scheme !== undefined) root.setAttribute(TORCH_ATTRS[scheme], "");
	const colorScheme = root.getAttribute("data-color-scheme");
	root.setAttribute("data-color-scheme", colorScheme ?? "");
	if (colorScheme === null) root.removeAttribute("data-color-scheme");
}

/**
 * Gives the browser's own bar the colour of the band while `isTorch`, else leaves it to Pi's tags. At a change of Theme Pi
 * writes `data-color-scheme` and can put a tag of its own first (`theme.tsx`); this runs after that write, before the next
 * paint, and takes the first place back.
 */
function showBarColor(isTorch: boolean): void {
	const kept = document.head.querySelector<HTMLMetaElement>(`meta[${TORCH_BAR_COLOR_ATTR}]`);
	if (!isTorch) {
		kept?.remove();
		return;
	}
	const color = kept ?? document.createElement("meta");
	if (kept === null) {
		color.name = "theme-color";
		color.content = TORCH_BAR_COLOR;
		color.setAttribute(TORCH_BAR_COLOR_ATTR, "");
	}
	if (document.head.firstElementChild !== color) document.head.prepend(color);
}

/** What a preference's hold reads: its current value. */
const CURRENT = ["current"] as const;

/** The colour choices, in the order they are offered. */
const COLOURS = ["torch", "pi"] as const;

/** The Light colours control, for all of this person's pages. */
export function LightColoursPicker(named: PreferenceControlProps) {
	return <ColoursPicker named={named} scheme="light" />;
}

/** The Dark colours control, for all of this person's pages. */
export function DarkColoursPicker(named: PreferenceControlProps) {
	return <ColoursPicker named={named} scheme="dark" />;
}

/** Torch or Pi's own for one scheme, saved at once, a refusal under it. */
function ColoursPicker({ named, scheme }: { readonly named: PreferenceControlProps; readonly scheme: Scheme }) {
	const preference = PREFERENCES[scheme];
	const [choice, set] = usePreference(preference);
	const { t } = useMessages(messages);
	return (
		<PreferenceChoice
			data={{ "data-preference-choice": preference.name }}
			onPick={set}
			options={COLOURS.map((value) => ({ value, label: t(value) }))}
			value={choice}
			{...named}
		/>
	);
}
