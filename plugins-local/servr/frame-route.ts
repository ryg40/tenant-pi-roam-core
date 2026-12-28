// Serves Walkr's bundled page iframe and immutable static assets under `/x/tenant.servr/walkr/page/<digest>/`.
// Public code only (no title, token, or session): HTML answers only `Sec-Fetch-Dest: iframe` with CSP pinned to the
// build path; static files carry `immutable` caching and lazy Brotli compression matching Chord's `served.ts`.

import { promisify } from "node:util";
import { brotliCompress, constants } from "node:zlib";
import { contribute, type FacetHost, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { Http, type HttpRequest, type HttpResponse } from "@earendil-works/pi-roam/v1/server";
import { servrPlugin } from "./plugin.ts";
import { WALKR_PAGE_PATH } from "./walkr-own.ts";
import { WALKR_DIGEST, WALKR_FILES, WALKR_HTML } from "./walkr-ui/walkr-ui.mjs";

type WalkrAsset = { readonly type: string; readonly body: string };

const COMPRESS_FROM = 1024;
const BROTLI_QUALITY = 5;
const REFUSED = /^\s*q\s*=\s*0(?:\.0{0,3})?\s*$/i;
const compress = promisify(brotliCompress);

/** Encoded UTF-8 bytes and lazy Brotli copy owned by each static asset object; GC'd with the plugin generation. */
const encodedAssets = new WeakMap<WalkrAsset, { readonly raw: Uint8Array; br?: Promise<Uint8Array> }>();

function acceptsBrotli(accepts: string | null): boolean {
	if (accepts === null) return false;
	for (const coding of accepts.split(",")) {
		const [name = "", ...params] = coding.split(";");
		if (name.trim().toLowerCase() !== "br") continue;
		return !params.some((param) => REFUSED.test(param));
	}
	return false;
}

function assetBytes(
	asset: WalkrAsset,
	useBrotli: boolean,
): Promise<{ readonly bytes: Uint8Array; readonly br: boolean }> {
	let entry = encodedAssets.get(asset);
	if (entry === undefined) {
		entry = { raw: Buffer.from(asset.body, "utf8") };
		encodedAssets.set(asset, entry);
	}
	if (!useBrotli || entry.raw.byteLength < COMPRESS_FROM) {
		return Promise.resolve({ bytes: entry.raw, br: false });
	}
	if (entry.br === undefined) {
		const job = compress(entry.raw, {
			params: {
				[constants.BROTLI_PARAM_QUALITY]: BROTLI_QUALITY,
				[constants.BROTLI_PARAM_SIZE_HINT]: entry.raw.byteLength,
			},
		});
		entry.br = job;
		job.catch(() => {
			if (entry.br === job) entry.br = undefined;
		});
	}
	return entry.br.then((bytes) => ({ bytes, br: true }));
}

/** Serves Walkr's bundled page routes on `host`, and lets the Pi's page frame them. */
export function serveWalkrRoute(host: FacetHost<PiRoamPrincipal>): void {
	contribute(host, servrPlugin.id("frame-route"), (self) => {
		self.contribute(Http, {
			csp: { "frame-src": ["'self'"] },
			routes: {
				[`GET ${WALKR_PAGE_PATH}/:digest/`]: { public: true, handler: walkrDocument },
				[`GET ${WALKR_PAGE_PATH}/:digest/:file`]: { public: true, handler: walkrAsset },
			},
		});
	});
}

/** The bundled Walkr HTML document: public code only, framed only, with CSP pinned to its build path. */
async function walkrDocument({ params, headers, origin, framer }: HttpRequest): Promise<HttpResponse> {
	if (params.digest !== WALKR_DIGEST) return { kind: "error", status: 404 };
	if (headers.get("sec-fetch-dest") !== "iframe") return { kind: "error", status: 403 };
	const own = `${origin}${WALKR_PAGE_PATH}/${WALKR_DIGEST}/`;
	const policy = [
		"default-src 'none'",
		`script-src ${own}`,
		`style-src ${own} 'unsafe-inline'`,
		"img-src data:",
		"font-src data:",
		"connect-src 'none'",
		"frame-src 'none'",
		"base-uri 'none'",
		"form-action 'none'",
	].join("; ");
	return { kind: "html", body: WALKR_HTML, headers: frameHeaders(framer, policy) };
}

/** Static JS and CSS files below the build digest: immutable, public, and Brotli-compressed when accepted. */
async function walkrAsset({ params, headers }: HttpRequest): Promise<HttpResponse> {
	if (params.digest !== WALKR_DIGEST) return { kind: "error", status: 404 };
	const name = params.file;
	if (name === undefined || !Object.hasOwn(WALKR_FILES, name)) return { kind: "error", status: 404 };
	const asset = WALKR_FILES[name]!;
	const { bytes, br } = await assetBytes(asset, acceptsBrotli(headers.get("accept-encoding")));
	return {
		kind: "bytes",
		mime: asset.type,
		size: bytes.byteLength,
		read: async (offset, length) => bytes.subarray(offset, offset + length),
		headers: {
			"Cache-Control": "public, max-age=31536000, immutable",
			...(bytes.byteLength >= COMPRESS_FROM || br ? { Vary: "Accept-Encoding" } : {}),
			...(br ? { "Content-Encoding": "br" } : {}),
		},
	};
}

/** The policy with who may frame the page: the Pi's page, and the shell around it when there is one. */
export function frameHeaders(framer: string | undefined, policy: string): Readonly<Record<string, string>> {
	const quiet = { "X-DNS-Prefetch-Control": "off" };
	if (framer !== undefined)
		return { ...quiet, "Content-Security-Policy": `${policy}; frame-ancestors 'self' ${framer}` };
	return { ...quiet, "Content-Security-Policy": `${policy}; frame-ancestors 'self'`, "X-Frame-Options": "SAMEORIGIN" };
}
