// The personal Light colours control in Preferences (beside Theme under Appearance) and its page-wide root attribute
// follower.

import { MyPreferences, readPreferenceValue } from "@earendil-works/pi-roam/v1/preferences";
import { useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import {
	PreferenceChoice,
	type PreferenceControlProps,
	usePreference,
} from "@earendil-works/pi-roam/v1/web/preferences";
import { useLayoutEffect, useState } from "react";
import { TORCH_LIGHT_ATTR } from "./head-script.ts";
import { messages } from "./messages.ts";
import { LightColours } from "./preferences.ts";
import { type LightColoursValue, rememberChoice, rememberedChoice } from "./remembered-choice.ts";

const DARK_MEDIA = "(prefers-color-scheme: dark)";

/**
 * Keeps `data-torch-light` on `<html>` iff Torch Light is active right now: the person's choice is `"torch"` and the
 * page's effective scheme (`data-color-scheme` from Pi's Theme setting, or the device's `prefers-color-scheme` when
 * Theme is System) is light. Follows live changes to Light colours, Theme, and the device scheme while the page is open.
 */
export function LightColoursHold() {
	const hold = useHeld(MyPreferences, { key: LightColours.name }, CURRENT);
	const current = hold.kind === "ready" ? hold.held.data.current : undefined;
	const [known, setKnown] = useState<LightColoursValue>(rememberedChoice);
	const live = current === undefined ? undefined : readPreferenceValue(LightColours, current);
	if (live !== undefined && live !== known) setKnown(live);
	const choice = live ?? known;
	useLayoutEffect(() => {
		if (live !== undefined) rememberChoice(live);
	}, [live]);
	useLayoutEffect(() => {
		const root = document.documentElement;
		const media = typeof window.matchMedia === "function" ? window.matchMedia(DARK_MEDIA) : null;
		const sync = () => {
			const scheme = root.dataset.colorScheme;
			const dark = scheme === "dark" || (scheme !== "light" && (media?.matches ?? false));
			markTorchLight(choice === "torch" && !dark);
		};
		sync();
		const observer = new MutationObserver(sync);
		observer.observe(root, { attributes: true, attributeFilter: ["data-color-scheme"] });
		media?.addEventListener("change", sync);
		return () => {
			observer.disconnect();
			media?.removeEventListener("change", sync);
			markTorchLight(false);
		};
	}, [choice]);
	return null;
}

/**
 * Sets or clears `data-torch-light`. On a change it writes `data-color-scheme` again with the value it has: the
 * terminals draw with colours they read when that attribute is written, and they may have read them before this change
 * (an open terminal's observer can run first) or, at a change of Light colours alone, not at all.
 */
function markTorchLight(on: boolean): void {
	const root = document.documentElement;
	if (root.hasAttribute(TORCH_LIGHT_ATTR) === on) return;
	root.toggleAttribute(TORCH_LIGHT_ATTR, on);
	const scheme = root.getAttribute("data-color-scheme");
	root.setAttribute("data-color-scheme", scheme ?? "");
	if (scheme === null) root.removeAttribute("data-color-scheme");
}

/** What the preference's hold reads: its current value. */
const CURRENT = ["current"] as const;

/** The light-colours choices, in the order they are offered. */
export const LIGHT_COLOURS = ["torch", "pi"] as const;

/** The Light colours control, for all of this person's pages: Torch or Pi's own, saved at once, a refusal under it. */
export function LightColoursPicker(named: PreferenceControlProps) {
	const [choice, set] = usePreference(LightColours);
	const { t } = useMessages(messages);
	return (
		<PreferenceChoice
			data={{ "data-preference-choice": LightColours.name }}
			onPick={set}
			options={LIGHT_COLOURS.map((value) => ({ value, label: t(value) }))}
			value={choice}
			{...named}
		/>
	);
}
