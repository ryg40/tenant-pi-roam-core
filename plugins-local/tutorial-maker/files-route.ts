// How pictures and videos reach the browser, and how a new headshot reaches the folder. Each file has an address of its
// own, which holds the sign-in of the person for a day: a player asks for a part of a video with each jump, and sends no
// token. When the sign-in ends, the address ends too.

import { randomUUID } from "node:crypto";
import { link, open, readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { type Ctx, forbidden, isChordError, type PiRoamPrincipal, type Reference } from "@earendil-works/pi-roam/v1";
import type { HttpRequest, HttpResponse } from "@earendil-works/pi-roam/v1/server";
import type { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { openMedia, pathBelow } from "./folder.ts";
import { HOST_BYTES_MAX, HOST_ENDINGS, Projects } from "./own.ts";
import { makerPlugin } from "./plugin.ts";

const FILE_PATH = makerPlugin.route("file");
const HOST_PATH = makerPlugin.route("host");

/** The names that this plugin gives to a new headshot. */
const HOST_NAME = new RegExp(`^host-\\d+\\.(${HOST_ENDINGS.join("|")})$`);

/** The routes; `folder` gives the folder of the projects for each request. */
export const fileRoutes = (folder: () => string) => ({
	[`GET ${FILE_PATH}/:project/*`]: { handler: (request: HttpRequest, ctx: Ctx) => sendFile(request, folder(), ctx) },
	[`PUT ${HOST_PATH}/:project/:file`]: {
		handler: (request: HttpRequest, ctx: Ctx) => keepHost(request, folder(), ctx),
	},
});

type Signing = {
	readonly signIns: Reference<typeof SignIns>;
	/** Of the browser that asks: another one of the same person has another sign-in. */
	readonly ctx: Ctx<PiRoamPrincipal>;
};

/** The address of the picture or video `file` of `project` for a day. */
export const fileUrl = (project: string, file: string, signing: Signing): Promise<string> =>
	signed([FILE_PATH, project, ...file.split("/")], "day", signing);

/** The address for one upload of a headshot into `project` in `folder`, and the free name that it gets. */
export async function hostUrl(
	folder: string,
	project: string,
	ending: (typeof HOST_ENDINGS)[number],
	signing: Signing,
): Promise<{ readonly file: string; readonly url: string }> {
	const path = await pathBelow(folder, [project]);
	const taken = path === undefined ? [] : await readdir(path);
	const last = Math.max(0, ...taken.map((name) => Number(/^host-(\d+)\./.exec(name)?.[1] ?? 0)));
	const file = `host-${last + 1}.${ending}`;
	return { file, url: await signed([HOST_PATH, project, file], "once", signing) };
}

async function signed(
	[route = "", ...names]: readonly string[],
	lasts: "once" | "day",
	{ signIns, ctx }: Signing,
): Promise<string> {
	const { principal } = ctx;
	if (principal?.kind !== "person" || principal.signIn === undefined)
		throw forbidden("tutorial-maker: a file needs a person's sign-in");
	const path = [route, ...names.map(encodeURIComponent)].join("/");
	return (await signIns.urlToken({ signIn: principal.signIn, path, lasts }, ctx)).url;
}

/** Whether the person of the request is an owner: only an owner can hold the projects. */
async function isOwner(ctx: Ctx): Promise<boolean> {
	try {
		(await ctx.get(Projects, {})).release();
		return true;
	} catch (error) {
		if (isChordError(error) && error.code === "forbidden") return false;
		throw error;
	}
}

async function sendFile({ params }: HttpRequest, folder: string, ctx: Ctx): Promise<HttpResponse> {
	if (!(await isOwner(ctx))) return { kind: "error", status: 403 };
	const media = await openMedia(folder, params.project ?? "", params["*"] ?? "");
	if (media === undefined) return { kind: "error", status: 404 };
	const { handle, size, type } = media;
	// The request ends with its context, also when the browser goes away or asks for the head only.
	const close = () => void handle.close();
	if (ctx.abortSignal?.aborted) close();
	else ctx.abortSignal?.addEventListener("abort", close, { once: true });
	return {
		kind: "bytes",
		mime: type,
		size,
		ranges: true,
		inline: true,
		read: async (offset, length) => {
			const { buffer, bytesRead } = await handle.read(Buffer.allocUnsafe(length), 0, length, offset);
			return buffer.subarray(0, bytesRead);
		},
	};
}

async function keepHost(request: HttpRequest, folder: string, ctx: Ctx): Promise<HttpResponse> {
	if (!(await isOwner(ctx))) return { kind: "error", status: 403 };
	const { project = "", file = "" } = request.params;
	const path = await pathBelow(folder, [project]);
	if (path === undefined || !HOST_NAME.test(file)) return { kind: "error", status: 404 };
	const fresh = join(path, `.host.${randomUUID()}.tmp`);
	try {
		const handle = await open(fresh, "wx", 0o644);
		try {
			for await (const chunk of request.body(HOST_BYTES_MAX)) await handle.writeFile(chunk);
		} finally {
			await handle.close();
		}
		// A link takes the name only when it is free: a picture that a project names never changes.
		await link(fresh, join(path, file));
		return { kind: "json", value: {} };
	} catch (error) {
		// Trust boundary: an error of the file system is untyped. A body that is too large answers by itself.
		if (error instanceof Error && "code" in error && error.code === "EEXIST") return { kind: "error", status: 409 };
		throw error;
	} finally {
		await rm(fresh, { force: true });
	}
}
