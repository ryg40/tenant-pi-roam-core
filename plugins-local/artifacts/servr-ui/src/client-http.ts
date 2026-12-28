// Stands in for servr's `lib/client/http.ts`. Of what is left of servr's page, only the read of the badges uses it.

import { source } from "./page.ts";

export async function getJson<T>(path: string, decode: (input: unknown) => T) {
	if (path !== "/api/v1/band/counts") throw new Error(`artifactr: nothing answers ${path}`);
	const slugs = source().unopened();
	const counts = slugs === null ? {} : { artifactr: { count: slugs.length, label: "", slugs } };
	return { ok: true, value: decode({ counts }) } as const;
}
