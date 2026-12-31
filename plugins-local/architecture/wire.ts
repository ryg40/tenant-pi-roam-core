// The one difference between the types of the core and those of a schema: a schema has no `readonly`.

/** `T` without `readonly`, at each depth. */
export type Wire<T> = T extends readonly (infer One)[]
	? Wire<One>[]
	: T extends object
		? { -readonly [K in keyof T]: Wire<T[K]> }
		: T;

/** `value` for a schema. Both sides never change a value that they were given, so nothing is lost. */
export function wire<T>(value: T): Wire<T> {
	return value as Wire<T>;
}
