// The frame of the editor: an empty page with the player and the editor in it, and their four files. It holds no title,
// no token and no project: the page of Pi Roam around it, of the same origin, puts the project in. Its policy lets it
// load only its own files and the pictures and videos of this Pi.

import { readFile } from "node:fs/promises";
import { pluginFile } from "@earendil-works/chord/plugins";
import type { HttpRequest, HttpResponse } from "@earendil-works/pi-roam/v1/server";
import { FRAME_PATH, FRAME_URL } from "./frame-url.ts";

/** The copies of the editor and the player in `editor/`: byte for byte, as `.txt`, so that no linter changes them. */
const FILES: Readonly<Record<string, string>> = {
	"player.css": "text/css; charset=utf-8",
	"player.js": "text/javascript; charset=utf-8",
	"editor.css": "text/css; charset=utf-8",
	"editor.js": "text/javascript; charset=utf-8",
};

// The editor follows the device. When the person chose light or dark in Pi Roam, the page around marks it here.
// The editor's own line about the state says "copy it before you leave": the bar above it has the true one.
const PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title></title>
<style>
html, body { margin: 0; }
.te-facts { display: none; }
[data-scheme="light"] .te { color-scheme: light !important; }
[data-scheme="dark"] .te { color-scheme: dark !important; }
</style>
<link rel="stylesheet" href="file/player.css">
<link rel="stylesheet" href="file/editor.css">
</head>
<body><div id="editor"></div><script src="file/player.js"></script><script src="file/editor.js"></script></body>
</html>
`;

/** The routes. They are open, because they hold only this code; each project has its own check. */
export const frameRoutes = {
	[`GET ${FRAME_URL}`]: { public: true, handler: sendPage },
	[`GET ${FRAME_PATH}/file/:name`]: { public: true, handler: sendCode },
} as const;

async function sendPage({ origin, framer }: HttpRequest): Promise<HttpResponse> {
	const own = `${origin}${FRAME_PATH}/file/`;
	const policy = [
		"default-src 'none'",
		`script-src ${own}`,
		`style-src ${own} 'unsafe-inline'`,
		"img-src 'self' data:",
		"media-src 'self' data:",
		// The player brings its typeface with it.
		"font-src data:",
		"base-uri 'none'",
		"form-action 'none'",
		`frame-ancestors 'self'${framer === undefined ? "" : ` ${framer}`}`,
	].join("; ");
	return {
		kind: "html",
		body: PAGE,
		headers: {
			"Content-Security-Policy": policy,
			...(framer === undefined ? { "X-Frame-Options": "SAMEORIGIN" } : {}),
		},
	};
}

async function sendCode({ params }: HttpRequest): Promise<HttpResponse> {
	const name = params.name ?? "";
	if (!Object.hasOwn(FILES, name)) return { kind: "error", status: 404 };
	const bytes = await readFile(pluginFile(`editor/${name}.txt`));
	return {
		kind: "bytes",
		mime: FILES[name]!,
		size: bytes.byteLength,
		inline: true,
		read: async (offset, length) => bytes.subarray(offset, offset + length),
		headers: { "Cache-Control": "no-cache" },
	};
}
