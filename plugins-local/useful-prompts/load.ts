// Reads `prompts.json`. It is a file beside the plugin's script, named by its content: nobody loads it before the block or
// the page shows, and a browser keeps it.

import type { Library } from "./library.ts";
import url from "./prompts.json?url";

/** Reads the entries. */
export async function loadLibrary(signal: AbortSignal): Promise<Library> {
	const response = await fetch(url, { signal });
	if (!response.ok) throw new Error(`useful-prompts: the prompts answered ${response.status}`);
	// Written by this plugin's own import, and served by its content's name.
	return (await response.json()) as Library;
}
