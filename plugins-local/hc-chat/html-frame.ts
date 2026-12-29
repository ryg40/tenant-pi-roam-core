// The document of the frame in which a page of an agent shows. It has locks of its own, whatever the page holds:
// - The frame is sandboxed without `allow-same-origin`: its origin is its own, and it reaches neither Pi Roam nor storage.
// - Its policy loads nothing but pictures that are in the page, and runs only the one script here. The document is an
//   `srcdoc`, so the policy of Pi Roam's page counts too, and stays as it is.
// - So that script has the nonce of Pi Roam's own scripts, and it makes the page: the policy takes no `<style>` and no
//   `style` attribute from a text, and takes both from a script.
// - The script sends one thing out, the height of the page.
// No lock here stops a style that is work without end. Chrome on a computer gives such frames a process of their own, so
// the chat goes on. A browser that does not would stand still with the page, so there a person asks for it first
// (`drawsAtOnce`).

import type { PageTree } from "./html-tree.ts";

/** What Chromium tells of itself, on https and localhost only. TypeScript's DOM types do not have it. */
type BrowserSaid = {
	readonly brands: readonly { readonly brand: string }[];
	readonly mobile: boolean;
	readonly platform: string;
};

/**
 * Whether the browser is a Chromium on a computer, and so draws a page without being asked. A browser that does not say
 * what it is, is none. A tablet is not `mobile`, and one that asks for the pages of computers says that it is Linux: its
 * main pointer is still a finger.
 */
export function drawsAtOnce(): boolean {
	const { userAgentData: said } = navigator as Navigator & { readonly userAgentData?: BrowserSaid };
	return (
		said?.brands.some(({ brand }) => brand === "Chromium") === true &&
		!said.mobile &&
		said.platform !== "Android" &&
		!matchMedia("(pointer: coarse)").matches
	);
}

/** What the frame takes over from the chat around it. */
export type ChatLook = {
	readonly dark: boolean;
	readonly background: string;
	readonly color: string;
	readonly font: string;
};

/** `inline`: as high as the page. `large`: as high as the window, so the page may use that height. */
export type FrameFit = "inline" | "large";

/** The rights of the frame: that script. No origin, no way to the page around it, no window, no form. */
export const FRAME_SANDBOX = "allow-scripts";

/**
 * Makes the page and tells its height at each change. The colours of the chat go only below a page that has none of its
 * own for its whole ground or text: dark letters of a page on the dark ground of the chat would not be readable. A part
 * that is as high as the window grows with each new height of the frame: a change that only follows one does not count.
 * The `resize` of the frame tells which one does. The last height cannot: the page often stays the same when its frame
 * takes its height, and then the next real change would not count.
 * A name in the page can hide a method of its form or of the document. So the whole page is made before it goes into the
 * document, and an element gets all that it holds in one call.
 */
const SCRIPT = `(page, look, fit) => {
	const chat = parent;
	const { documentElement: root, body, currentScript } = document;
	currentScript.remove();
	const sheet = ({ css, media }) => { const made = new CSSStyleSheet({ media }); made.replaceSync(css); return made; };
	const dress = (element, attributes) => {
		for (const [name, value] of attributes) if (name === "style") element.style.cssText = value; else element.setAttribute(name, value);
	};
	const make = (child) => {
		if (typeof child === "string") return child;
		const made = document.createElementNS(child.space, child.tag);
		dress(made, child.attributes);
		made.append(...child.children.map(make));
		return made;
	};
	const own = page.sheets.map(sheet);
	document.adoptedStyleSheets = own;
	dress(root, page.root);
	dress(body, page.body);
	const grounds = [root, body].map((element) => getComputedStyle(element));
	const plain = grounds.every(({ backgroundColor, backgroundImage, color }) =>
		backgroundColor === "rgba(0, 0, 0, 0)" && backgroundImage === "none" && color === "rgb(0, 0, 0)");
	const base = ":where(html){font-family:" + look.font + "}:where(body){font-size:0.875rem;line-height:1.625}"
		+ (plain ? ":where(html){color-scheme:" + (look.dark ? "dark" : "light") + ";background:" + look.background + ";color:" + look.color + "}" : "");
	const height = "html,body{height:auto!important;min-height:0!important}";
	document.adoptedStyleSheets = [sheet({ css: base, media: "" }), ...own, ...(fit === "inline" ? [sheet({ css: height, media: "" })] : [])];
	body.append(...page.children.map(make));
	if (fit !== "inline") return;
	let wide, follows = false;
	addEventListener("resize", () => {
		follows = innerWidth === wide;
		requestAnimationFrame(() => requestAnimationFrame(() => { follows = false; }));
	});
	new ResizeObserver(() => {
		wide = innerWidth;
		if (follows) return;
		const bar = innerHeight - root.clientHeight;
		const over = root.scrollHeight > root.clientHeight ? root.scrollHeight : 0;
		chat.postMessage(Math.ceil(Math.max(root.getBoundingClientRect().height, over) + bar), "*");
	}).observe(root);
}`;

/** The document that shows `page`. `nonce`: of the scripts of Pi Roam's page. */
export function frameDocument(page: PageTree, look: ChatLook, fit: FrameFit, nonce: string): string {
	const policy = `default-src 'none'; script-src 'nonce-${nonce}'; img-src data:`;
	// No `<` of the page may end the script.
	const values = [page, look, fit].map((value) => JSON.stringify(value).replaceAll("<", "\\u003c")).join(",");
	return `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}"><body><script nonce="${nonce}">(${SCRIPT})(${values})</script>`;
}

/** The nonce of the scripts of Pi Roam's page; `undefined` on a page without one, where no frame can show anything. */
export function pageNonce(): string | undefined {
	return document.querySelector<HTMLScriptElement>("script[nonce]")?.nonce || undefined;
}

/** The highest page that a frame tells. The chat shows less of it at once (`html-page.module.css`). */
const HEIGHT_MAX = 10_000;

/** The height that the message `data` of a frame tells; `undefined` for anything else. */
export function heightIn(data: unknown): number | undefined {
	if (typeof data !== "number" || !Number.isFinite(data) || data <= 0) return undefined;
	return Math.min(data, HEIGHT_MAX);
}
