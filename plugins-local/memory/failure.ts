// A request to OpenViking that failed. It holds a word and nothing of the request or the answer, so neither the key nor
// a text of the server can go with it to a page or a log.

import type { Why } from "./own.ts";

/** A failed request, by its reason alone. */
export class MemoryFailure extends Error {
	readonly why: Why;

	constructor(why: Why) {
		super(`memory: ${why}`);
		this.name = "MemoryFailure";
		this.why = why;
	}
}
