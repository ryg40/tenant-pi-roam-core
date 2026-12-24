// The pictures of a message, as the chat pane of Herdr writes them: the message ends with one line `[image: <path>]`
// for each. The bridge gives and takes these lines as text.

/** The name that Herdr's chat pane, and this plugin, give to a kept picture. */
const NAME = String.raw`img-[0-9]{1,16}-[0-9A-Za-z]{6}(?:-[A-Za-z0-9._-]{1,40})?\.(?:png|jpg|webp|gif)`;

/** Whether `text` is such a name. */
export function isImageName(text: string): boolean {
	return imageName.test(text);
}

/** The absolute path of a kept picture. */
export const IMAGE_PATH = String.raw`^/(?:[^\]\r\n]*/)?${NAME}$`;

const imageName = new RegExp(`^${NAME}$`);

/** How many pictures one message shows, as in Herdr's chat pane. */
const IMAGES_SHOWN = 3;

const imageLine = new RegExp(String.raw`^\[image: (/(?:[^\]\r\n]*/)?${NAME})\]$`);

/** A message as the owner reads it: its text without the last lines that name pictures, and their paths. Lines above the limit stay text. */
export function splitImages(message: string): { readonly text: string; readonly images: readonly string[] } {
	const lines = message.trimEnd().split("\n");
	const images: string[] = [];
	while (images.length < IMAGES_SHOWN) {
		const path = pathOf(lines.at(-1));
		if (path === undefined) break;
		images.unshift(path);
		lines.pop();
	}
	return images.length === 0 ? { text: message, images } : { text: lines.join("\n").trimEnd(), images };
}

/** The message of `text` and the picture at `path`, with the blank line that Herdr's chat pane puts between them. */
export function withImage(text: string, path: string | undefined): string {
	if (path === undefined) return text;
	const line = `[image: ${path}]`;
	return text.trim() === "" ? line : `${text}\n\n${line}`;
}

function pathOf(line: string | undefined): string | undefined {
	return imageLine.exec(line ?? "")?.[1];
}
