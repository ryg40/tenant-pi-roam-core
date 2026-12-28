// Structural equality for plain JSON-shaped data (field-by-field, no serialization).

/** Whether two plain JSON-shaped values hold the same data, treating omitted and `undefined` fields alike. */
export function samePlain(a: unknown, b: unknown): boolean {
	if (a === b) return true;
	if (a === null || b === null || typeof a !== "object" || typeof b !== "object") return false;
	if (Array.isArray(a)) {
		if (!Array.isArray(b) || a.length !== b.length) return false;
		for (let i = 0; i < a.length; i += 1) if (!samePlain(a[i], b[i])) return false;
		return true;
	}
	if (Array.isArray(b)) return false;
	const left = a as Record<string, unknown>;
	const right = b as Record<string, unknown>;
	let count = 0;
	for (const key in left) {
		if (!Object.hasOwn(left, key) || left[key] === undefined) continue;
		if (!Object.hasOwn(right, key) || !samePlain(left[key], right[key])) return false;
		count += 1;
	}
	for (const key in right) {
		if (Object.hasOwn(right, key) && right[key] !== undefined) count -= 1;
	}
	return count === 0;
}
