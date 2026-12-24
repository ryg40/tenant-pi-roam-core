// Lines of a byte stream, and the JSON object of a text. Only the line feed ends a line: JSON text can hold the other
// line separators of Unicode as they are.
//
// From the chat bridge of a fork of Herdr (Apache-2.0, see LICENSE), changed for Pi Roam.

const LINE_FEED = 0x0a;

/**
 * Yields each line as UTF-8 text without its line feed; bytes after the last line feed are no line. A line above
 * `maxBytes` gives `null`: its bytes are dropped as they come.
 */
export async function* splitLines(stream, maxBytes = Infinity) {
	let parts = [];
	let size = 0;
	const add = (bytes) => {
		size += bytes.length;
		if (size <= maxBytes) parts.push(bytes);
		else parts = [];
	};
	for await (const chunk of stream) {
		let from = 0;
		for (let at = chunk.indexOf(LINE_FEED); at !== -1; at = chunk.indexOf(LINE_FEED, from)) {
			add(chunk.subarray(from, at));
			yield size <= maxBytes ? Buffer.concat(parts).toString("utf8") : null;
			parts = [];
			size = 0;
			from = at + 1;
		}
		add(chunk.subarray(from));
	}
}

/** The JSON object of a text, or `null`. */
export function parseObject(text) {
	try {
		const value = JSON.parse(text);
		return isObject(value) ? value : null;
	} catch {
		return null;
	}
}

/** Whether a value of a JSON text is an object. */
export function isObject(value) {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
