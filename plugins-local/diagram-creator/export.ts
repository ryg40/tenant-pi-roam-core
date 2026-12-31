// The file of a diagram. The drawing is built from elements of the document, never from text, so that a name in a table
// can only become text in it.

import type { Drawn } from "./draw.ts";

const SVG = "http://www.w3.org/2000/svg";

/** The width of the picture. Its height follows from 16:9. */
const PNG_WIDTH = 3840;

/** The element of `drawn`, with everything in it. */
export function elementOf({ tag, attrs, children }: Drawn): SVGElement {
	const element = document.createElementNS(SVG, tag);
	for (const [name, value] of Object.entries(attrs)) element.setAttribute(name, String(value));
	for (const child of children) element.append(typeof child === "string" ? child : elementOf(child));
	return element;
}

/** The drawing as a file that stands alone: with the page's typefaces in it. */
export async function svgFile(drawn: Drawn): Promise<Blob> {
	const root = elementOf(drawn);
	const style = document.createElementNS(SVG, "style");
	style.textContent = (await Promise.all(FAMILIES.map(faceOf))).join("\n");
	root.prepend(style);
	return new Blob([new XMLSerializer().serializeToString(root)], { type: "image/svg+xml" });
}

/** The drawing as a picture, 3840 x 2160. */
export async function pngFile(drawn: Drawn): Promise<Blob> {
	const url = URL.createObjectURL(await svgFile(drawn));
	try {
		const image = new Image();
		image.src = url;
		await image.decode();
		const canvas = document.createElement("canvas");
		canvas.width = PNG_WIDTH;
		canvas.height = (PNG_WIDTH * 9) / 16;
		canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
		const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"));
		if (blob === null) throw new Error("the browser made no picture");
		return blob;
	} finally {
		URL.revokeObjectURL(url);
	}
}

/** Gives `file` to the person as a download. */
export function save(file: Blob, name: string): void {
	const url = URL.createObjectURL(file);
	const link = document.createElement("a");
	link.href = url;
	link.download = name;
	link.click();
	// The browser reads the address after the click.
	setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** The typefaces of Pi Roam's own page that a drawing uses. */
const FAMILIES = ["Niphra Sans", "Niphra Mono"];

/** The rule of the page for the Latin letters of `family`, with the font in it; `""` when the page has none. */
async function faceOf(family: string): Promise<string> {
	const rules = [...document.styleSheets].flatMap((sheet) => {
		try {
			return [...sheet.cssRules].filter((rule) => rule instanceof CSSFontFaceRule);
		} catch {
			// A sheet of another origin does not show its rules.
			return [];
		}
	});
	const rule = rules.find(
		({ style }) =>
			style.getPropertyValue("font-family").replace(/["']/g, "") === family &&
			style.getPropertyValue("font-style") !== "italic" &&
			/U\+0?0?20-/i.test(style.getPropertyValue("unicode-range")),
	);
	const path = /url\(["']?([^"')]+)["']?\)/.exec(rule?.style.getPropertyValue("src") ?? "")?.[1];
	if (rule === undefined || path === undefined) return "";
	const url = new URL(path, rule.parentStyleSheet?.href ?? document.baseURI);
	const answer = await fetch(url).catch(() => undefined);
	if (!answer?.ok) return "";
	return `@font-face{font-family:"${family}";font-weight:200 800;src:url(${await dataUrl(await answer.blob())}) format("woff2")}`;
}

function dataUrl(blob: Blob): Promise<string> {
	return new Promise((done, failed) => {
		const reader = new FileReader();
		reader.onload = () => done(String(reader.result));
		reader.onerror = () => failed(reader.error);
		reader.readAsDataURL(new Blob([blob], { type: "font/woff2" }));
	});
}
