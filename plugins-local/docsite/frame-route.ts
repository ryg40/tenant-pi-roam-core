// How an HTML document reaches the browser: its frame loads it from a route of this plugin, once, under a policy that
// keeps it apart. This is the way of `tenant.artifacts` (`page-route.ts`), with the same policy: a `sandbox` without
// `allow-same-origin` in the answer itself, so the document has an origin of its own, and nothing from the network. It
// opens without its scripts, and then connects to no other computer by itself (`known-elements.ts`). With scripts that
// is no promise: a content policy does not stop WebRTC. So they run only when the owner asked for it on that document.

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
import { Docs, type Scripts } from "./own.ts";
import { docsitePlugin } from "./plugin.ts";

const FRAME_PATH = docsitePlugin.route("document");

/** What a document may do: show what it holds itself. */
const SHOW_CSP = [
	"default-src 'none'",
	"style-src 'unsafe-inline' data:",
	"img-src data: blob:",
	"font-src data:",
	"media-src data: blob:",
	"base-uri 'none'",
	"form-action 'none'",
].join("; ");

/** What is added to it: nothing runs and a link opens a tab, or the document's own inline code runs. */
const SCRIPTS_CSP: Readonly<Record<Scripts, string>> = {
	off: "sandbox allow-popups allow-popups-to-escape-sandbox",
	on: "script-src 'unsafe-inline' 'unsafe-eval' blob: data:; worker-src blob:; sandbox allow-scripts",
};

/** How long a copy waits for its request, and the most copies that wait at a time: the oldest goes for a new one. */
const COPY_MS = 60_000;
const COPIES_MAX = 8;

type Copy = { readonly html: string; readonly scripts: Scripts };

/** The documents that were read for a frame and wait for its request, each good for one load. */
export class Copies {
	readonly #waiting = new Map<string, { readonly copy: Copy; readonly timer: ReturnType<typeof setTimeout> }>();

	/** Keeps `copy` for its request; answers its id. */
	add(copy: Copy): string {
		for (const oldest of this.#waiting.keys()) {
			if (this.#waiting.size < COPIES_MAX) break;
			this.take(oldest);
		}
		const id = crypto.randomUUID();
		this.#waiting.set(id, { copy, timer: setTimeout(() => this.take(id), COPY_MS).unref() });
		return id;
	}

	/** The copy `id`, which goes with it. */
	take(id: string): Copy | undefined {
		const waiting = this.#waiting.get(id);
		clearTimeout(waiting?.timer);
		this.#waiting.delete(id);
		return waiting?.copy;
	}
}

/** Keeps `copy`; answers its address for one request, signed in as `principal`'s sign-in: a frame sends no token. */
export async function frameUrl(
	copy: Copy,
	copies: Copies,
	signIns: Reference<typeof SignIns>,
	principal: PiRoamPrincipal,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<string> {
	if (principal.kind !== "person" || principal.signIn === undefined)
		throw forbidden("docsite: a frame needs a person's sign-in");
	const path = `${FRAME_PATH}/${copies.add(copy)}`;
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

/** The copy once; 403 for who is no owner or no frame, 404 for a copy that is not there. */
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
	const copy = copies.take(request.params.id ?? "");
	if (copy === undefined) return { kind: "error", status: 404 };
	const headers = policyFor(copy.scripts, request.framer);
	if (copy.scripts === "on") return { kind: "html", body: copy.html, headers };
	// Else a tab gets the address of the Pi, and a browser looks up the name of a link before the press.
	const quiet = { "Referrer-Policy": "no-referrer", "X-DNS-Prefetch-Control": "off" };
	return { kind: "html", body: withKnownElements(copy.html), headers: { ...headers, ...quiet } };
}

/** The policy, with who may frame the document: the Pi's page, and the shell `framer` around it when there is one. */
function policyFor(scripts: Scripts, framer: string | undefined): Readonly<Record<string, string>> {
	const policy = `${SHOW_CSP}; ${SCRIPTS_CSP[scripts]}`;
	if (framer !== undefined) return { "Content-Security-Policy": `${policy}; frame-ancestors 'self' ${framer}` };
	return { "Content-Security-Policy": `${policy}; frame-ancestors 'self'`, "X-Frame-Options": "SAMEORIGIN" };
}
