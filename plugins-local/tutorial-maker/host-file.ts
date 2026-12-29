// A new headshot on its way from the browser into the folder of the project.

import { HOST_BYTES_MAX, type HOST_ENDINGS } from "./own.ts";

/** The ending that a file of each type gets in the folder. */
const ENDINGS: Readonly<Record<string, (typeof HOST_ENDINGS)[number]>> = {
	"image/png": "png",
	"image/jpeg": "jpg",
	"image/webp": "webp",
	"image/gif": "gif",
	"image/avif": "avif",
	"video/mp4": "mp4",
	"video/webm": "webm",
	"video/quicktime": "mov",
};

/** The types that the browser offers to choose from. */
export const HOST_TYPES = Object.keys(ENDINGS).join(",");

/** Writes `picture` into the folder under the name that `place` gives. */
export async function sendHost(
	picture: Blob,
	place: (
		ending: (typeof HOST_ENDINGS)[number],
	) => Promise<{ readonly file: string; readonly url: string } | undefined>,
): Promise<{ readonly file: string } | "kind" | "failed"> {
	const ending = ENDINGS[picture.type];
	if (ending === undefined || picture.size > HOST_BYTES_MAX) return "kind";
	const free = await place(ending);
	if (free === undefined) return "failed";
	const answer = await fetch(free.url, { method: "PUT", body: picture }).catch(() => undefined);
	// Another upload took the name meanwhile: this one gets the next.
	if (answer?.status === 409) return sendHost(picture, place);
	return answer?.ok ? { file: free.file } : "failed";
}
