// Where the links of an HTML page in a frame open. This file has the same bytes in `tenant.artifacts` and in
// `tenant.docsite`, because a plugin cannot import from another one. Change the two together:
// `scripts/plugin-contracts.test.mjs` compares them.

/**
 * Runs in a page before its own code, and takes its element out. In the frame, a link could replace the page. So at each
 * press, before it counts, a web link gets a new tab and a link inside of the page stays. Any other address gets the
 * window around the frame, which the sandbox refuses: the press does nothing. The target that the page gives a link does
 * not count. In a `srcdoc`, `#end` alone would be a place in the page around it, so the link gets the whole address.
 * One line without a single quote, a backslash or a backtick: `withLinks` also writes it into a page that stands in the
 * text of a script.
 */
const LINKS = `<script>addEventListener("click",(event)=>{const link=event.composedPath().find((node)=>node.localName==="a"||node.localName==="area");let to=(link?.getAttribute("href")??link?.getAttribute("xlink:href"))?.trim();if(to===undefined||/^javascript:/i.test(to))return;const own=location.protocol==="about:"?"about:srcdoc":"";if(own&&to.startsWith("#"))link.setAttribute("href",to=own+to);link.setAttribute("target",/^https?:/i.test(to)?"_blank":to.startsWith(own+"#")?"_self":"_top")},true);document.currentScript.remove()</script>`;

/** The same as the value of an attribute. */
const LINKS_VALUE = LINKS.replace(/[&"<>]/g, (character) => `&#${character.charCodeAt(0)};`);

/** `html` with `LINKS` in it, and in each page that it holds in a `srcdoc` with quote marks. */
export function withLinks(html: string): string {
	const page = html.replace(
		/<iframe\s[^<>]*?\bsrcdoc\s*=\s*["'](?:\s*(?:<|&lt;)!doctype[^<>&"']*(?:>|&gt;))?/gi,
		`$&${LINKS_VALUE}`,
	);
	const start = behindDoctype(page);
	return page.slice(0, start) + LINKS + page.slice(start);
}

/** The place behind the doctype, because a page with a script before it shows in quirks mode; 0 without a doctype. */
function behindDoctype(html: string): number {
	// No pattern over the whole start: it keeps one step for each character, and fails at some millions.
	const sign = /\S/g;
	while (sign.test(html)) {
		const at = sign.lastIndex - 1;
		if (/^<!doctype/i.test(html.slice(at, at + 9))) return html.indexOf(">", at) + 1;
		if (!html.startsWith("<!--", at)) return 0;
		// `<!-->` is a whole comment too.
		const end = html.indexOf("-->", at + 2);
		if (end === -1) return 0;
		sign.lastIndex = end + 3;
	}
	return 0;
}
