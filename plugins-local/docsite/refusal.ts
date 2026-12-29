// The one error with which a read ends when the page cannot have what it asked for.

import type { Why } from "./own.ts";

/** Something that the page cannot have, with the reason that it is told. */
export class Refusal extends Error {
	readonly why: Why;

	constructor(why: Why) {
		super(`docsite: ${why}`);
		this.name = "Refusal";
		this.why = why;
	}
}
