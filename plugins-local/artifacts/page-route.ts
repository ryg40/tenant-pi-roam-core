// How a stored HTML page reaches the browser: its frame loads it from a route of this plugin, once, under a policy that
// keeps it apart. The page is untrusted and may hold scripts. The way is the HTML widgets plugin's (`pi.html-widgets`,
// `frame.ts`): a `sandbox` without `allow-same-origin` in the answer itself, so the page has an origin of its own also
// when its address is opened without the frame. The policy is stricter than theirs: the page loads nothing from the
// network and makes no request, since a stored page is one whole file. Without scripts it connects to no other computer
// by itself (`known-elements.ts`), and a press on a web link opens a new tab. With scripts it is no promise that the
// content stays: a content policy does not stop WebRTC, so a script can still send the page's own text and the reader's
// network address. So scripts run only when the owner asked for it on that page. A second route saves the file of a page.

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
import { type PictureAddress, type Scripts, SLUG_PATTERN, StoredPages, THUMB_KEY_PATTERN } from "./own.ts";
import { artifactsPlugin } from "./plugin.ts";

/** The paths of the routes, of a frame, a saved file, and a thumbnail. */
const PATHS = {
	frame: artifactsPlugin.route("page"),
	file: artifactsPlugin.route("file"),
	thumb: artifactsPlugin.route("thumb"),
} as const;

/** Policy for inline thumbnails; `bytesAnswer` appends `; sandbox` when `inline: true`. */
const THUMB_CSP = "default-src 'none'; frame-ancestors 'none'";

/** Lifetime of one per-picture signed thumbnail URL (`SignIns` `lasts: "hour"`). */
const THUMB_TOKEN_MS = 60 * 60_000;

/** How long a cached `(signIn, slug, key)` token is reused so reloads hit browser HTTP caching (leaves >=30 min). */
const THUMB_TOKEN_REFRESH_MS = 30 * 60_000;

/** Bounded LRU cap for per-picture thumbnail tokens across active sign-ins and visible pages. */
const THUMB_TOKENS_MAX = 256;

/** Route path for one picture `(slug, key)`: binding the URL token to this exact path opens nothing else. */
export function thumbPath(slug: string, key: string): string {
	return `${PATHS.thumb}/${encodeURIComponent(slug)}/${encodeURIComponent(key)}`;
}

/** Result of reading one thumbnail for the HTTP route. */
export type ThumbRead =
	| { readonly kind: "hit"; readonly bytes: Uint8Array; readonly etag: string }
	| { readonly kind: "miss" }
	| { readonly kind: "failed" };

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

/** How long a copy waits for its request. */
const COPY_MS = 60_000;

/** The most copies that wait at a time: the oldest goes for a new one. */
const COPIES_MAX = 8;

/** A page that waits for its request: of a frame, or of the browser that saves its file as `name`. */
type Copy =
	| { readonly kind: "frame"; readonly html: string; readonly scripts: Scripts }
	| { readonly kind: "file"; readonly text: string; readonly name: string };

/** The pages that were read for a request and wait for it, each good for one load. */
export class Copies {
	readonly #waiting = new Map<string, { readonly copy: Copy; readonly timer: ReturnType<typeof setTimeout> }>();

	/** Keeps `copy` for its request; answers its id. */
	add(copy: Copy): string {
		for (const oldest of this.#waiting.keys()) {
			if (this.#waiting.size < COPIES_MAX) break;
			this.#drop(oldest);
		}
		const id = crypto.randomUUID();
		this.#waiting.set(id, { copy, timer: setTimeout(() => this.#drop(id), COPY_MS).unref() });
		return id;
	}

	/** The copy `id` of kind `kind`, which goes with it; one of the other kind stays. */
	take<Kind extends Copy["kind"]>(kind: Kind, id: string): Extract<Copy, { readonly kind: Kind }> | undefined {
		const copy = this.#waiting.get(id)?.copy;
		if (copy?.kind !== kind) return undefined;
		this.#drop(id);
		// The check above says which one it is; TypeScript does not follow it through `Kind`.
		return copy as Extract<Copy, { readonly kind: Kind }>;
	}

	#drop(id: string): void {
		clearTimeout(this.#waiting.get(id)?.timer);
		this.#waiting.delete(id);
	}
}

type CachedThumbToken = { readonly url: string; readonly expiresAt: number; readonly refreshAt: number };

/**
 * Mints and briefly reuses `hour` URL tokens bound to one exact `(signIn, slug, key)` path so a copied URL opens only
 * that picture while reloads hit browser HTTP `304` revalidation.
 */
export class ThumbTokens {
	readonly #byKey = new Map<string, CachedThumbToken>();

