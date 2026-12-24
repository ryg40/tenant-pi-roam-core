// A stored page as it shows without its scripts: with nothing in it that connects to another computer by itself. No
// policy stops that: at a `<link rel="preconnect">` or an `<iframe src>`, Chrome connects before it asks the policy.

/**
 * The elements that a page keeps: text, tables, forms, pictures and drawings. What they load is a request, which the
 * policy stops. Not here: what connects without a request (`link`), what speaks for the page (`meta`, `base`), and
 * whatever holds a page of its own (`frame`, `object`, `embed`), in which all of this would start again. `script` is
 * here so that its text stays hidden: neither the policy nor the sandbox lets it run. `animate` and `set` are not here:
 * they can give a link another address.
 */
const ELEMENTS: ReadonlySet<string> = new Set(
	`html head title style script noscript body template slot
	header footer main nav section article aside address search hgroup h1 h2 h3 h4 h5 h6 div p pre blockquote hr br wbr
	ul ol li dl dt dd menu figure figcaption details summary dialog center
	a span b strong i em u s small big sub sup mark code kbd samp var tt abbr cite q dfn time data del ins strike font
	bdi bdo ruby rb rt rtc rp
	table caption colgroup col thead tbody tfoot tr th td
	form fieldset legend label input button select optgroup option datalist textarea output progress meter
	img picture source map area audio video track canvas
	svg g defs symbol use path rect circle ellipse line polyline polygon text tspan textpath image foreignobject switch
	desc marker pattern mask clippath lineargradient radialgradient stop view
	animatemotion animatetransform mpath
	filter feblend fecolormatrix fecomponenttransfer fecomposite feconvolvematrix fediffuselighting fedisplacementmap
	fedistantlight fedropshadow feflood fefunca fefuncb fefuncg fefuncr fegaussianblur feimage femerge femergenode
	femorphology feoffset fepointlight fespecularlighting fespotlight fetile feturbulence
	math mrow mi mn mo ms mtext mspace mfrac msqrt mroot mstyle mpadded mphantom merror msub msup msubsup munder mover
	munderover mmultiscripts mprescripts mtable mtr mtd semantics annotation`.split(/\s+/),
);

/** How much text all the `srcdoc` of a page may hold together: a page that is work without end would stop the Pi. */
const SRCDOC_MAX = 8 * 1024 * 1024;

