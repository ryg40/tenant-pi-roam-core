// Reads JSON of any form: from Jira, from a model. It needs nothing of Node, so the page can read with it too.

/** The JSON value of `text`, `undefined` for anything else. */
export function parsed(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
}

/** What stands at `path` in `value`, wire input of any type. */
export function at(value: unknown, ...path: readonly string[]): unknown {
	let now = value;
	for (const name of path) {
		if (typeof now !== "object" || now === null || !Object.hasOwn(now, name)) return undefined;
		now = (now as Record<string, unknown>)[name];
	}
	return now;
}

/** The text at `path`, `""` when there is none. */
export function textAt(value: unknown, ...path: readonly string[]): string {
	const found = at(value, ...path);
	return typeof found === "string" ? found : typeof found === "number" ? String(found) : "";
}

/** The list at `path`, `undefined` when there is none. */
export function listAt(value: unknown, ...path: readonly string[]): readonly unknown[] | undefined {
	const found = at(value, ...path);
	return Array.isArray(found) ? found : undefined;
}
