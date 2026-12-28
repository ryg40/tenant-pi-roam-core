// Filter for untrusted HTML options shown in sandboxed `srcdoc` frames. Keeps only known elements and custom elements
// (a hyphen in the name, so Pickr's part paths stay right), turns every other element into `<basefont>`, and makes
// links inert without navigating or adding a history step.

/**
 * The elements that a page keeps: text, tables, forms, pictures and drawings. What they load is a request, which the
 * policy stops. Not here: what connects without a request (`link`), what speaks for the page (`meta`, `base`), and
 * whatever holds a page of its own (`iframe`, `frame`, `object`, `embed`), in which all of this would start again.
 * `script` is here so that its text stays hidden: neither the policy nor the sandbox lets it run. `animate` and `set`
 * are not here: they can give a link another address.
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

/**
 * Built-in SVG and MathML elements whose names hold a hyphen: kept out of the custom-element rule so none can load a
 * resource (`font-face-uri`, `color-profile`) or change the parser namespace (`annotation-xml`).
 */
const HYPHEN_FORBIDDEN: ReadonlySet<string> = new Set([
	"annotation-xml",
	"color-profile",
	"font-face",
	"font-face-format",
	"font-face-name",
	"font-face-src",
	"font-face-uri",
	"missing-glyph",
]);

const CUSTOM_ELEMENT = /^[a-z][a-z0-9._-]*-[a-z0-9._-]*$/;

/** Whether `element` (already lowercased) is allowed: a listed element, or a custom element with a hyphen. */
function isAllowedElement(element: string): boolean {
	return ELEMENTS.has(element) || (CUSTOM_ELEMENT.test(element) && !HYPHEN_FORBIDDEN.has(element));
}

/**
 * `html` with only the allowed elements above. An HTML parser makes an element only from a `<` with a letter behind it
 * in the text itself, never from an escaped one, so no other way of writing gets past this. A name ends where the
 * parser ends it, and also at a quote: in the value of an attribute (`title="a <name"`) that quote is the end of the
 * value.
 *
 * Another element becomes a `<basefont>`: no browser does anything with it, and it may stand in a head, so the page
 * around it stays as it was. In a drawing it needs an end tag, so the end tag gets the new name too.
 *
 * A link (`<a>`, `<area>`) must do nothing and add no step to history: `#` navigates a `srcdoc` to the parent URL and
 * `about:srcdoc#` adds a history entry. Unquoted attributes come first so the HTML parser drops every later `href`,
 * `xlink:href`, `ping` and `target` without closing a quoted attribute value that this text might stand inside; a
 * trailing space keeps a `/` separator (`<a/href=…>`) from joining the last value.
 */
export function withKnownElements(html: string): string {
	return html.replace(/<(\/?)([a-z][^\t\n\f\r />"']*)/gi, (tag, slash: string, name: string) => {
		const element = name.toLowerCase();
		if (!isAllowedElement(element)) return `<${slash}basefont`;
		return slash === "" && (element === "a" || element === "area")
			? `${tag} href=javascript: xlink:href=javascript: ping target=_self `
			: tag;
	});
}
