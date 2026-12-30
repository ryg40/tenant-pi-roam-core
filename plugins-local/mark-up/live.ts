// A value of a component that its handlers can read at any moment, also after they changed it in the same event.

import { useMemo, useRef, useState } from "react";

export type Live<T> = {
	readonly read: () => T;
	readonly set: (value: T) => void;
};

/** The value as the component draws it, and its handle, which stays the same. */
export function useLive<T>(first: () => T): readonly [value: T, live: Live<T>] {
	const [value, setValue] = useState(first);
	const now = useRef(value);
	const live = useMemo<Live<T>>(
		() => ({
			read: () => now.current,
			set: (next) => {
				now.current = next;
				setValue(() => next);
			},
		}),
		[],
	);
	return [value, live];
}
