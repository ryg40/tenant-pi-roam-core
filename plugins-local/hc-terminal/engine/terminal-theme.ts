// A terminal's colours from the page's look, and a watch on what changes them (the person's theme, device's scheme).
// Elanor's colours are `oklch(…)`, which a browser keeps in computed styles: they are read in every form it gives.

import { oklchToRgb } from "./color-space.ts";
import type { PageColors } from "./terminal-palette.ts";

/** The page's colours in `root`, where a terminal's rows are: its text and its canvas, resolved now. */
export function pageColorsOf(root: ShadowRoot): PageColors {
	return {
		foreground: cssColor(root, "--semantic-color-text-primary"),
		background: cssColor(root, "--semantic-color-background-canvas"),
	};
}

/** Calls `changed` whenever the page's colours may have changed (the chrome's `data-color-scheme`, the device's scheme). */
export function watchTheme(changed: () => void): () => void {
	const scheme = matchMedia("(prefers-color-scheme: dark)");
	const root = new MutationObserver(changed);
	root.observe(document.documentElement, { attributes: true, attributeFilter: ["data-color-scheme"] });
	scheme.addEventListener("change", changed);
	return () => {
		root.disconnect();
		scheme.removeEventListener("change", changed);
	};
}

/** CSS custom property `property` in `root` as 0xRRGGBB, resolved by the browser (black when it isn't a colour). */
function cssColor(root: ShadowRoot, property: string): number {
	const probe = document.createElement("span");
	probe.style.color = `var(${property})`;
	probe.style.display = "none";
	root.append(probe);
	const resolved = getComputedStyle(probe).color;
	probe.remove();
	return colorNumber(resolved);
}

/** A number of a computed colour: a percentage as a fraction of `whole`, else as it is. */
const NUMBER = String.raw`(-?[\d.]+(?:e-?\d+)?)(%?)`;

const RGB = new RegExp(String.raw`^rgba?\(\s*${NUMBER}[,\s]+${NUMBER}[,\s]+${NUMBER}`);

const SRGB = new RegExp(String.raw`^color\(srgb\s+${NUMBER}\s+${NUMBER}\s+${NUMBER}`);

const OKLCH = new RegExp(String.raw`^oklch\(\s*${NUMBER}\s+${NUMBER}\s+(?:${NUMBER}(?:deg)?|none)`);

const OKLAB = new RegExp(String.raw`^oklab\(\s*${NUMBER}\s+${NUMBER}\s+${NUMBER}`);

/**
 * A computed colour as 0xRRGGBB: `rgb(…)` and `rgba(…)` (commas or spaces), `color(srgb …)`, `oklch(…)` and `oklab(…)`
 * (lightness as a fraction or a percentage; out-of-gamut colours brought in at their hue); black for anything else.
 */
export function colorNumber(color: string): number {
	const text = color.trim();
	const rgb = RGB.exec(text);
	if (rgb !== null) return pack(part(rgb, 1, 255), part(rgb, 3, 255), part(rgb, 5, 255));
	const srgb = SRGB.exec(text);
	if (srgb !== null) return pack(part(srgb, 1, 1) * 255, part(srgb, 3, 1) * 255, part(srgb, 5, 1) * 255);
	const oklch = OKLCH.exec(text);
	if (oklch !== null) {
		const hue = oklch[5] === undefined ? 0 : Number(oklch[5]);
		const { r, g, b } = oklchToRgb({ l: part(oklch, 1, 1), c: part(oklch, 3, 0.4), h: hue });
		return pack(r, g, b);
	}
	const oklab = OKLAB.exec(text);
	if (oklab !== null) {
		const a = part(oklab, 3, 0.4);
		const b = part(oklab, 5, 0.4);
		const hue = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
		const rgbOf = oklchToRgb({ l: part(oklab, 1, 1), c: Math.hypot(a, b), h: hue });
		return pack(rgbOf.r, rgbOf.g, rgbOf.b);
	}
	return 0;
}

/** Group `at` of `match` as a number, a percentage (the next group `%`) taken as that share of `whole`. */
function part(match: RegExpExecArray, at: number, whole: number): number {
	const value = Number(match[at]);
	return match[at + 1] === "%" ? (value / 100) * whole : value;
}

/** Red, green and blue from 0 to 255 as 0xRRGGBB. */
function pack(red: number, green: number, blue: number): number {
	const byte = (value: number) => Math.max(0, Math.min(255, Math.round(value)));
	return (byte(red) << 16) | (byte(green) << 8) | byte(blue);
}
