// How a page of HTML of a session reaches the browser: its frame loads it from a route of this plugin, once, under a
// policy that keeps it apart. An agent wrote it, so it is not trusted. The way is the one of the Artifacts plugin
// (`tenant.artifacts`, `page-route.ts`), always without scripts: an origin of its own also when the address is opened
// without the frame, no request to a network, and no form.
//
// These frames show without a question, since a session is there to be looked at. So also what no policy stops must not
// be in them: a `<link rel="preconnect">` tells another computer that the page was opened. See `withKnownElements`.

import {
	type Ctx,
	contribute,
	type FacetHost,
	forbidden,
	isChordError,
	type PiRoamPrincipal,
	type Reference,
} from "@earendil-works/pi-roam/v1";
import { Http, type HttpRequest, type HttpResponse } from "@earendil-works/pi-roam/v1/server";
import type { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { messages } from "./messages.ts";
import { servrPlugin } from "./plugin.ts";
import { WalkrSession } from "./walkr-own.ts";

/** The route's path; below it, the session and the id of a copy. */
const FRAME_PATH = servrPlugin.route("frame");

/** What a page may do: show what it holds itself. No script runs, and its origin is its own. */
const CSP = [
	"default-src 'none'",
	"style-src 'unsafe-inline' data:",
	"img-src data: blob:",
	"font-src data:",
	"media-src data: blob:",
	"base-uri 'none'",
	"form-action 'none'",
	"sandbox",
].join("; ");

/** How long a copy waits for its frame. */
const COPY_MS = 60_000;

/** The most copies that wait at a time: the oldest goes for a new one. A session has up to 12 items of 3 options. */
const COPIES_MAX = 64;

/** The pages that wait for their frames, each good for one load. */
export class Copies {
	readonly #waiting = new Map<string, { readonly html: string; readonly timer: ReturnType<typeof setTimeout> }>();

	/** Keeps `html` for a frame; answers its id. */
	add(html: string): string {
		for (const oldest of this.#waiting.keys()) {
			if (this.#waiting.size < COPIES_MAX) break;
			this.take(oldest);
		}
		const id = crypto.randomUUID();
		this.#waiting.set(id, { html, timer: setTimeout(() => this.take(id), COPY_MS).unref() });
		return id;
	}

	/** The copy `id`, which goes with it. */
	take(id: string): string | undefined {
		const copy = this.#waiting.get(id);
		clearTimeout(copy?.timer);
		this.#waiting.delete(id);
		return copy?.html;
	}
}

/** The address of copy `id` of `session` for one request, signed in as `principal`: a frame sends no token itself. */
export async function frameUrl(
	signIns: Reference<typeof SignIns>,
	principal: PiRoamPrincipal,
	session: string,
	id: string,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<string> {
	if (principal.kind !== "person" || principal.signIn === undefined) {
		throw forbidden("servr: a frame needs a person's sign-in", { message: messages.message("noSignIn") });
	}
	return (await signIns.urlToken({ signIn: principal.signIn, path: `${FRAME_PATH}/${session}/${id}` }, ctx)).url;
}

/** Serves the route on `host`, and lets the Pi's page frame it. */
export function serveFrames(host: FacetHost<PiRoamPrincipal>, copies: Copies): void {
	contribute(host, servrPlugin.id("frame-route"), (self) => {
		self.contribute(Http, {
			csp: { "frame-src": ["'self'"] },
			routes: { [`GET ${FRAME_PATH}/:session/:id`]: { handler: (request, ctx) => page(request, copies, ctx) } },
		});
	});
}

/** The answer to `request`: the copy once, 403 for who is no owner or no frame, 404 for a copy that isn't there. */
async function page({ params, headers, framer }: HttpRequest, copies: Copies, ctx: Ctx): Promise<HttpResponse> {
	const { session = "", id = "" } = params;
	try {
		// Held as the person of the request: its admission is the owner check. The page that shows the frame holds it too.
		(await ctx.get(WalkrSession, { id: session })).release();
	} catch (error) {
		if (isChordError(error)) return { kind: "error", status: error.code === "forbidden" ? 403 : 404 };
		throw error;
	}
	// In a tab of its own the page could leave with its content in the address; in the Pi's frame, `frame-src` stops that.
	if (headers.get("sec-fetch-dest") !== "iframe") return { kind: "error", status: 403 };
	const html = copies.take(id);
	if (html === undefined) return { kind: "error", status: 404 };
	return { kind: "html", body: withKnownElements(html), headers: frameHeaders(framer) };
}

/**
 * The elements that a page keeps: text, tables, forms, pictures and drawings. What they load is a request, which the
 * policy stops. Not here: what connects without a request (`link`), what speaks for the page (`meta`, `base`), and
 * whatever holds a page of its own (`iframe`, `frame`, `object`, `embed`), in which all of this would start again.
 * `script` is here so that its text stays hidden: neither the policy nor the sandbox lets it run. `animate` and `set` are
 * not here: they can give a link another address.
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
 * `html` with only the elements above. An HTML parser makes an element of a page only from a `<` with a letter behind it
 * in the text itself, never from an escaped one, so no other way of writing gets past this. A name ends where the parser
 * ends it, and also at a quote: in the value of an attribute (`title="a <name"`) that quote is the end of the value.
 *
 * Another element becomes a `<basefont>`: no browser does anything with it, and it may stand in a head, so the page
 * around it stays as it was. In HTML it needs no end. In a drawing it does, and what stands in it does not show: so the
 * end tag gets the new name too.
 *
 * A link leads nowhere in the frame, but a browser connects at the press, before the policy refuses the way. So each link
 * gets an address of this page as its first `href`: the parser drops every later one. Without quotes, so that it ends no
 * value that such a text stands in.
 */
function withKnownElements(html: string): string {
	return html.replace(/<(\/?)([a-z][^\t\n\f\r />"']*)/gi, (tag, slash: string, name: string) => {
		const element = name.toLowerCase();
		if (!ELEMENTS.has(element)) return `<${slash}basefont`;
		return slash === "" && (element === "a" || element === "area") ? `${tag} href=#` : tag;
	});
}

/** The policy with who may frame the page: the Pi's page, and the shell around it when there is one. */
function frameHeaders(framer: string | undefined): Readonly<Record<string, string>> {
	const quiet = { "X-DNS-Prefetch-Control": "off" };
	if (framer !== undefined) return { ...quiet, "Content-Security-Policy": `${CSP}; frame-ancestors 'self' ${framer}` };
	return { ...quiet, "Content-Security-Policy": `${CSP}; frame-ancestors 'self'`, "X-Frame-Options": "SAMEORIGIN" };
}