/** An `iframe` up to the end of its `srcdoc`, with what stands before it, or the start of any tag. */
const TAG =
	/<iframe(?=[\s/])([^<>]*?)[\s/"']srcdoc\s*=\s*("[^"]*"|'[^']*'|[^\s"'>][^\s>]*)|<(\/?)([a-z][^\t\n\f\r />"']*)/gi;

/** The address of a link, read from the end of its name on. */
const HREF = /[^<>]*?[\s/"'](?:xlink:)?href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>]*))/iy;

/**
 * The rest of an `<a>` that surely has no address, read from the end of its name on. A value here holds no `<`, so
 * nothing that `TAG` rewrites can start inside a link that is left as it is. Without the limit, a link with millions of
 * attributes ends in an error.
 */
const NO_HREF = /(?:\s+(?!href)[\w-]+="[^"<]*"){0,50}\s*>/iy;

/** A `meta` that says for which colours the page is made, read from the end of its name on. */
const COLOR_SCHEME = /[^<>]*?[\s/"']name\s*=\s*["']?color-scheme["'\s/>]/iy;

/**
 * `html` with only the elements above. The other copy of this rule is `withKnownElements` in servr's `frame-route.ts`;
 * this one also keeps links, pages in `srcdoc` and `color-scheme`, which stored pages use. A page in `srcdoc` goes
 * through the same rule. It is empty when it lies in another one, or when the text of all is more than `SRCDOC_MAX`.
 */
export function withKnownElements(html: string): string {
	let left = SRCDOC_MAX;
	return knownOnly(html, "", (srcdoc) => {
		if (srcdoc.length > left) return "";
		left -= srcdoc.length;
		return knownOnly(attributeText(srcdoc), "about:srcdoc", () => "");
	});
}

/**
 * The rule for one page. `self` is what stands before the `#` of a link in it; `pageOf` gives the page for a written
 * `srcdoc`.
 *
 * An HTML parser makes an element of a page only from a `<` with a letter behind it in the text itself, never from an
 * escaped one, so no other way of writing gets past this. The name ends where the parser ends it, or at a quote, which
 * may end a value that such a text stands in. Another element becomes a `<basefont>`: no browser does anything with it
 * in HTML, it needs no end there, and it may stand in a head, so the page around it stays as it was. Its end tag goes
 * with it: in a drawing, all that follows would else be inside of it and not show.
 *
 * What a kept element may not decide itself is written as its first attribute: the parser drops every later one of that
 * name. So the browser uses the value that was checked here, also when the page's own attribute was read wrong. Nothing
 * is written with quotes, so that it ends no value that such a text stands in.
 */
function knownOnly(html: string, self: string, pageOf: (srcdoc: string) => string): string {
	return html.replace(
		TAG,
		(tag, before: string, srcdoc: string | undefined, slash: string, name: string, at: number) => {
			if (srcdoc !== undefined) return `<iframe srcdoc=${attributeValue(pageOf(srcdoc))} ${before}`;
			const element = name.toLowerCase();
			if (slash !== "") return ELEMENTS.has(element) || element === "iframe" ? tag : "</basefont";
			const end = at + tag.length;
			// `srcdoc` goes before `src`, so this frame loads nothing.
			if (element === "iframe") return `${tag} srcdoc=${attributeValue("")} `;
			if (element === "meta" && startsAt(COLOR_SCHEME, html, end)) return "<meta http-equiv name=color-scheme ";
			if (!ELEMENTS.has(element)) return "<basefont";
			if ((element !== "a" && element !== "area") || startsAt(NO_HREF, html, end)) return tag;
			const href = startsAt(HREF, html, end);
			return tag + linkRule((href?.[1] ?? href?.[2] ?? href?.[3] ?? "").trim(), self);
		},
	);
}

/**
 * What a link to `href` gets. A web address: a new tab, which gets no address of the Pi and no way back to it. A place
 * in the page: that place. Every other link, also one whose address was not read: a script, which never runs here, so a
 * press does nothing. `#` would not do: a press with the middle button opens the frame's own address on the Pi.
 */
function linkRule(href: string, self: string): string {
	// Not `=`: the parser reads `&copy=1` as it stands, but makes a © of `&copy&#61;1`.
	const address = href.replace(/[\s"'<>`]/g, (character) => `&#${character.charCodeAt(0)};`);
	if (/^https?:\/\//i.test(address)) return ` href=${address} target=_blank rel=noreferrer `;
	return address.startsWith("#") ? ` href=${self}${address} target=_self ` : " href=javascript: ";
}

/** Matches the sticky `pattern` in `text` at `at`. */
function startsAt(pattern: RegExp, text: string, at: number): RegExpExecArray | null {
	pattern.lastIndex = at;
	return pattern.exec(text);
}

const ENTITIES: Readonly<Record<string, string>> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

/** The text of a written attribute value. Another way to write a character (`&LT`) stays as it is: text, never a tag. */
function attributeText(written: string): string {
	const value = /^["']/.test(written) ? written.slice(1, -1) : written;
	return value.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|(amp|lt|gt|quot|apos));/gi, (whole, hex, decimal, name) => {
		if (name !== undefined) return ENTITIES[name] ?? whole;
		const code = hex === undefined ? Number(decimal) : Number.parseInt(hex, 16);
		return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
	});
}

/** `text` as an attribute value without quotes; a blank for an empty one, as the next word would be the value. */
function attributeValue(text: string): string {
	return (text || " ").replace(/[\s"'<>=`&]/g, (character) => `&#${character.charCodeAt(0)};`);
}
