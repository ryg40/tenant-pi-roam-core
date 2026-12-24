// How a stored HTML page reaches the browser: its frame loads it from a route of this plugin, once, under a policy that
// keeps it apart. The page is untrusted and may hold scripts. The way is the HTML widgets plugin's (`pi.html-widgets`,
// `frame.ts`): a `sandbox` without `allow-same-origin` in the answer itself, so the page has an origin of its own also
// when its address is opened without the frame. The policy is stricter than theirs: the page loads nothing from the
// network and makes no request, since a stored page is one whole file. Without scripts it connects to no other computer
// by itself (`known-elements.ts`), and a press on a web link opens a new tab. With scripts it is no promise that the
// content stays: a content policy does not stop WebRTC, so a script can still send the page's own text and the reader's
// network address. So scripts run only when the owner asked for it on that page.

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
import { withKnownElements } from "./known-elements.ts";
import { messages } from "./messages.ts";
import { type Scripts, StoredPages } from "./own.ts";
import { artifactsPlugin } from "./plugin.ts";

/** The route's path; below it, the id of a copy. */
const PAGE_PATH = artifactsPlugin.route("page");

/** What a stored page may do: show what it holds itself. */
const SHOW_CSP = [
	"default-src 'none'",
	"style-src 'unsafe-inline' data:",
	"img-src data: blob:",
	"font-src data:",
	"media-src data: blob:",
	"base-uri 'none'",
	"form-action 'none'",
].join("; ");

/** What is added to it: nothing runs and a link opens a tab, or the page's own inline code runs. The origin is its own. */
const SCRIPTS_CSP: Readonly<Record<Scripts, string>> = {
	off: "sandbox allow-popups allow-popups-to-escape-sandbox",
	on: "script-src 'unsafe-inline' 'unsafe-eval' blob: data:; worker-src blob:; sandbox allow-scripts",
};

/** How long a copy waits for its frame. */
const COPY_MS = 60_000;

/** The most copies that wait at a time: the oldest goes for a new one. */
const COPIES_MAX = 8;

/** A page that waits for its frame. */
type Copy = { readonly html: string; readonly scripts: Scripts };

/** The pages that were read for a frame and wait for it, each good for one load. */
export class Copies {
	readonly #waiting = new Map<string, Copy & { readonly timer: ReturnType<typeof setTimeout> }>();

	/** Keeps `copy` for a frame; answers its id. */
	add(copy: Copy): string {
		for (const oldest of this.#waiting.keys()) {
			if (this.#waiting.size < COPIES_MAX) break;
			this.take(oldest);
		}
		const id = crypto.randomUUID();
		this.#waiting.set(id, { ...copy, timer: setTimeout(() => this.take(id), COPY_MS).unref() });
		return id;
	}

	/** The copy `id`, which goes with it. */
	take(id: string): Copy | undefined {
		const copy = this.#waiting.get(id);
		clearTimeout(copy?.timer);
		this.#waiting.delete(id);
		return copy;
	}
}

/** The address of copy `id` for one request, signed in as `principal`'s sign-in: a frame sends no token of its own. */
export async function frameUrl(
	signIns: Reference<typeof SignIns>,
	principal: PiRoamPrincipal,
	id: string,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<string> {
	if (principal.kind !== "person" || principal.signIn === undefined) {
		throw forbidden("artifacts: a page needs a person's sign-in", { message: messages.message("noSignIn") });
	}
	return (await signIns.urlToken({ signIn: principal.signIn, path: `${PAGE_PATH}/${id}` }, ctx)).url;
}

/** Serves the route on `host`, and lets the Pi's page frame it. */
export function servePages(host: FacetHost<PiRoamPrincipal>, copies: Copies): void {
	contribute(host, artifactsPlugin.id("page-route"), (self) => {
		self.contribute(Http, {
			csp: { "frame-src": ["'self'"] },
			routes: { [`GET ${PAGE_PATH}/:id`]: { handler: (request, ctx) => page(request, copies, ctx) } },
		});
	});
}

/** The answer to `request`: the copy once, 403 for who is no owner or no frame, 404 for a copy that isn't there. */
async function page(request: HttpRequest, copies: Copies, ctx: Ctx): Promise<HttpResponse> {
	try {
		// Held as the person of the request: its admission is the owner check.
		(await ctx.get(StoredPages, {})).release();
	} catch (error) {
		if (isChordError(error) && error.code === "forbidden") return { kind: "error", status: 403 };
		throw error;
	}
	// In a tab of its own the page could leave with its content in the address; in the Pi's frame, `frame-src` stops that.
	// Every way to a Pi (loopback, https) makes the browser send this header, so a request without it is no frame either.
	if (request.headers.get("sec-fetch-dest") !== "iframe") return { kind: "error", status: 403 };
	const copy = copies.take(request.params.id ?? "");
	if (copy === undefined) return { kind: "error", status: 404 };
	const headers = frameHeaders(copy.scripts, request.framer);
	if (copy.scripts === "on") return { kind: "html", body: copy.html, headers };
	// Else a tab gets the address of the Pi, and a browser looks up the name of a link before the press.
	const quiet = { "Referrer-Policy": "no-referrer", "X-DNS-Prefetch-Control": "off" };
	return { kind: "html", body: withKnownElements(copy.html), headers: { ...headers, ...quiet } };
}

/**
 * The policy with who may frame the page: the Pi's page, and the Radius shell around it when there is one. Then
 * `frame-ancestors` alone speaks (`X-Frame-Options` names no origin), as in the HTML widgets plugin.
 */
function frameHeaders(scripts: Scripts, framer: string | undefined): Readonly<Record<string, string>> {
	const policy = `${SHOW_CSP}; ${SCRIPTS_CSP[scripts]}`;
	if (framer !== undefined) return { "Content-Security-Policy": `${policy}; frame-ancestors 'self' ${framer}` };
	return { "Content-Security-Policy": `${policy}; frame-ancestors 'self'`, "X-Frame-Options": "SAMEORIGIN" };
}