	/** Returns a path-scoped signed thumbnail URL and remaining lifetime for `(slug, key)` under `principal`'s sign-in. */
	async urlFor(
		principal: PiRoamPrincipal | undefined,
		signIns: Reference<typeof SignIns>,
		slug: string,
		key: string,
		fresh: boolean,
		ctx: Ctx<PiRoamPrincipal>,
	): Promise<PictureAddress> {
		if (principal?.kind !== "person" || principal.signIn === undefined) {
			throw forbidden("artifacts: thumbnails need a person's sign-in", { message: messages.message("noSignIn") });
		}
		const { signIn } = principal;
		const id = `${signIn}\0${slug}\0${key}`;
		const now = Date.now();
		if (!fresh) {
			const cached = this.#byKey.get(id);
			if (cached !== undefined && now < cached.refreshAt) {
				this.#byKey.delete(id);
				this.#byKey.set(id, cached);
				return { url: cached.url, ttlMs: Math.max(1, cached.expiresAt - now) };
			}
		}
		const { url } = await signIns.urlToken({ signIn, path: thumbPath(slug, key), lasts: "hour" }, ctx);
		const expiresAt = now + THUMB_TOKEN_MS;
		this.#byKey.delete(id);
		this.#byKey.set(id, { url, expiresAt, refreshAt: now + THUMB_TOKEN_REFRESH_MS });
		for (const oldest of this.#byKey.keys()) {
			if (this.#byKey.size <= THUMB_TOKENS_MAX) break;
			this.#byKey.delete(oldest);
		}
		return { url, ttlMs: Math.max(1, expiresAt - Date.now()) };
	}
}

/**
 * Keeps `copy` in `copies`; answers its address for one request, signed in as `principal`'s sign-in: neither a frame nor
 * a download sends a token of its own.
 */
export async function urlOf(
	copy: Copy,
	copies: Copies,
	signIns: Reference<typeof SignIns>,
	principal: PiRoamPrincipal | undefined,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<string> {
	if (principal?.kind !== "person" || principal.signIn === undefined) {
		throw forbidden("artifacts: a page needs a person's sign-in", { message: messages.message("noSignIn") });
	}
	return (await signIns.urlToken({ signIn: principal.signIn, path: `${PATHS[copy.kind]}/${copies.add(copy)}` }, ctx))
		.url;
}

/** Serves the routes on `host`, and lets the Pi's page frame a stored page. */
export function servePages(
	host: FacetHost<PiRoamPrincipal>,
	copies: Copies,
	readThumb: (slug: string, key: string, ctx: Ctx) => Promise<ThumbRead>,
): void {
	contribute(host, artifactsPlugin.id("page-route"), (self) => {
		self.contribute(Http, {
			csp: { "frame-src": ["'self'"] },
			routes: {
				[`GET ${PATHS.frame}/:id`]: { handler: (request, ctx) => page(request, copies, ctx) },
				[`GET ${PATHS.file}/:id`]: { handler: (request, ctx) => file(request, copies, ctx) },
				[`GET ${PATHS.thumb}/:slug/:key`]: { handler: (request, ctx) => thumb(request, readThumb, ctx) },
			},
		});
	});
}

/** Whether the person of the request is an owner: the admission of `StoredPages` says it. */
async function isOwner(ctx: Ctx): Promise<boolean> {
	try {
		(await ctx.get(StoredPages, {})).release();
		return true;
	} catch (error) {
		if (isChordError(error) && error.code === "forbidden") return false;
		throw error;
	}
}

/** One owner-only binary JPEG thumbnail with ETag revalidation (`no-cache` enforces sign-out, archive, and delete). */
async function thumb(
	request: HttpRequest,
	readThumb: (slug: string, key: string, ctx: Ctx) => Promise<ThumbRead>,
	ctx: Ctx,
): Promise<HttpResponse> {
	if (!(await isOwner(ctx))) return { kind: "error", status: 403 };
	const slug = request.params.slug ?? "";
	const key = request.params.key ?? "";
	if (!SLUG_PATTERN.test(slug) || !THUMB_KEY_PATTERN.test(key)) return { kind: "error", status: 404 };
	const found = await readThumb(slug, key, ctx);
	if (found.kind === "miss") return { kind: "error", status: 404 };
	if (found.kind === "failed") return { kind: "error", status: 503 };
	const cacheHeaders = {
		"Cache-Control": "private, max-age=31536000, no-cache",
		ETag: found.etag,
		"X-Content-Type-Options": "nosniff",
	};
	if (ifNoneMatchMatches(request.headers.get("if-none-match"), found.etag)) {
		return { kind: "error", status: 304, headers: cacheHeaders };
	}
	return {
		kind: "bytes",
		mime: "image/jpeg",
		size: found.bytes.byteLength,
		read: async (offset, length) => found.bytes.subarray(offset, offset + length),
		inline: true,
		headers: {
			...cacheHeaders,
			"Content-Security-Policy": THUMB_CSP,
		},
	};
}

/** Whether an `If-None-Match` header matches `etag` (handles `*`, weak `W/` tags, and comma-separated lists). */
function ifNoneMatchMatches(header: string | null, etag: string): boolean {
	if (header === null) return false;
	for (const part of header.split(",")) {
		const trimmed = part.trim();
		if (trimmed === "*" || trimmed.replace(/^W\//, "") === etag) return true;
	}
	return false;
}

/** The answer to a download: the file once, 403 for who is no owner, 404 for a copy that isn't there. */
async function file(request: HttpRequest, copies: Copies, ctx: Ctx): Promise<HttpResponse> {
	if (!(await isOwner(ctx))) return { kind: "error", status: 403 };
	const copy = copies.take("file", request.params.id ?? "");
	if (copy === undefined) return { kind: "error", status: 404 };
	const bytes = Buffer.from(copy.text);
	return {
		kind: "bytes",
		// Never a page of the Pi's origin, also when a browser shows it in place of saving it.
		mime: "application/octet-stream",
		size: bytes.length,
		read: async (offset, length) => bytes.subarray(offset, offset + length),
		download: copy.name,
	};
}

/** The answer to a frame: the copy once, 403 for who is no owner or no frame, 404 for a copy that isn't there. */
async function page(request: HttpRequest, copies: Copies, ctx: Ctx): Promise<HttpResponse> {
	if (!(await isOwner(ctx))) return { kind: "error", status: 403 };
	// In a tab of its own the page could leave with its content in the address; in the Pi's frame, `frame-src` stops that.
	// Every way to a Pi (loopback, https) makes the browser send this header, so a request without it is no frame either.
	if (request.headers.get("sec-fetch-dest") !== "iframe") return { kind: "error", status: 403 };
	const copy = copies.take("frame", request.params.id ?? "");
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
