// What the frame of a page gets of an agent's HTML: known elements and the style sheets apart, as plain data. The text can
// come from a foreign page or a mail. So what runs, sends or opens something stays out here, and also what connects to
// another computer: at a `<link rel="preconnect">`, Chrome does it before it asks a content policy. The frame has the
// second lock (`html-frame.ts`). The text is read in the process of the chat, so that has limits of time and of size.
//
// A form gives its field with the name `attributes` in place of its own property of that name. So the properties of an
// element are read by the getter of its class, with `Reflect.get`.

type Attributes = readonly (readonly [name: string, value: string])[];

/** A text, or an element of the namespace `space`. */
type PageNode =
	| string
	| {
			readonly space: string;
			readonly tag: string;
			readonly attributes: Attributes;
			readonly children: readonly PageNode[];
	  };

/** A page: what its `<html>` and `<body>` say of themselves, its style sheets in their order, and what is in its body. */
export type PageTree = {
	readonly root: Attributes;
	readonly body: Attributes;
	readonly sheets: readonly { readonly css: string; readonly media: string }[];
	readonly children: readonly PageNode[];
	/** Whether it has scripts, which do not run: what a button of it does can be missing. */
	readonly hasScripts: boolean;
};

const TEXT_MAX = 200_000;
const ELEMENTS_MAX = 3_000;

/** Of one element. The browser looks each one up in the whole list: 40,000 take it seconds. */
const ATTRIBUTES_MAX = 200;

/** How long the browser may read the text. A few thousand open `<b>` cost it a minute, a usual page some milliseconds. */
const READ_MS = 250;

/** So much text is read between two looks at the clock. */
const PIECE = 64;

const HTML = "http://www.w3.org/1999/xhtml";

/**
 * The elements that stay. Of one that is not here, what it holds stays. `use` is not here: a short drawing can repeat
 * itself a billion times with it. `animate` and `set` are not here: they can give a link another address.
 */
const KEPT: ReadonlySet<string> = new Set(
	`header footer main nav section article aside address search hgroup h1 h2 h3 h4 h5 h6 div p pre blockquote hr br wbr
	ul ol li dl dt dd menu figure figcaption details summary dialog center
	a span b strong i em u s small big sub sup mark code kbd samp var tt abbr cite q dfn time data del ins strike font
	bdi bdo ruby rb rt rtc rp
	table caption colgroup col thead tbody tfoot tr th td
	form fieldset legend label input button select optgroup option datalist textarea output progress meter
	img svg g defs path rect circle ellipse line polyline polygon text tspan textpath image foreignobject switch desc title
	marker pattern mask clippath lineargradient radialgradient stop animatemotion animatetransform mpath
	filter feblend fecolormatrix fecomponenttransfer fecomposite feconvolvematrix fediffuselighting fedisplacementmap
	fedistantlight fedropshadow feflood fefunca fefuncb fefuncg fefuncr fegaussianblur femerge femergenode
	femorphology feoffset fepointlight fespecularlighting fespotlight fetile feturbulence
	math mrow mi mn mo ms mtext mspace mfrac msqrt mroot mstyle mpadded mphantom merror msub msup msubsup munder mover
	munderover mmultiscripts mprescripts mtable mtr mtd semantics annotation`.split(/\s+/),
);

/** An element with a name of the page's own, which a browser draws as a `<span>`. */
const OWN_NAME = /^[a-z][a-z0-9]*-[a-z0-9-]+$/;

/** The elements that go with what they hold, which is no text for a reader. */
const LEFT_OUT: ReadonlySet<string> = new Set(["script", "style", "template", "iframe", "noembed", "noframes"]);

/** A name that `setAttribute` takes. The parser takes more. */
const ATTRIBUTE = /^[a-z_][\w:.-]*$/i;

/** What runs, sends or loads. Also `autofocus`: the focus stays where the person is. */
const NO_ATTRIBUTE = /^(?:on.*|srcset|background|ping|target|download|nonce|autofocus|is)$/i;

/** A picture that the page brings itself. */
const OWN_PICTURE = /^\s*data:image\/(?:png|jpe?g|gif|webp|avif)[;,]/i;

/** The page that `html` describes; `undefined` for one that is too large, or takes too long to read. */
export function pageTree(html: string): PageTree | undefined {
	const page = html.length > TEXT_MAX ? undefined : read(html);
	if (page === undefined) return undefined;
	const elements = page.getElementsByTagName("*");
	if (elements.length > ELEMENTS_MAX) return undefined;
	if ([...elements].some((element) => attributeList(element).length > ATTRIBUTES_MAX)) return undefined;
	return {
		root: attributesOf(page.documentElement, "html"),
		body: attributesOf(page.body, "body"),
		sheets: [...page.querySelectorAll("style")].map((style) => ({
			css: style.textContent,
			media: style.getAttribute("media") ?? "",
		})),
		children: childrenOf(page.body),
		hasScripts: page.querySelector("script, [onclick], [onchange], [oninput]") !== null,
	};
}

/** `html` as a document that is on no page: it runs nothing and loads nothing. `undefined` when it takes too long. */
function read(html: string): Document | undefined {
	const page = document.implementation.createHTMLDocument("");
	const end = performance.now() + READ_MS;
	page.open();
	for (let at = 0; at < html.length; at += PIECE) {
		if (performance.now() > end) return undefined;
		page.write(html.slice(at, at + PIECE));
	}
	page.close();
	return page;
}

/** What stays of what `parent` holds. */
function childrenOf(parent: Element): readonly PageNode[] {
	const kept: PageNode[] = [];
	for (const node of Reflect.get(Node.prototype, "childNodes", parent)) {
		if (node instanceof Text) kept.push(node.data);
		if (node instanceof Element) kept.push(...elementOf(node));
	}
	return kept;
}

function elementOf(element: Element): readonly PageNode[] {
	const tag = Reflect.get(Element.prototype, "localName", element);
	const name = tag.toLowerCase();
	const space = Reflect.get(Element.prototype, "namespaceURI", element) ?? HTML;
	if (LEFT_OUT.has(name) || (name === "title" && space === HTML)) return [];
	const children = childrenOf(element);
	if (!KEPT.has(name) && !OWN_NAME.test(name)) return children;
	return [{ space, tag, attributes: attributesOf(element, tag), children }];
}

function attributeList(element: Element): NamedNodeMap {
	return Reflect.get(Element.prototype, "attributes", element);
}

function attributesOf(element: Element, tag: string): Attributes {
	const kept: [string, string][] = [];
	for (const attribute of attributeList(element)) {
		// A drawing can still have the old form. Both do the same today.
		const name = attribute.name === "xlink:href" ? "href" : attribute.name;
		const { value } = attribute;
		if (!ATTRIBUTE.test(name) || NO_ATTRIBUTE.test(name)) continue;
		if (name === "src" && !OWN_PICTURE.test(value)) continue;
		// An address leads only to a place in the page: with another one, a press would take the frame away from the page.
		if (name === "href" && !value.startsWith("#") && !(tag === "image" && OWN_PICTURE.test(value))) continue;
		// In a link, `#place` alone is a place in Pi Roam's page: a frame of `srcdoc` has the base address of the page around it.
		kept.push([name, name === "href" && tag === "a" ? `about:srcdoc${value}` : value]);
	}
	return kept;
}
