// The pictures of the chats, for owners only. A picture is read by the path that a message names, but only from the two
// folders that hold nothing but pictures of messages (the one of Herdr's chat pane, and the one of this plugin), and only
// when its bytes are of a kind that a browser shows without running anything. A new picture comes through a route, since
// a message to a member holds at most 1 MiB.

import { randomBytes } from "node:crypto";
import { constants } from "node:fs";
import { mkdir, open, readdir, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import {
	type Ctx,
	contribute,
	type FacetHost,
	forbidden,
	invalid,
	isChordError,
	type PiRoamPrincipal,
} from "@earendil-works/pi-roam/v1";
import {
	admitOwner,
	Http,
	type HttpRequest,
	type HttpResponse,
	ServerRuntime,
} from "@earendil-works/pi-roam/v1/server";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { herdrHome } from "./bridge.ts";
import { isImageName } from "./image-lines.ts";
import { messages } from "./messages.ts";
import { HcImages, IMAGE_MAX, type ImageType } from "./own.ts";
import { hcChatPlugin } from "./plugin.ts";

/** The route for the bytes of a new picture; below it, its name. */
const ADD_PATH = hcChatPlugin.route("image");

/** How long a picture of this plugin stays: as long as one of Herdr's chat pane. */
const KEPT_MS = 7 * 24 * 60 * 60 * 1000;

const ENDINGS: Readonly<Record<ImageType, string>> = {
	"image/png": "png",
	"image/jpeg": "jpg",
	"image/webp": "webp",
	"image/gif": "gif",
};

/** Serves the pictures on `host`, and the route for new ones. */
export function serveImages(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(
		HcImages,
		(_params, principal, _admitted, self) => {
			const folder = ownFolder(self.registry(ServerRuntime).value.dataDir);
			const signIns = self.get(SignIns, {});
			return {
				read: ({ path }) => readImage(path, [folder, join(herdrHome(), "data/chat-pane/images")]),
				add: async ({ type }, ctx) => {
					// All browsers of a person share this object: the address gets the sign-in of the one that asks.
					const caller = ctx.principal ?? principal;
					if (caller.kind !== "person" || caller.signIn === undefined)
						throw forbidden("hc-chat: a picture needs a person's sign-in");
					const name = `img-${Date.now()}-${randomBytes(3).toString("hex")}.${ENDINGS[type]}`;
					const { url } = await signIns.urlToken({ signIn: caller.signIn, path: `${ADD_PATH}/${name}` }, ctx);
					return { url, path: join(folder, name) };
				},
			};
		},
		{ admit: admitOwner },
	);
	contribute(host, hcChatPlugin.id("image-route"), (self) => {
		const runtime = self.registry(ServerRuntime);
		self.contribute(Http, {
			routes: {
				[`PUT ${ADD_PATH}/:name`]: {
					handler: (request, ctx) => keepImage(request, ownFolder(runtime.value.dataDir), ctx),
				},
			},
		});
	});
}

/** Where this plugin keeps the pictures that an owner sends. The agent reads them there, as the same user. */
function ownFolder(dataDir: string): string {
	return join(dataDir, hcChatPlugin.name, "images");
}

/** Keeps the picture in the body of `request`: 403 for who is no owner, 415 for bytes of another kind than its name. */
async function keepImage(request: HttpRequest, folder: string, ctx: Ctx): Promise<HttpResponse> {
	try {
		// Held as the person of the request: its admission is the owner check.
		(await ctx.get(HcImages, {})).release();
	} catch (error) {
		if (isChordError(error) && error.code === "forbidden") return { kind: "error", status: 403 };
		throw error;
	}
	const name = request.params.name ?? "";
	if (!isImageName(name)) return { kind: "error", status: 404 };
	const chunks: Uint8Array[] = [];
	for await (const chunk of request.body(IMAGE_MAX)) chunks.push(chunk);
	const bytes = Buffer.concat(chunks);
	const type = typeOf(bytes);
	if (type === undefined || !name.endsWith(`.${ENDINGS[type]}`)) return { kind: "error", status: 415 };
	await mkdir(folder, { recursive: true, mode: 0o700 });
	await dropOld(folder);
	const path = join(folder, name);
	try {
		// `wx`: a picture that a message names already never changes.
		await writeFile(path, bytes, { flag: "wx", mode: 0o600 });
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "EEXIST") return { kind: "error", status: 409 };
		await rm(path, { force: true });
		throw error;
	}
	return { kind: "json", value: {} };
}

/** Deletes the pictures of `folder` whose time is over. Their names tell when they came. */
async function dropOld(folder: string): Promise<void> {
	const old = (name: string) => isImageName(name) && Number(name.split("-")[1]) < Date.now() - KEPT_MS;
	for (const name of (await readdir(folder)).filter(old)) await rm(join(folder, name), { force: true });
}

/** The picture at `path`. Refuses each path that is not directly in one of `folders`, a link, another kind of file, and a too large one. */
async function readImage(path: string, folders: readonly string[]) {
	if (!folders.includes(dirname(path)) || join(dirname(path), basename(path)) !== path) throw noImage();
	const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK).catch(() => {
		throw noImage();
	});
	try {
		const stat = await file.stat();
		const { size } = stat;
		if (!stat.isFile() || size > IMAGE_MAX) throw noImage();
		// Never more than the size that was checked, also when the file grows meanwhile.
		const { buffer, bytesRead } = await file.read(Buffer.alloc(size), 0, size, 0);
		const bytes = new Uint8Array(buffer.buffer, buffer.byteOffset, bytesRead);
		const type = typeOf(bytes);
		if (type === undefined) throw noImage();
		return { type, bytes };
	} finally {
		await file.close();
	}
}

function noImage() {
	return invalid("args", "hc-chat: no picture there", { message: messages.message("noImage") });
}

/** The kind of a picture by its first bytes; its name proves nothing. `undefined`: none of the four, such as an SVG. */
function typeOf(bytes: Uint8Array): ImageType | undefined {
	const start = Buffer.from(bytes.subarray(0, 12)).toString("latin1");
	if (start.startsWith("\x89PNG\r\n\x1a\n")) return "image/png";
	if (start.startsWith("\xff\xd8\xff")) return "image/jpeg";
	if (start.startsWith("GIF87a") || start.startsWith("GIF89a")) return "image/gif";
	return start.startsWith("RIFF") && start.endsWith("WEBP") ? "image/webp" : undefined;
}
