// How an HTML document reaches the browser: its frame loads it from a route of this plugin, once, under a policy that
// keeps it apart. This is the way of `tenant.artifacts` (`page-route.ts`), with the same policy: a `sandbox` without
// `allow-same-origin` in the answer itself, so the document has an origin of its own, and nothing from the network. Its
// scripts run at once. That the content stays is no promise: a content policy does not stop WebRTC, so a script can send
// the text of the document and the reader's network address away.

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
import { Docs } from "./own.ts";
import { withLinks } from "./page-links.ts";
import { docsitePlugin } from "./plugin.ts";

const FRAME_PATH = docsitePlugin.route("document");

/** What a document may do: show what it holds itself, run its own inline code, and open tabs. */
const DOCUMENT_CSP = [
	"default-src 'none'",
	"style-src 'unsafe-inline' data:",
	"img-src data: blob:",
	"font-src data:",
	"media-src data: blob:",
	"base-uri 'none'",
	"form-action 'none'",
	"script-src 'unsafe-inline' 'unsafe-eval' blob: data:",
	"worker-src blob:",
	"sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox",
].join("; ");

/** How long a copy waits for its request, and the most copies that wait at a time: the oldest goes for a new one. */
const COPY_MS = 60_000;
const COPIES_MAX = 8;

/** The documents that were read for a frame and wait for its request, each good for one load. */
export class Copies {
	readonly #waiting = new Map<string, { readonly html: string; readonly timer: ReturnType<typeof setTimeout> }>();

	/** Keeps `html` for its request; answers its id. */
	add(html: string): string {
		for (const oldest of this.#waiting.keys()) {
			if (this.#waiting.size < COPIES_MAX) break;
			this.take(oldest);
		}
		const id = crypto.randomUUID();
		this.#waiting.set(id, { html, timer: setTimeout(() => this.take(id), COPY_MS).unref() });
		return id;
	}

	/** The document `id`, which goes with it. */
	take(id: string): string | undefined {
		const waiting = this.#waiting.get(id);
		clearTimeout(waiting?.timer);
		this.#waiting.delete(id);
		return waiting?.html;
	}
}

/** Keeps `html`; answers its address for one request, signed in as `principal`'s sign-in: a frame sends no token. */
export async function frameUrl(
	html: string,
	copies: Copies,
	signIns: Reference<typeof SignIns>,
	principal: PiRoamPrincipal,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<string> {
	if (principal.kind !== "person" || principal.signIn === undefined)
		throw forbidden("docsite: a frame needs a person's sign-in");
	const path = `${FRAME_PATH}/${copies.add(html)}`;
	return (await signIns.urlToken({ signIn: principal.signIn, path }, ctx)).url;
}

/** Serves the route on `host`, and lets the Pi's page frame it. */
export function serveFrames(host: FacetHost<PiRoamPrincipal>, copies: Copies): void {
	contribute(host, docsitePlugin.id("frame-route"), (self) => {
		self.contribute(Http, {
			csp: { "frame-src": ["'self'"] },
			routes: { [`GET ${FRAME_PATH}/:id`]: { handler: (request, ctx) => answer(request, copies, ctx) } },
		});
	});
}

/** The document once; 403 for who is no owner or no frame, 404 for one that is not there. */
async function answer(request: HttpRequest, copies: Copies, ctx: Ctx): Promise<HttpResponse> {
	try {
		// Held as the person of the request: its admission is the owner check.
		(await ctx.get(Docs, {})).release();
	} catch (error) {
		if (isChordError(error) && error.code === "forbidden") return { kind: "error", status: 403 };
		throw error;
	}
	// In a tab of its own the document could leave with its content in the address; `frame-src` stops that in the frame.
	if (request.headers.get("sec-fetch-dest") !== "iframe") return { kind: "error", status: 403 };
	const html = copies.take(request.params.id ?? "");
	if (html === undefined) return { kind: "error", status: 404 };
	return { kind: "html", body: withLinks(html), headers: headersFor(request.framer) };
}

/** The policy, with who may frame the document: the Pi's page, and the shell `framer` around it when there is one. */
function headersFor(framer: string | undefined): Readonly<Record<string, string>> {
	const policy = `${DOCUMENT_CSP}; frame-ancestors 'self'`;
	// A tab that a link opens gets no address of the Pi. Chromium sends none from such a frame anyway; others may.
	const quiet = { "Referrer-Policy": "no-referrer" };
	if (framer !== undefined) return { ...quiet, "Content-Security-Policy": `${policy} ${framer}` };
	return { ...quiet, "Content-Security-Policy": policy, "X-Frame-Options": "SAMEORIGIN" };
}
